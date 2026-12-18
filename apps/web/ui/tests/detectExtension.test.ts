import { afterEach, describe, expect, it, vi } from "vitest";

import { detectExtension } from "../src/utils/detectExtension";

const extensionId = "a".repeat(32);
type Reply = { ok?: boolean } | undefined;

function stubRuntime(respond: (callback: (reply: Reply) => void, runtime: { lastError?: { message: string } }) => void) {
  const runtime: { lastError?: { message: string }; sendMessage: ReturnType<typeof vi.fn> } = {
    sendMessage: vi.fn((_id: string, _message: unknown, callback: (reply: Reply) => void) => respond(callback, runtime)),
  };
  Object.assign(window, { chrome: { runtime } });
  return runtime;
}

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(window, "chrome");
});

describe("detectExtension", () => {
  it("is false when the browser exposes no extension messaging", async () => {
    expect(await detectExtension(extensionId)).toBe(false);
  });

  it("is true when the extension answers the ping", async () => {
    const runtime = stubRuntime((callback) => callback({ ok: true }));
    expect(await detectExtension(extensionId)).toBe(true);
    expect(runtime.sendMessage).toHaveBeenCalledWith(extensionId, { type: "PING" }, expect.any(Function));
  });

  it("is false when Chrome reports the extension is not there", async () => {
    stubRuntime((callback, runtime) => {
      runtime.lastError = { message: "Could not establish connection. Receiving end does not exist." };
      callback(undefined);
    });
    expect(await detectExtension(extensionId)).toBe(false);
  });

  it("is false when the extension never answers", async () => {
    vi.useFakeTimers();
    stubRuntime(() => {});
    const result = detectExtension(extensionId);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await result).toBe(false);
  });
});
