import type { AuthUser, TokenResponse } from "./auth-contract.ts";

export interface Session {
  readonly id: number;
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly user: Readonly<AuthUser>;
  readonly expiresAt: number;
  readonly refreshExpiresAt: number;
}

interface Snapshot {
  readonly session: Session | null;
  readonly message: string;
}

let serial = 0;
let snapshot: Snapshot = { session: null, message: "" };
const listeners = new Set<() => void>();

export function getSnapshot(): Snapshot {
  return snapshot;
}

export function getSession(): Session | null {
  return snapshot.session;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  for (const listener of listeners) listener();
}

export function beginSession(tokens: TokenResponse, user: AuthUser): Session {
  const now = Date.now();
  const session: Session = Object.freeze({
    id: ++serial,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    user: Object.freeze({ ...user }),
    expiresAt: now + tokens.expires_in * 1000,
    refreshExpiresAt: now + tokens.refresh_expires_in * 1000,
  });
  snapshot = { session, message: "" };
  notify();
  return session;
}

export function rotateSessionTokens(
  expectedId: number,
  tokens: TokenResponse,
  user: AuthUser,
): Session | null {
  const current = snapshot.session;
  if (!current || current.id !== expectedId) return null;
  const now = Date.now();
  const updated: Session = Object.freeze({
    id: current.id,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    user: Object.freeze({ ...user }),
    expiresAt: now + tokens.expires_in * 1000,
    refreshExpiresAt: Math.min(
      current.refreshExpiresAt,
      now + tokens.refresh_expires_in * 1000,
    ),
  });
  snapshot = { session: updated, message: "" };
  notify();
  return updated;
}

export function dropSession(expectedId: number, message: string): boolean {
  if (snapshot.session?.id !== expectedId) return false;
  snapshot = { session: null, message };
  notify();
  return true;
}