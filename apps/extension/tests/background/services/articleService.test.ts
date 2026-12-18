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

describe("article API operations", () => {
  it("accepts a separate session and saves with its access token", async () => {
    const auth = await import("../../../src/background/services/authService");
    const articles = await import("../../../src/background/services/articleService");
    await auth.acceptSession({ accessToken: token, user: { email: "reader@example.com" } });
    fetchMock.mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: "r1" }) });
    expect(await articles.saveArticle({ title: "Story", url: "https://example.com/story", content: "<article><h1>Story</h1><p>Read me.</p></article>" })).toEqual({ status: "saved", id: "r1" });
    expect(fetchMock.mock.calls[0]?.[1]?.headers.get("Authorization")).toBe(`Bearer ${token}`);
    expect((fetchMock.mock.calls[0]?.[0] as URL).pathname).toBe("/reader/resources");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(fetchMock.mock.calls[0]?.[1]?.headers.get("Content-Type")).toBe("application/json");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ title: "Story", url: "https://example.com/story", content: "<article><h1>Story</h1><p>Read me.</p></article>" }));
  });

  it("checks saved status using the authenticated by-url endpoint", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com/api/");
    const auth = await import("../../../src/background/services/authService");
    const articles = await import("../../../src/background/services/articleService");
    await auth.acceptSession({ accessToken: token, user: { email: "reader@example.com" } });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 }).mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ hasContent: false }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: "r1", hasContent: true }) });

    expect(await articles.checkArticle("https://example.com/story#section")).toEqual({ status: "not-saved" });
    expect(await articles.checkArticle("https://example.com/story")).toEqual({ status: "not-saved" });
    expect(await articles.checkArticle("https://example.com/story")).toEqual({ status: "saved", id: "r1" });

    const endpoint = fetchMock.mock.calls[0]?.[0] as URL;
    expect(endpoint.pathname).toBe("/api/reader/resources/by-url");
    expect(endpoint.searchParams.get("url")).toBe("https://example.com/story#section");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("GET");
    expect(fetchMock.mock.calls[0]?.[1]?.headers.get("Authorization")).toBe(`Bearer ${token}`);
  });

  it("accepts a successful save to an existing resource", async () => {
    const auth = await import("../../../src/background/services/authService");
    const articles = await import("../../../src/background/services/articleService");
    await auth.acceptSession({ accessToken: token, user: { email: "reader@example.com" } });
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: "r1" }) });
    expect(await articles.saveArticle({ title: "Story", url: "https://example.com/story", content: "<article><h1>Story</h1><p>Read me.</p></article>" })).toEqual({ status: "already-saved", id: "r1" });
  });

  it("requires sign in when no session is available", async () => {
    const auth = await import("../../../src/background/services/authService");
    const articles = await import("../../../src/background/services/articleService");
    await expect(articles.checkArticle("https://example.com/story"))
      .rejects.toBeInstanceOf(auth.SessionExpiredError);
    await expect(articles.saveArticle({ title: "Story", url: "https://example.com/story", content: "<article><h1>Story</h1><p>Read me.</p></article>" }))
      .rejects.toBeInstanceOf(auth.SessionExpiredError);
  });

  it("refreshes an expired access token using only the extension cookie", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com/api");
    const auth = await import("../../../src/background/services/authService");
    const articles = await import("../../../src/background/services/articleService");
    const expired = `x.${btoa(JSON.stringify({ exp: 1 }))}.x`;
    await auth.acceptSession({ accessToken: expired, user: { email: "reader@example.com" } });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ accessToken: token, user: { email: "reader@example.com" } }),
    }).mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: "r1" }) });

    expect(await articles.saveArticle({ title: "Story", url: "https://example.com/story", content: "<article><h1>Story</h1><p>Read me.</p></article>" })).toEqual({ status: "saved", id: "r1" });

    expect((fetchMock.mock.calls[0]?.[0] as URL).pathname).toBe("/api/auth/extension-refresh");
    expect(fetchMock.mock.calls[0]?.[1]).toEqual({ method: "POST", credentials: "include" });
    expect(stored.authSession).toEqual({ accessToken: token, email: "reader@example.com" });
    expect((fetchMock.mock.calls[1]?.[0] as URL).pathname).toBe("/api/reader/resources");
    expect(fetchMock.mock.calls[1]?.[1]?.headers.get("Authorization")).toBe(`Bearer ${token}`);
  });
});

describe("article API errors", () => {
  it.each(["check", "save"])("preserves server errors when articles %s fails", async (operation) => {
    const auth = await import("../../../src/background/services/authService");
    const articles = await import("../../../src/background/services/articleService");
    await auth.acceptSession({ accessToken: token, user: { email: "reader@example.com" } });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { message: "Article request failed" } }), { status: 500 }));
    const request = operation === "check" ? articles.checkArticle("https://example.com/story")
      : articles.saveArticle({ title: "Story", url: "https://example.com/story", content: "<p>Story</p>" });
    await expect(request).rejects.toThrow("Article request failed");
  });
});
