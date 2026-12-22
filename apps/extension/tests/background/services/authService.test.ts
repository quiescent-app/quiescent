import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let stored: Record<string, unknown>;
const fetchMock = vi.fn();
const token = `x.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 900 }))}.x`;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_API_BASE_URL", "http://localhost:3000");
  stored = {};
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("chrome", { storage: { local: {
    setAccessLevel: vi.fn().mockResolvedValue(undefined),
    get: vi.fn(async () => ({ ...stored })),
    set: vi.fn(async (value: Record<string, unknown>) => { Object.assign(stored, value); }),
    remove: vi.fn(async (key: string) => { delete stored[key]; }),
  } } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("authentication and sessions", () => {
  it("accepts a separate session and reports its authentication status", async () => {
    const auth = await import("../../../src/background/services/authService");
    await auth.acceptSession({ accessToken: token, user: { email: "reader@example.com" } });
    expect(await auth.getAuthStatus()).toEqual({ authenticated: true, email: "reader@example.com" });
    expect(stored.authSession).toEqual({ accessToken: token, email: "reader@example.com" });
  });

  it("rejects malformed handoff data", async () => {
    const auth = await import("../../../src/background/services/authService");
    await expect(auth.acceptSession({ accessToken: token })).rejects.toThrow("Invalid session handoff");
  });

  it("clears an expired extension session when its cookie is rejected", async () => {
    const auth = await import("../../../src/background/services/authService");
    const expired = `x.${btoa(JSON.stringify({ exp: 1 }))}.x`;
    await auth.acceptSession({ accessToken: expired, user: { email: "reader@example.com" } });
    fetchMock.mockResolvedValue({ ok: false, status: 401 });

    expect(await auth.getAuthStatus()).toEqual({ authenticated: false });
    expect(stored.authSession).toBeUndefined();
  });

  it("removes a legacy refresh token from extension storage", async () => {
    stored.authSession = { accessToken: token, refreshToken: "legacy-token", email: "reader@example.com" };
    const auth = await import("../../../src/background/services/authService");

    expect(await auth.getAuthStatus()).toEqual({ authenticated: true, email: "reader@example.com" });
    expect(stored.authSession).toEqual({ accessToken: token, email: "reader@example.com" });
  });

  it("shares the web session exchange between installation and popup, then saves with the new token", async () => {
    const auth = await import("../../../src/background/services/authService");
    fetchMock.mockResolvedValueOnce(Response.json({ accessToken: token, user: { email: "reader@example.com" } }));
    const status = { authenticated: true, email: "reader@example.com" };
    expect(await Promise.all([auth.getAuthStatus(), auth.getAuthStatus()])).toEqual([status, status]);
    expect(await auth.getAuthStatus()).toEqual(status);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0].pathname).toBe("/auth/extension-sync");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "POST", credentials: "include" });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }));
    await auth.authenticatedRequest("/reader/resources", { method: "POST" });
    expect(fetchMock.mock.calls[1][1].headers.get("Authorization")).toBe("Bearer " + token);
  });

  it("retries on popup open after the user signs in on the web", async () => {
    const auth = await import("../../../src/background/services/authService");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ accessToken: token, user: { email: "reader@example.com" } }));
    expect(await auth.getAuthStatus()).toEqual({ authenticated: false });
    expect(await auth.getAuthStatus()).toEqual({ authenticated: true, email: "reader@example.com" });
  });

  it("recovers from a rejected extension cookie using an active web session", async () => {
    const auth = await import("../../../src/background/services/authService");
    await auth.acceptSession({ accessToken: "expired", user: { email: "old@example.com" } });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ accessToken: token, user: { email: "reader@example.com" } }));
    expect(await auth.getAuthStatus()).toEqual({ authenticated: true, email: "reader@example.com" });
    expect(fetchMock.mock.calls.map(([url]) => url.pathname)).toEqual(["/auth/extension-refresh", "/auth/extension-sync"]);
  });

  it("reports signed out when no session is available", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    const auth = await import("../../../src/background/services/authService");
    expect(await auth.getAuthStatus()).toEqual({ authenticated: false });
  });
});

