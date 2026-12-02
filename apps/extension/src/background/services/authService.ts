import type { AuthStatus } from "../../types/auth";
import { apiOrigin, errorMessage } from "../api/apiClient";

type Session = {
  accessToken: string;
  email: string;
};

const SESSION_KEY = "authSession";
const REFRESH_BUFFER_SECONDS = 60;
let refreshPromise: Promise<Session> | null = null;
const generation = 0;
let storageReady: Promise<void> | null = null;

export class SessionExpiredError extends Error {}

function ready(): Promise<void> {
  storageReady ??= chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  return storageReady;
}

async function readSession(): Promise<Session | null> {
  await ready();
  const result = await chrome.storage.local.get(SESSION_KEY);
  const value = result[SESSION_KEY] as Partial<Session> | undefined;
  if (!value || typeof value.accessToken !== "string" ||
    typeof value.email !== "string") return null;
  const session = { accessToken: value.accessToken, email: value.email };
  if ("refreshToken" in value) await writeSession(session);
  return session;
}

async function writeSession(session: Session | null): Promise<void> {
  await ready();
  if (session) await chrome.storage.local.set({ [SESSION_KEY]: session });
  else await chrome.storage.local.remove(SESSION_KEY);
}

function expiresSoon(token: string): boolean {
  try {
    const payload = JSON.parse(atob((token.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: number };
    return typeof payload.exp !== "number" || payload.exp <= Date.now() / 1000 + REFRESH_BUFFER_SECONDS;
  } catch {
    return true;
  }
}

function parseTokens(body: unknown, email: string): Session {
  const result = body as { accessToken?: unknown };
  if (typeof result?.accessToken !== "string") {
    throw new Error("Invalid authentication response.");
  }
  return { accessToken: result.accessToken, email };
}

async function refresh(session: Session): Promise<Session> {
  if (refreshPromise) return refreshPromise;
  const version = generation;
  refreshPromise = (async () => {
    const response = await fetch(new URL("/auth/extension-refresh", apiOrigin()), {
      method: "POST",
      credentials: "include",
    });
    if (response.status === 401) {
      if (version === generation) await writeSession(null);
      throw new SessionExpiredError("Your session expired. Sign in again.");
    }
    if (!response.ok) throw new Error(await errorMessage(response));
    const updated = parseTokens(await response.json(), session.email);
    if (version !== generation) throw new Error("Session changed. Try again.");
    await writeSession(updated);
    return updated;
  })();
  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export async function getAuthStatus(): Promise<AuthStatus> {
  const session = await readSession();
  if (!session) return { authenticated: false };
  if (expiresSoon(session.accessToken)) {
    await refresh(session);
    const current = await readSession();
    if (!current) return { authenticated: false };
    return { authenticated: true, email: current.email };
  }
  return { authenticated: true, email: session.email };
}

export async function acceptSession(input: unknown): Promise<AuthStatus> {
  const value = input as { accessToken?: unknown; user?: { email?: unknown } };
  if (typeof value?.accessToken !== "string" || typeof value.user?.email !== "string") {
    throw new Error("Invalid session handoff.");
  }
  await writeSession({ accessToken: value.accessToken, email: value.user.email });
  return { authenticated: true, email: value.user.email };
}

export async function authenticatedRequest(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  let session = await readSession();
  if (!session) throw new SessionExpiredError("Sign in to save articles.");
  const origin = apiOrigin();
  const endpoint = new URL(path, origin);
  if (endpoint.origin !== origin) {
    throw new Error("Authenticated requests must use the configured API origin.");
  }
  if (expiresSoon(session.accessToken)) session = await refresh(session);
  const send = (accessToken: string) => {
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    return fetch(endpoint, { ...options, headers });
  };
  const response = await send(session.accessToken);
  if (response.status === 401) {
    session = await refresh(session);
    const retry = await send(session.accessToken);
    if (retry.status === 401) throw new SessionExpiredError("Your session expired. Sign in again.");
    return retry;
  }
  return response;
}
