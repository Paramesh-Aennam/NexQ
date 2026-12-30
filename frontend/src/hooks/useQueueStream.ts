import { useEffect, useRef, useState } from "react";
import type { QueueEventEnvelope } from "../types";

export type ConnectionStatus = "live" | "reconnecting" | "offline";

function buildWsUrl(queueId: string): string {
  const envWs = import.meta.env.VITE_WS_BASE_URL as string | undefined;
  if (envWs) {
    return `${envWs.replace(/\/+$/, "")}/api/v1/ws/queues/${queueId}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/v1/ws/queues/${queueId}`;
}

export function useQueueStream(
  queueId: string | null | undefined,
  onEvent: (evt: QueueEventEnvelope) => void
): { connected: boolean; status: ConnectionStatus } {
  const [status, setStatus] = useState<ConnectionStatus>("offline");
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    if (!queueId) {
      setStatus("offline");
      return;
    }

    let disposed = false;
    let hasConnectedOnce = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      setStatus(hasConnectedOnce ? "reconnecting" : "reconnecting");
      socket = new WebSocket(buildWsUrl(queueId));

      socket.onopen = () => {
        if (disposed) return;
        hasConnectedOnce = true;
        setStatus("live");
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send("ping");
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as QueueEventEnvelope;
          if (parsed.event !== "pong") {
            callbackRef.current(parsed);
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (disposed) {
          setStatus("offline");
          return;
        }
        setStatus("reconnecting");
        reconnectTimer = window.setTimeout(connect, 2000);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      setStatus("offline");
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      socket?.close();
    };
  }, [queueId]);

  return { connected: status === "live", status };
}
