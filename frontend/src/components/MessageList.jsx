import { useEffect, useRef, useState } from "react";

function formatTime(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

function isImage(type) {
  return typeof type === "string" && type.startsWith("image/");
}

function FileMessage({ msg }) {
  const [broken, setBroken] = useState(false);

  if (isImage(msg.file_type) && !broken) {
    return (
      <a href={msg.file_url} target="_blank" rel="noreferrer" className="message__image-link">
        <img
          src={msg.file_url}
          alt={msg.file_name || "image"}
          className="message__image"
          loading="lazy"
          onError={() => setBroken(true)}
        />
        {msg.text && <p className="message__text message__text--caption">{msg.text}</p>}
      </a>
    );
  }

  return (
    <a href={msg.file_url} target="_blank" rel="noreferrer" className="message__file">
      <span className="message__file-icon" aria-hidden>📎</span>
      <span className="message__file-info">
        <span className="message__file-name">{msg.file_name || "file"}</span>
        {msg.file_size ? <span className="message__file-size">{formatSize(msg.file_size)}</span> : null}
      </span>
    </a>
  );
}

export default function MessageList({ messages, currentUser, typingUsers }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUsers]);

  const typingList = (typingUsers || []).filter((u) => u !== currentUser);

  return (
    <div className="message-list">
      {messages.length === 0 && (
        <p className="message-list__empty">No messages yet — say hi!</p>
      )}
      {messages.map((msg) => {
        const isSelf = msg.username === currentUser;
        const isFile = msg.kind === "file";
        return (
          <div
            key={msg.id}
            className={`message ${isSelf ? "message--self" : "message--other"}`}
          >
            {!isSelf && <div className="message__author">{msg.username}</div>}
            <div className={`message__bubble ${isFile ? "message__bubble--file" : ""}`}>
              {isFile ? (
                <FileMessage msg={msg} />
              ) : (
                <p className="message__text">{msg.text}</p>
              )}
              <span className="message__time">{formatTime(msg.timestamp)}</span>
            </div>
          </div>
        );
      })}
      {typingList.length > 0 && (
        <div className="typing-indicator" aria-live="polite">
          <span className="typing-indicator__dots">
            <span /><span /><span />
          </span>
          {typingList.length === 1
            ? `${typingList[0]} is typing…`
            : `${typingList.join(", ")} are typing…`}
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}
