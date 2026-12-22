import type { AuthStatus } from "../../types/auth";
import { apiUrl, errorMessage } from "../api/apiClient";

type Session = {
  accessToken: string;
  email: string;
};

const SESSION_KEY = "authSession";
const REFRESH_BUFFER_SECONDS = 60;
let refreshPromise: Promise<Session> | null = null;
let generation = 0;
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
  const result = body as { accessToken?: unknown; user?: { email?: unknown } };
  if (typeof result?.accessToken !== "string") {
    throw new Error("Invalid authentication response.");
  }
  return { accessToken: result.accessToken, email: typeof result.user?.email === "string" ? result.user.email : email };
}

async function refresh(session: Session): Promise<Session> {
  if (refreshPromise) return refreshPromise;
  const version = generation;
  refreshPromise = (async () => {
    const response = await fetch(apiUrl("/auth/extension-refresh"), {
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

// Installation and popup startup can overlap. Exchange the web cookie only once.
let statusPromise: Promise<AuthStatus> | null = null;

export function getAuthStatus(): Promise<AuthStatus> {
  statusPromise ??= resolveAuthStatus().finally(() => { statusPromise = null; });
  return statusPromise;
}

async function resolveAuthStatus(): Promise<AuthStatus> {
  const version = generation;
  const session = await readSession();
  if (session) {
    try {
      const current = expiresSoon(session.accessToken) ? await refresh(session) : session;
      return { authenticated: true, email: current.email };
    } catch (error) {
      if (!(error instanceof SessionExpiredError)) throw error;
    }
  }

  if (version !== generation) throw new Error("Session changed. Try again.");
  const response = await fetch(apiUrl("/auth/extension-sync"), {
    method: "POST",
    credentials: "include",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401 || response.status === 403) return { authenticated: false };
  if (!response.ok) throw new Error(await errorMessage(response));
  const tokens = await response.json();
  if (version !== generation) throw new Error("Session changed. Try again.");
  return acceptSession(tokens);
}

export async function acceptSession(input: unknown): Promise<AuthStatus> {
  const value = input as { accessToken?: unknown; user?: { email?: unknown } };
  if (typeof value?.accessToken !== "string" || typeof value.user?.email !== "string") {
    throw new Error("Invalid session handoff.");
  }
  generation += 1;
  await writeSession({ accessToken: value.accessToken, email: value.user.email });
  return { authenticated: true, email: value.user.email };
}

export async function authenticatedRequest(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  let session = await readSession();
  if (!session) throw new SessionExpiredError("Sign in to save articles.");
  const endpoint = apiUrl(path);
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
