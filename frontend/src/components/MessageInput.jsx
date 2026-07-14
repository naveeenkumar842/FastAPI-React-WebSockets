import { useRef, useState } from "react";

const TYPING_DEBOUNCE_MS = 800;

export default function MessageInput({ onSendText, onSendFile, onTypingChange, disabled }) {
  const [text, setText] = useState("");
  const [pendingFile, setPendingFile] = useState(null); // {name, url, type, size}
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const typingTimeoutRef = useRef(null);
  const fileInputRef = useRef(null);

  const handleChange = (e) => {
    const value = e.target.value;
    setText(value);

    if (value.trim() && onTypingChange) {
      onTypingChange(true);
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => onTypingChange(false), TYPING_DEBOUNCE_MS);
    } else if (onTypingChange) {
      clearTimeout(typingTimeoutRef.current);
      onTypingChange(false);
    }
  };

  const handleFilePick = () => fileInputRef.current?.click();

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;

    setUploadError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) {
        const detail = await res.json().catch(() => ({ detail: "Upload failed" }));
        throw new Error(detail.detail || "Upload failed");
      }
      const meta = await res.json();
      setPendingFile(meta);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const clearPendingFile = () => {
    setPendingFile(null);
    setUploadError(null);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed && !pendingFile) return;

    if (pendingFile) {
      onSendFile({ ...pendingFile, caption: trimmed || null });
      setPendingFile(null);
    } else {
      onSendText(trimmed);
    }
    setText("");
    clearTimeout(typingTimeoutRef.current);
    onTypingChange?.(false);
  };

  const canSend = !disabled && !uploading && (text.trim() || pendingFile);

  return (
    <form className="message-input" onSubmit={handleSubmit}>
      {pendingFile && (
        <div className="message-input__pending">
          <span className="message-input__pending-icon">📎</span>
          <span className="message-input__pending-name">{pendingFile.name}</span>
          <button
            type="button"
            className="message-input__pending-clear"
            onClick={clearPendingFile}
            aria-label="Remove attachment"
          >×</button>
        </div>
      )}
      {uploadError && (
        <div className="message-input__error" role="alert">{uploadError}</div>
      )}
      <div className="message-input__row">
        <button
          type="button"
          className="message-input__icon-btn"
          onClick={handleFilePick}
          disabled={disabled || uploading}
          aria-label="Attach file"
          title="Attach file"
        >📎</button>
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileChange}
          hidden
          accept="image/*,application/pdf,text/plain,application/json,application/zip"
        />
        <input
          type="text"
          value={text}
          onChange={handleChange}
          placeholder={
            uploading ? "Uploading…"
            : disabled ? "Connecting…"
            : pendingFile ? "Add a caption (optional)" : "Type a message"
          }
          maxLength={2000}
          disabled={disabled}
          className="message-input__field"
        />
        <button type="submit" disabled={!canSend} className="message-input__button">
          Send
        </button>
      </div>
    </form>
  );
}
