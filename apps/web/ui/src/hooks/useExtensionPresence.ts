import { useEffect, useState } from "react";

import { configuredExtensionId, detectExtension } from "@/utils/detectExtension";

/** "unknown" means no extension ID is configured, so presence cannot be checked. */
export type ExtensionPresence = "checking" | "installed" | "missing" | "unknown";

/**
 * Checks whether the extension is installed in this browser on mount and again
 * whenever the tab becomes visible, so installing from the Web Store and
 * switching back updates the page without a refresh.
 */
export function useExtensionPresence(extensionId: string | null = configuredExtensionId): ExtensionPresence {
  const [presence, setPresence] = useState<ExtensionPresence>(extensionId ? "checking" : "unknown");

  useEffect(() => {
    if (!extensionId) return;
    let active = true;
    let latest = 0;

    const check = () => {
      const request = ++latest;
      void detectExtension(extensionId).then((installed) => {
        if (active && request === latest) setPresence(installed ? "installed" : "missing");
      });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };

    check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [extensionId]);

  return presence;
}
