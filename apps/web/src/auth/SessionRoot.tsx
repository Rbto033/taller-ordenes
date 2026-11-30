import { useEffect, useState, useSyncExternalStore } from "react";
import App from "../App.tsx";
import { apiErrorMessage } from "../api-error.ts";
import Auth from "./Auth.tsx";
import {
  closeSession,
  refreshCurrentSession,
} from "./session-lifecycle.ts";
import { getSnapshot, subscribe } from "./session-store.ts";

export default function SessionRoot() {
  const { session, message } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [sessionNotice, setSessionNotice] = useState("");

  useEffect(() => {
    setSessionNotice("");
  }, [session?.id]);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(
      () => {
        closeSession(session.id, "La sesión venció. Inicia sesión nuevamente.");
      },
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [session]);

  async function handleRefresh(sessionId: number) {
    if (refreshing) return;
    setRefreshing(true);
    setSessionNotice("");
    try {
      await refreshCurrentSession(sessionId);
      setSessionNotice("Sesión renovada correctamente.");
    } catch (cause) {
      const errorText = apiErrorMessage(cause, false);
      closeSession(
        sessionId,
        `${errorText} Inicia sesión nuevamente.`,
      );
    } finally {
      setRefreshing(false);
    }
  }

  if (!session) return <Auth notice={message} />;
  return (
    <App
      key={session.id}
      session={session}
      refreshing={refreshing}
      sessionNotice={sessionNotice}
      onRefresh={() => void handleRefresh(session.id)}
      onLogout={() => closeSession(session.id)}
    />
  );
}