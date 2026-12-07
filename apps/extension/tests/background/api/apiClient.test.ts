import { afterEach, describe, expect, it, vi } from "vitest";
import { apiUrl, errorMessage } from "../../../src/background/api/apiClient";

afterEach(() => vi.unstubAllEnvs());

describe("apiUrl", () => {
  it.each([
    ["http://localhost:3000", "/auth/extension-refresh"],
    ["https://api.example.com/", "/auth/extension-refresh"],
    ["https://api.example.com/api", "/api/auth/extension-refresh"],
    ["https://api.example.com/proxy/api/", "/proxy/api/auth/extension-refresh"],
  ])("resolves requests under the API base URL %s", (baseUrl, pathname) => {
    vi.stubEnv("VITE_API_BASE_URL", ` ${baseUrl} `);
    expect(apiUrl("/auth/extension-refresh?source=extension").href)
      .toBe(`${new URL(baseUrl).origin}${pathname}?source=extension`);
  });

  it.each([undefined, "", "   "])("requires configuration: %s", (origin) => {
    vi.stubEnv("VITE_API_BASE_URL", origin);
    expect(() => apiUrl("/resources")).toThrow("API URL is not configured.");
  });

  it.each([
    "ftp://api.example.com",
    "https://reader:password@api.example.com/api",
    "https://api.example.com/api?query=1",
    "https://api.example.com/api#hash",
  ])("rejects an invalid API base URL: %s", (baseUrl) => {
    vi.stubEnv("VITE_API_BASE_URL", baseUrl);
    expect(() => apiUrl("/resources")).toThrow("API URL must be an HTTP(S) base URL");
  });

  it("rejects malformed URLs", () => {
    vi.stubEnv("VITE_API_BASE_URL", "not a url");
    expect(() => apiUrl("/resources")).toThrow();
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
