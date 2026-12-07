import { afterEach, describe, expect, it, vi } from "vitest";
import { apiOrigin, errorMessage } from "../../../src/background/api/apiClient";

afterEach(() => vi.unstubAllEnvs());

describe("apiOrigin", () => {
  it.each(["http://localhost:3000", "https://api.example.com/"])("accepts an HTTP(S) origin: %s", (origin) => {
    vi.stubEnv("VITE_API_BASE_URL", ` ${origin} `);
    expect(apiOrigin()).toBe(new URL(origin).origin);
  });

  it.each([undefined, "", "   "])("requires configuration: %s", (origin) => {
    vi.stubEnv("VITE_API_BASE_URL", origin);
    expect(apiOrigin).toThrow("API URL is not configured.");
  });

  it.each(["ftp://api.example.com", "https://api.example.com/path", "https://api.example.com/?query=1", "https://api.example.com/#hash"])("rejects a URL that is not an HTTP(S) origin: %s", (origin) => {
    vi.stubEnv("VITE_API_BASE_URL", origin);
    expect(apiOrigin).toThrow("API URL must be an HTTP(S) origin.");
  });

  it("rejects malformed URLs", () => {
    vi.stubEnv("VITE_API_BASE_URL", "not a url");
    expect(apiOrigin).toThrow();
  });
});

describe("errorMessage", () => {
  it("returns the API's error message", async () => {
    const response = new Response(JSON.stringify({ error: { message: "Access denied" } }), { status: 403 });
    expect(await errorMessage(response)).toBe("Access denied");
  });

  it.each(["not JSON", "null", "{}", '{"error":{}}', '{"error":{"message":""}}'])("falls back to the response status for %s", async (body) => {
    expect(await errorMessage(new Response(body, { status: 503 }))).toBe("Request failed (503).");
  });
});
