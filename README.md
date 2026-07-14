# WebSocket Chat App

Real-time chat built with **FastAPI** (backend, WebSockets, SQLite) and **React + Vite** (frontend). Supports **rooms**, **file/image uploads**, **persistent message history**, and a one-command **Docker Compose** deployment.

## Project Structure

```
websocket-app/
├── backend/                      # FastAPI server
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py              # FastAPI app, WS endpoint, HTTP routes
│   │   ├── manager.py           # Room-scoped connection manager
│   │   ├── models.py            # Pydantic event schemas
│   │   ├── database.py          # SQLAlchemy engine + session
│   │   └── db_models.py         # Room, Message ORM models
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env.example
├── frontend/                     # React + Vite app
│   ├── public/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   ├── main.jsx
│   │   ├── index.css
│   │   ├── components/
│   │   │   ├── ChatWindow.jsx   # Room header + tabs + input
│   │   │   ├── MessageInput.jsx # Text + paperclip upload + caption
│   │   │   ├── MessageList.jsx  # Text/image/file rendering
│   │   │   └── UserForm.jsx     # Name + room picker (and create)
│   │   └── hooks/
│   │       └── useWebSocket.js  # Auto-reconnect WS hook
│   ├── index.html
│   ├── vite.config.js
│   ├── nginx.conf               # Production nginx config
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml
├── .gitignore
└── README.md
```

## Features

- **Real-time messaging** via WebSockets
- **Rooms/channels** — switch between rooms, create new ones from the join screen
- **Online user list** per room with join/leave broadcasts
- **Typing indicator** (debounced)
- **File & image uploads** — drag-free paperclip button, in-line image previews, downloadable file chips, optional captions
- **Persistent history** — messages stored in SQLite (default `chat.db`); history loads on join
- **Auto-reconnect** with exponential backoff
- **Docker Compose** — single command to run the full stack
- **Responsive dark UI** with light mode

## Quick start (local dev)

### 1. Backend
```bash
cd backend
python -m venv venv
source venv/bin/activate             # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                 # optional
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev                          # http://localhost:5173
```

The Vite dev server proxies `/api`, `/uploads`, and `/ws` to `http://localhost:8000`.

## Quick start (Docker)

```bash
# from the project root
docker compose up --build
```

Then open **http://localhost** — the frontend nginx proxies API/WebSocket/uploads to the backend service. SQLite and uploads live in a named volume (`websocket-chat-data`).

> **First-time Docker build note:** the frontend build context needs `package-lock.json`. If you don't have one yet, run `npm install` in `frontend/` once to generate it, then build.

## API

### HTTP
- `GET  /` — health check
- `GET  /api/rooms` — list rooms
- `POST /api/rooms` — create room (`{"name": "newroom"}`)
- `GET  /api/rooms/{room}/messages?limit=200` — message history
- `GET  /api/rooms/{room}/users` — online users
- `POST /api/upload` — multipart upload (10MB default), returns `{name, url, type, size}`
- `GET  /uploads/{file}` — serves an uploaded file

### WebSocket — `ws://<host>/ws/{room}/{username}`

**Client → Server** (JSON):
```json
{ "type": "message", "text": "Hello!" }
{ "type": "message", "text": "Nice shot", "file": { "name": "cat.png", "url": "/uploads/abc.png", "type": "image/png", "size": 12345 } }
```

**Server → Client** (JSON):
```json
{ "type": "history",  "room": "general", "messages": [...] }
{ "type": "message",  "id": "...", "username": "alice", "kind": "text", "text": "hi", "timestamp": "..." }
{ "type": "message",  "id": "...", "username": "alice", "kind": "file", "text": "caption", "file_name": "x.png", "file_url": "/uploads/x.png", "file_type": "image/png", "file_size": 1234, "timestamp": "..." }
{ "type": "join",     "room": "general", "username": "alice", "users": [...] }
{ "type": "leave",    "room": "general", "username": "bob",   "users": [...] }
```

## Configuration

Backend env vars (see `backend/.env.example`):
| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Bind host |
| `PORT` | `8000` | Bind port |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed origins |
| `DB_PATH` | `chat.db` | SQLite file path |
| `UPLOAD_DIR` | `uploads` | Where uploaded files are stored |
| `MAX_HISTORY` | `200` | History cap per room |
| `MAX_UPLOAD_MB` | `10` | Max upload size |
| `DEFAULT_ROOMS` | `general,random` | Rooms seeded on first start |

## Limits & validation

- Usernames: `^[A-Za-z0-9_-]{1,32}$`
- Room names: `^[A-Za-z0-9_-]{1,64}$`
- Message text: max 2000 chars
- File types: images (`png/jpeg/gif/webp/svg`), `pdf`, `text/plain`, `text/markdown`, `json`, `zip`
- File size: configurable (default 10MB)
