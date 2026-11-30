import { authApi } from "../api.ts";
import { queryClient } from "../query-client.ts";
import {
  parseMe,
  parseToken,
  type AuthUser,
  type TokenResponse,
} from "./auth-contract.ts";
import {
  beginSession,
  dropSession,
  getSession,
  rotateSessionTokens,
} from "./session-store.ts";

let refreshInFlight: Promise<void> | null = null;

export function openSession(tokens: TokenResponse, user: AuthUser) {
  void queryClient.cancelQueries();
  queryClient.clear();
  return beginSession(tokens, user);
}

export async function refreshCurrentSession(expectedId: number): Promise<void> {
  if (refreshInFlight) return refreshInFlight;

  const task = (async () => {
    const current = getSession();
    if (!current || current.id !== expectedId) return;

    const response = await authApi.post<unknown>("/auth/refresh", {
      refresh_token: current.refreshToken,
    });
    const tokens = parseToken(response.data);
    const identity = await authApi.get<unknown>("/auth/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const user = parseMe(identity.data);
    rotateSessionTokens(expectedId, tokens, user);
  })();

  refreshInFlight = task;
  try {
    await task;
  } finally {
    if (refreshInFlight === task) refreshInFlight = null;
  }
}

export function closeSession(expectedId: number, message = "Sesión cerrada.") {
  const current = getSession();
  const refreshToken =
    current?.id === expectedId ? current.refreshToken : null;

  if (!dropSession(expectedId, message)) return;
  void queryClient.cancelQueries();
  queryClient.clear();

  if (refreshToken) {
    void authApi
      .post("/auth/logout", { refresh_token: refreshToken })
      .catch(() => {
        // Ignora errores de red al cerrar sesión local; la sesión en memoria ya fue eliminada.
      });
  }
}