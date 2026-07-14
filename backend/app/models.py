"""Pydantic models for messages and events."""
from datetime import datetime, timezone
from typing import Literal, Optional
from pydantic import BaseModel, Field


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class ClientMessage(BaseModel):
    """Payload received from a client over the WebSocket."""
    type: Literal["message"]
    text: Optional[str] = None
    file: Optional[dict] = None  # {name, url, type, size}


class TypingEvent(BaseModel):
    type: Literal["typing"] = "typing"
    username: str
    is_typing: bool


class JoinEvent(BaseModel):
    type: Literal["join"] = "join"
    room: str
    username: str
    users: list[str]


class LeaveEvent(BaseModel):
    type: Literal["leave"] = "leave"
    room: str
    username: str
    users: list[str]


class HistoryEvent(BaseModel):
    type: Literal["history"] = "history"
    room: str
    messages: list[dict]


class ErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    detail: str
