import { beforeEach, describe, expect, it, vi } from "vitest";

type ExternalListener = (
  message: unknown,
  sender: { url?: string },
  sendResponse: (reply: unknown) => void,
) => boolean | undefined;

let external: ExternalListener;

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_WEB_BASE_URL", "https://quiescent.app");
  vi.stubGlobal("chrome", {
    runtime: {
      getManifest: () => ({ version: "9.9.9" }),
      onInstalled: { addListener: vi.fn() },
      onMessage: { addListener: vi.fn() },
      onMessageExternal: { addListener: (listener: ExternalListener) => { external = listener; } },
    },
  });
  await import("../../src/background/index");
});

describe("external PING", () => {
  it("answers the Quiescent web app", () => {
    const sendResponse = vi.fn();
    external({ type: "PING" }, { url: "https://quiescent.app/library" }, sendResponse);
    expect(sendResponse).toHaveBeenCalledWith({ ok: true, version: "9.9.9" });
  });

  it("ignores other sites", () => {
    const sendResponse = vi.fn();
    external({ type: "PING" }, { url: "https://example.com/" }, sendResponse);
    external({ type: "PING" }, {}, sendResponse);
    expect(sendResponse).not.toHaveBeenCalled();
  });
});
