import { useEffect, useState } from "react";

export default function UserForm({ onJoin, initialName = "" }) {
  const [name, setName] = useState(initialName);
  const [room, setRoom] = useState("general");
  const [rooms, setRooms] = useState([]);
  const [creating, setCreating] = useState(false);
  const [newRoom, setNewRoom] = useState("");
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/rooms")
      .then((r) => r.json())
      .then((data) => { if (mounted) setRooms(data.rooms || []); })
      .catch(() => { if (mounted) setRooms([]); });
    return () => { mounted = false; };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedRoom = room.trim().toLowerCase();
    if (!trimmedName) return;
    if (!trimmedRoom) return;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(trimmedRoom)) {
      setError("Room name must be letters, numbers, _ or -, max 64 chars");
      return;
    }
    onJoin({ username: trimmedName, room: trimmedRoom });
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    const name = newRoom.trim().toLowerCase();
    if (!name) return;
    setError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const detail = await res.json().catch(() => ({ detail: "Failed to create room" }));
        throw new Error(detail.detail || "Failed to create room");
      }
      const data = await res.json();
      setRooms((prev) => prev.includes(data.room) ? prev : [...prev, data.room].sort());
      setRoom(data.room);
      setNewRoom("");
      setCreating(false);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="user-form">
      <div className="user-form__card">
        <h1>Join the chat</h1>
        <p>Pick a display name and a room to start chatting in real time.</p>
        <form onSubmit={handleSubmit}>
          <label className="user-form__label">Display name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Display name"
            maxLength={32}
            autoFocus
            className="user-form__input"
          />

          <label className="user-form__label">Room</label>
          <div className="user-form__rooms">
            <select
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              className="user-form__select"
            >
              {rooms.length === 0 && <option value="general">general</option>}
              {rooms.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <button
              type="button"
              className="user-form__create-btn"
              onClick={() => setCreating((v) => !v)}
            >
              {creating ? "Cancel" : "+ New"}
            </button>
          </div>

          {creating && (
            <div className="user-form__new-room">
              <input
                type="text"
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
                placeholder="new-room-name"
                maxLength={64}
                className="user-form__input"
                pattern="[A-Za-z0-9_\-]+"
              />
              <button type="button" onClick={handleCreateRoom} className="user-form__create-go">
                Create
              </button>
            </div>
          )}

          {error && <p className="user-form__error" role="alert">{error}</p>}

          <button type="submit" className="user-form__button" disabled={!name.trim() || !room.trim()}>
            Join #{room || "room"}
          </button>
        </form>
      </div>
    </div>
  );
}
