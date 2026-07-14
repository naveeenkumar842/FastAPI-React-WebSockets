import { useCallback, useEffect, useState } from "react";
import UserForm from "./components/UserForm.jsx";
import ChatWindow from "./components/ChatWindow.jsx";
import { useWebSocket } from "./hooks/useWebSocket.js";
import "./App.css";

const SESSION_USER_KEY = "chat_user";
const SESSION_ROOM_KEY = "chat_room";

export default function App() {
  const [username, setUsername] = useState(() => sessionStorage.getItem(SESSION_USER_KEY) || "");
  const [room, setRoom] = useState(() => sessionStorage.getItem(SESSION_ROOM_KEY) || "");
  const [rooms, setRooms] = useState([]);
  const [messages, setMessages] = useState([]);
  const [users, setUsers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);

  // Fetch room list once.
  useEffect(() => {
    fetch("/api/rooms")
      .then((r) => r.json())
      .then((d) => setRooms(d.rooms || []))
      .catch(() => setRooms([]));
  }, []);

  const handleEvent = useCallback((event) => {
    switch (event.type) {
      case "history":
        setMessages(Array.isArray(event.messages) ? event.messages : []);
        setUsers([]); // Reset users; join event will repopulate.
        setTypingUsers([]);
        break;
      case "message":
        setMessages((prev) => [
          ...prev,
          {
            id: event.id,
            username: event.username,
            kind: event.kind || "text",
            text: event.text ?? null,
            file_name: event.file_name ?? null,
            file_url: event.file_url ?? null,
            file_type: event.file_type ?? null,
            file_size: event.file_size ?? null,
            timestamp: event.timestamp,
          },
        ]);
        setTypingUsers((prev) => prev.filter((u) => u !== event.username));
        break;
      case "join":
        if (event.users) setUsers(event.users);
        break;
      case "leave":
        if (event.users) setUsers(event.users);
        break;
      case "typing":
        setTypingUsers((prev) => {
          if (event.is_typing) {
            return prev.includes(event.username) ? prev : [...prev, event.username];
          }
          return prev.filter((u) => u !== event.username);
        });
        break;
      default:
        break;
    }
  }, []);

  const { status, send } = useWebSocket({
    room,
    username,
    onEvent: handleEvent,
    enabled: Boolean(username && room),
  });

  const handleJoin = ({ username: u, room: r }) => {
    sessionStorage.setItem(SESSION_USER_KEY, u);
    sessionStorage.setItem(SESSION_ROOM_KEY, r);
    setUsername(u);
    setRoom(r);
  };

  const handleLeave = () => {
    sessionStorage.removeItem(SESSION_USER_KEY);
    sessionStorage.removeItem(SESSION_ROOM_KEY);
    setUsername("");
    setRoom("");
    setMessages([]);
    setUsers([]);
    setTypingUsers([]);
  };

  const handleSwitchRoom = (newRoom) => {
    if (!newRoom || newRoom === room) return;
    sessionStorage.setItem(SESSION_ROOM_KEY, newRoom);
    setMessages([]);
    setUsers([]);
    setTypingUsers([]);
    setRoom(newRoom);
  };

  const handleSendText = (text) => send({ type: "message", text });
  const handleSendFile = (file) =>
    send({
      type: "message",
      text: file.caption || null,
      file: { name: file.name, url: file.url, type: file.type, size: file.size },
    });
  const handleTypingChange = (isTyping) => send({ type: "typing", is_typing: isTyping });

  if (!username || !room) {
    return <UserForm onJoin={handleJoin} />;
  }

  return (
    <div className="app">
      <ChatWindow
        room={room}
        currentUser={username}
        users={users}
        messages={messages}
        typingUsers={typingUsers}
        status={status}
        rooms={rooms}
        onSendText={handleSendText}
        onSendFile={handleSendFile}
        onTypingChange={handleTypingChange}
        onLeave={handleLeave}
        onSwitchRoom={handleSwitchRoom}
      />
    </div>
  );
}
