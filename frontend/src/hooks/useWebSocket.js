import { useCallback, useEffect, useRef, useState } from "react";

/**
 * useWebSocket — connects to ws(s)://<host>/ws/<room>/<username>.
 * Reconnects automatically with exponential backoff (1s → 2s → 4s, capped at 15s).
 * Returns the latest event from `getLatestEvent()` for one-shot effects.
 */
export function useWebSocket({ room, username, onEvent, enabled = true }) {
  const [status, setStatus] = useState("connecting"); // connecting | open | closed
  const wsRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const onEventRef = useRef(onEvent);
  const latestEventRef = useRef(null);
  const latestEventSubsRef = useRef(new Set());

  useEffect(() => { onEventRef.current = onEvent; }, [onEvent]);

  const send = useCallback((data) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
      return true;
    }
    return false;
  }, []);

  const getLatestEvent = useCallback(() => latestEventRef.current, []);

  const onLatestEvent = useCallback((cb) => {
    latestEventSubsRef.current.add(cb);
    return () => latestEventSubsRef.current.delete(cb);
  }, []);

  useEffect(() => {
    if (!enabled || !room || !username) return;

    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setStatus("connecting");

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/ws/${encodeURIComponent(room)}/${encodeURIComponent(username)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        setStatus("open");
        reconnectAttemptRef.current = 0;
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const data = JSON.parse(event.data);
          latestEventRef.current = data;
          latestEventSubsRef.current.forEach((cb) => cb(data));
          onEventRef.current?.(data);
        } catch (err) {
          console.error("Bad message:", err);
        }
      };

      ws.onerror = () => { /* onclose handles reconnection */ };

      ws.onclose = () => {
        if (cancelled) return;
        setStatus("closed");
        wsRef.current = null;
        const attempt = reconnectAttemptRef.current++;
        const delay = Math.min(15000, 1000 * 2 ** attempt);
        reconnectTimerRef.current = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onopen = wsRef.onmessage = wsRef.onerror = wsRef.onclose = null;
        try { wsRef.current.close(); } catch { /* noop */ }
        wsRef.current = null;
      }
    };
  }, [room, username, enabled]);

  return { status, send, getLatestEvent, onLatestEvent };
}
