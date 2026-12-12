type ExtensionRuntime = {
  sendMessage: (
    extensionId: string,
    message: unknown,
    callback: (reply?: { ok?: boolean }) => void,
  ) => void;
  lastError?: { message?: string };
};

const EXTENSION_ID_PATTERN = /^[a-p]{32}$/;
// A sleeping extension service worker can take a moment to wake up.
const PING_TIMEOUT_MS = 3000;

/** The published extension's ID, or null when not configured (detection is then skipped). */
export const configuredExtensionId = (() => {
  const id = import.meta.env.VITE_CHROME_EXTENSION_ID?.trim();
  return id && EXTENSION_ID_PATTERN.test(id) ? id : null;
})();

/**
 * Asks the Quiescent extension in this browser whether it is there.
 * Resolves false when Chrome exposes no messaging (not Chrome, or no extension
 * lists this site), when the extension does not answer, or when it errors.
 */
export function detectExtension(extensionId: string): Promise<boolean> {
  const runtime = (window as Window & { chrome?: { runtime?: ExtensionRuntime } }).chrome?.runtime;
  if (!runtime?.sendMessage) return Promise.resolve(false);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (installed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(installed);
    };
    const timer = setTimeout(() => finish(false), PING_TIMEOUT_MS);

    try {
      runtime.sendMessage(extensionId, { type: "PING" }, (reply) => {
        // Reading lastError also stops Chrome logging it as unchecked.
        finish(!runtime.lastError && reply?.ok === true);
      });
    } catch {
      finish(false);
    }
  });
}
