import MessageList from "./MessageList.jsx";
import MessageInput from "./MessageInput.jsx";

export default function ChatWindow({
  room,
  currentUser,
  users,
  messages,
  typingUsers,
  status,
  onSendText,
  onSendFile,
  onTypingChange,
  onLeave,
  onSwitchRoom,
  rooms,
}) {
  const statusLabel = {
    connecting: "Connecting…",
    open: "Connected",
    closed: "Disconnected — retrying…",
  }[status] || status;

  return (
    <div className="chat">
      <header className="chat__header">
        <div className="chat__header-left">
          <h1>
            <span className="chat__hash">#</span>{room}
          </h1>
          <p className="chat__status">
            <span className={`chat__status-dot chat__status-dot--${status}`} />
            {statusLabel}
          </p>
        </div>
        <div className="chat__meta">
          <div className="chat__users">
            <strong>Online:</strong>{" "}
            {users.length === 0 ? "—" : users.join(", ")}
          </div>
          <div className="chat__user">
            Signed in as <strong>{currentUser}</strong>
          </div>
          <button onClick={onLeave} className="chat__leave">Leave</button>
        </div>
      </header>

      {rooms && rooms.length > 1 && (
        <nav className="room-tabs" aria-label="Switch room">
          {rooms.map((r) => (
            <button
              key={r}
              className={`room-tabs__btn ${r === room ? "is-active" : ""}`}
              onClick={() => r !== room && onSwitchRoom(r)}
              disabled={status !== "open"}
            >
              # {r}
            </button>
          ))}
        </nav>
      )}

      <MessageList
        messages={messages}
        currentUser={currentUser}
        typingUsers={typingUsers}
      />

      <MessageInput
        onSendText={onSendText}
        onSendFile={onSendFile}
        onTypingChange={onTypingChange}
        disabled={status !== "open"}
      />
    </div>
  );
}
