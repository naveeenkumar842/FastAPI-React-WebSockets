"""WebSocket connection manager — room-scoped, with DB-backed history."""
from __future__ import annotations

import asyncio
import logging
import uuid
from collections import defaultdict
from typing import Any

from fastapi import WebSocket

from .database import session_scope
from .db_models import Message as MessageModel

logger = logging.getLogger(__name__)


def _serialize_message(row: MessageModel) -> dict[str, Any]:
    """Convert a DB row to a JSON-ready dict."""
    payload: dict[str, Any] = {
        "id": row.id,
        "username": row.username,
        "kind": row.kind or "text",
        "text": row.text,
        "timestamp": row.timestamp.isoformat() if row.timestamp else None,
    }
    if row.kind == "file":
        payload.update(
            {
                "file_name": row.file_name,
                "file_url": row.file_url,
                "file_type": row.file_type,
                "file_size": row.file_size,
            }
        )
    return payload


class ConnectionManager:
    def __init__(self, max_history: int = 200) -> None:
        # room -> username -> WebSocket
        self._connections: dict[str, dict[str, WebSocket]] = defaultdict(dict)
        self._lock = asyncio.Lock()
        self._max_history = max_history

    # --- Connection lifecycle ---
    async def connect(self, websocket: WebSocket, room: str, username: str) -> None:
        async with self._lock:
            existing = self._connections[room].get(username)
            if existing is not None:
                try:
                    await existing.close(code=1000)
                except Exception:
                    pass
            self._connections[room][username] = websocket

    async def disconnect(self, room: str, username: str) -> None:
        async with self._lock:
            self._connections[room].pop(username, None)
            if not self._connections[room]:
                self._connections.pop(room, None)

    def is_connected(self, room: str, username: str) -> bool:
        return username in self._connections.get(room, {})

    @property
    def rooms(self) -> list[str]:
        return sorted(self._connections.keys())

    def users_in(self, room: str) -> list[str]:
        return sorted(self._connections.get(room, {}).keys())

    # --- Broadcast helpers ---
    async def broadcast(self, room: str, event: dict[str, Any]) -> None:
        """Send an event to every client in a room. Failures are dropped silently."""
        stale: list[str] = []
        connections = list(self._connections.get(room, {}).items())
        for username, ws in connections:
            try:
                await ws.send_json(event)
            except Exception as exc:
                logger.warning("Send to %s/%s failed: %s", room, username, exc)
                stale.append(username)
        for username in stale:
            await self.disconnect(room, username)

    # --- Domain operations ---
    def history(self, room: str, limit: int | None = None) -> list[dict[str, Any]]:
        """Load recent messages for a room from the database, oldest first."""
        limit = limit or self._max_history
        with session_scope() as session:
            rows = (
                session.query(MessageModel)
                .filter(MessageModel.room == room)
                .order_by(MessageModel.timestamp.desc())
                .limit(limit)
                .all()
            )
            rows.reverse()
            return [_serialize_message(r) for r in rows]

    def record_message(
        self,
        room: str,
        username: str,
        text: str,
        kind: str = "text",
        file_name: str | None = None,
        file_url: str | None = None,
        file_type: str | None = None,
        file_size: int | None = None,
    ) -> dict[str, Any]:
        """Persist a message and return the JSON-ready dict."""
        msg = MessageModel(
            id=str(uuid.uuid4()),
            room=room,
            username=username,
            kind=kind,
            text=text if kind == "text" else None,
            file_name=file_name,
            file_url=file_url,
            file_type=file_type,
            file_size=file_size,
        )
        with session_scope() as session:
            session.add(msg)
            session.flush()
            session.refresh(msg)
            return _serialize_message(msg)
