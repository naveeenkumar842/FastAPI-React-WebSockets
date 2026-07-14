"""FastAPI entry point — WebSocket chat server with rooms, uploads, and persistence."""
from __future__ import annotations

import json
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .database import init_db, session_scope
from .db_models import Room
from .manager import ConnectionManager
from .models import ClientMessage

load_dotenv()

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("chat")

HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "8000"))
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
MAX_HISTORY = int(os.getenv("MAX_HISTORY", "200"))
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "10"))
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "uploads"))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_ROOMS = [r.strip() for r in os.getenv("DEFAULT_ROOMS", "general,random").split(",") if r.strip()]

USERNAME_RE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")
ROOM_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

ALLOWED_IMAGE_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"}
ALLOWED_FILE_TYPES = ALLOWED_IMAGE_TYPES | {
    "application/pdf",
    "text/plain",
    "text/markdown",
    "application/json",
    "application/zip",
    "application/octet-stream",
}
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

manager = ConnectionManager(max_history=MAX_HISTORY)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    # Seed default rooms if they don't exist.
    with session_scope() as session:
        existing = {r.name for r in session.query(Room).all()}
        for name in DEFAULT_ROOMS:
            if name not in existing:
                session.add(Room(name=name))
    logger.info("Chat server starting on %s:%s (rooms=%s)", HOST, PORT, DEFAULT_ROOMS)
    yield
    logger.info("Chat server shutting down")


app = FastAPI(title="WebSocket Chat", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded files.
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")


# --- HTTP routes ---
@app.get("/")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "websocket-chat"}


@app.get("/api/rooms")
async def list_rooms() -> dict:
    with session_scope() as session:
        rows = session.query(Room).order_by(Room.name).all()
        return {"rooms": [r.name for r in rows]}


@app.post("/api/rooms")
async def create_room(payload: dict) -> dict:
    name = (payload.get("name") or "").strip().lower()
    if not ROOM_RE.match(name):
        raise HTTPException(400, "Invalid room name (use letters, numbers, _ or -, max 64 chars)")
    with session_scope() as session:
        if session.query(Room).filter(Room.name == name).first():
            raise HTTPException(409, "Room already exists")
        session.add(Room(name=name))
    return {"room": name}


@app.get("/api/rooms/{room}/messages")
async def get_room_messages(room: str, limit: int = 200) -> dict:
    if not ROOM_RE.match(room):
        raise HTTPException(400, "Invalid room name")
    return {"room": room, "messages": manager.history(room, limit=min(limit, 500))}


@app.get("/api/rooms/{room}/users")
async def get_room_users(room: str) -> dict:
    return {"room": room, "users": manager.users_in(room)}


@app.post("/api/upload")
async def upload_file(file: UploadFile = File(...)) -> JSONResponse:
    """Accept a file, store it under /uploads, return its public URL."""
    if file.content_type not in ALLOWED_FILE_TYPES:
        raise HTTPException(415, f"Unsupported file type: {file.content_type}")

    # Read in chunks so we can enforce the size limit.
    safe_name = Path(file.filename or "file").name
    suffix = Path(safe_name).suffix
    stored_name = f"{secrets.token_urlsafe(16)}{suffix}"
    target = UPLOAD_DIR / stored_name

    size = 0
    with target.open("wb") as out:
        while chunk := await file.read(64 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                out.close()
                target.unlink(missing_ok=True)
                raise HTTPException(413, f"File too large (limit {MAX_UPLOAD_MB}MB)")
            out.write(chunk)

    return JSONResponse({
        "name": safe_name,
        "url": f"/uploads/{stored_name}",
        "type": file.content_type,
        "size": size,
    })


@app.get("/api/health")
async def health_check() -> dict:
    return {"status": "ok"}


# --- WebSocket ---
@app.websocket("/ws/{room}/{username}")
async def websocket_endpoint(websocket: WebSocket, room: str, username: str) -> None:
    room = (room or "").strip().lower()
    username = (username or "").strip()

    if not ROOM_RE.match(room) or not USERNAME_RE.match(username):
        await websocket.close(code=1008, reason="Invalid room or username")
        return

    # Ensure the room exists before accepting the connection.
    with session_scope() as session:
        if not session.query(Room).filter(Room.name == room).first():
            session.add(Room(name=room))

    await websocket.accept()
    await manager.connect(websocket, room, username)
    logger.info("User %s joined %s (users=%d)", username, room, len(manager.users_in(room)))

    # Send history first so the client renders existing messages immediately.
    await websocket.send_json({
        "type": "history",
        "room": room,
        "messages": manager.history(room),
    })

    # Then notify everyone in the room.
    await manager.broadcast(room, {
        "type": "join",
        "room": room,
        "username": username,
        "users": manager.users_in(room),
    })

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                payload = ClientMessage.model_validate_json(raw)
            except Exception as exc:
                logger.warning("Invalid payload from %s in %s: %s", username, room, exc)
                await websocket.send_json({"type": "error", "detail": "Invalid payload"})
                continue

            if payload.type == "message":
                # File message
                if payload.file and isinstance(payload.file, dict):
                    file_name = (payload.file.get("name") or "file")[:255]
                    file_url = (payload.file.get("url") or "")[:500]
                    file_type = (payload.file.get("type") or "")[:100]
                    file_size = payload.file.get("size")
                    if not file_url.startswith("/uploads/"):
                        await websocket.send_json({"type": "error", "detail": "Invalid file URL"})
                        continue
                    msg = manager.record_message(
                        room=room,
                        username=username,
                        text=payload.text,
                        kind="file",
                        file_name=file_name,
                        file_url=file_url,
                        file_type=file_type,
                        file_size=file_size if isinstance(file_size, int) else None,
                    )
                else:
                    # Text message
                    text = (payload.text or "").strip()
                    if not text:
                        continue
                    if len(text) > 2000:
                        text = text[:2000]
                    msg = manager.record_message(room=room, username=username, text=text, kind="text")

                await manager.broadcast(room, {"type": "message", **msg})
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.exception("WebSocket error for %s in %s: %s", username, room, exc)
    finally:
        await manager.disconnect(room, username)
        logger.info("User %s left %s", username, room)
        if not manager.is_connected(room, username):
            await manager.broadcast(room, {
                "type": "leave",
                "room": room,
                "username": username,
                "users": manager.users_in(room),
            })


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=HOST, port=PORT, reload=True)