describe("authenticatedRequest", () => {
  async function signIn(accessToken = token) {
    const auth = await import("../../../src/background/services/authService");
    await auth.acceptSession({ accessToken, user: { email: "reader@example.com" } });
    return auth;
  }

  it.each([
    { "X-Request-ID": "request-id", authorization: "old-token" },
    [["X-Request-ID", "request-id"], ["authorization", "old-token"]] as [string, string][],
    new Headers({ "X-Request-ID": "request-id", authorization: "old-token" }),
  ])("preserves request options and headers while replacing authorization (%#)", async (headers) => {
    const auth = await signIn();
    const originalHeaders = new Headers(headers);
    const response = new Response(null, { status: 204 });
    fetchMock.mockResolvedValue(response);
    const options: RequestInit = { method: "PATCH", headers, body: "payload", credentials: "omit" };

    expect(await auth.authenticatedRequest("/resources/123?mode=test", options)).toBe(response);
    const [endpoint, sent] = fetchMock.mock.calls[0];
    expect(endpoint.toString()).toBe("http://localhost:3000/resources/123?mode=test");
    expect(sent).toMatchObject({ method: "PATCH", body: "payload", credentials: "omit" });
    expect(sent.headers.get("Authorization")).toBe(`Bearer ${token}`);
    expect(sent.headers.get("X-Request-ID")).toBe("request-id");
    expect([...new Headers(headers)]).toEqual([...originalHeaders]);
  });

  it("supports default request options", async () => {
    const auth = await signIn();
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    await auth.authenticatedRequest("/resources");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][1].headers.get("Authorization")).toBe(`Bearer ${token}`);
  });

  it("requires a stored session before fetching", async () => {
    const auth = await import("../../../src/background/services/authService");
    await expect(auth.authenticatedRequest("/resources")).rejects.toBeInstanceOf(auth.SessionExpiredError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["https://other.example/resources", "//other.example/resources", "https://localhost:3000/resources", "http://localhost:3001/resources"])("rejects an endpoint outside the configured origin: %s", async (path) => {
    const auth = await signIn();
    await expect(auth.authenticatedRequest(path)).rejects.toThrow("configured API origin");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows absolute URLs within the configured origin", async () => {
    const auth = await signIn();
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    await auth.authenticatedRequest("http://localhost:3000/resources");
    expect(fetchMock.mock.calls[0][0].origin).toBe("http://localhost:3000");
  });

  it("refreshes a token within the expiry buffer before sending the request", async () => {
    const expiring = `x.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 30 }))}.x`;
    const auth = await signIn(expiring);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: token })))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    await auth.authenticatedRequest("/resources");
    expect(fetchMock.mock.calls[0][0].pathname).toBe("/auth/extension-refresh");
    expect(fetchMock.mock.calls[0][1]).toEqual({ method: "POST", credentials: "include" });
    expect(fetchMock.mock.calls[1][1].headers.get("Authorization")).toBe(`Bearer ${token}`);
    expect(stored.authSession).toEqual({ accessToken: token, email: "reader@example.com" });
  });

  it("refreshes after a 401 and retries once with the same request body and headers", async () => {
    const auth = await signIn();
    const renewed = `x.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 1800 }))}.x`;
    const response = new Response(null, { status: 201 });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: renewed })))
      .mockResolvedValueOnce(response);

    expect(await auth.authenticatedRequest("/resources", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: '{"value":1}',
    })).toBe(response);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const first = fetchMock.mock.calls[0];
    const retry = fetchMock.mock.calls[2];
    expect(retry[0].toString()).toBe(first[0].toString());
    expect(retry[1]).toMatchObject({ method: "POST", body: '{"value":1}' });
    expect(first[1].headers.get("Authorization")).toBe(`Bearer ${token}`);
    expect(retry[1].headers.get("Authorization")).toBe(`Bearer ${renewed}`);
    expect(retry[1].headers.get("Content-Type")).toBe("application/json");
  });

  it("throws SessionExpiredError after a second 401 without retrying again", async () => {
    const auth = await signIn();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: token })))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(auth.authenticatedRequest("/resources")).rejects.toBeInstanceOf(auth.SessionExpiredError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("clears the session and stops when refresh returns 401", async () => {
    const auth = await signIn();
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    await expect(auth.authenticatedRequest("/resources")).rejects.toBeInstanceOf(auth.SessionExpiredError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(stored.authSession).toBeUndefined();
  });

  it("keeps a newer account when an earlier refresh finishes late", async () => {
    const auth = await signIn("expired");
    let finishRefresh!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>(resolve => { finishRefresh = resolve; }));
    const pending = auth.getAuthStatus();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await auth.acceptSession({ accessToken: token, user: { email: "owner@example.com" } });
    finishRefresh(new Response(JSON.stringify({ accessToken: "old" })));
    await expect(pending).rejects.toThrow("Session changed");
    expect(await auth.getAuthStatus()).toEqual({ authenticated: true, email: "owner@example.com" });
  });

  it("shows the account returned by the refresh endpoint", async () => {
    const auth = await signIn("expired");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      accessToken: token, user: { email: "owner@example.com" },
    })));
    expect(await auth.getAuthStatus()).toEqual({ authenticated: true, email: "owner@example.com" });
  });

  it("shares a single refresh between concurrent requests", async () => {
    const auth = await signIn("invalid-token");
    let finishRefresh!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>(resolve => { finishRefresh = resolve; }))
      .mockResolvedValue(new Response(null, { status: 200 }));
    const requests = [auth.authenticatedRequest("/first"), auth.authenticatedRequest("/second")];
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    finishRefresh(new Response(JSON.stringify({ accessToken: token })));
    await Promise.all(requests);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.filter(([url]) => url.pathname === "/auth/extension-refresh")).toHaveLength(1);
  });

  it("preserves refresh errors and allows a subsequent refresh attempt", async () => {
    const auth = await signIn("invalid-token");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "Refresh unavailable" } }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: token })))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(auth.authenticatedRequest("/resources")).rejects.toThrow("Refresh unavailable");
    expect(stored.authSession).toBeDefined();
    await expect(auth.authenticatedRequest("/resources")).resolves.toHaveProperty("status", 200);
  });

  it("returns non-401 error responses for callers to handle", async () => {
    const auth = await signIn();
    const response = new Response(null, { status: 503 });
    fetchMock.mockResolvedValue(response);
    expect(await auth.authenticatedRequest("/resources")).toBe(response);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("propagates network failures without retrying", async () => {
    const auth = await signIn();
    fetchMock.mockRejectedValue(new Error("Network unavailable"));
    await expect(auth.authenticatedRequest("/resources")).rejects.toThrow("Network unavailable");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
