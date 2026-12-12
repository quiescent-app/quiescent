import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ExtensionInstallBanner } from "../src/components/custom/ExtensionInstallBanner";
import { useExtensionPresence } from "../src/hooks/useExtensionPresence";
import { detectExtension } from "../src/utils/detectExtension";

vi.mock("../src/utils/detectExtension", () => ({
  configuredExtensionId: null,
  detectExtension: vi.fn(),
}));

const extensionId = "a".repeat(32);
const detect = vi.mocked(detectExtension);

afterEach(() => {
  cleanup();
  detect.mockReset();
});

describe("useExtensionPresence", () => {
  it("skips detection when no extension ID is configured", () => {
    const { result } = renderHook(() => useExtensionPresence(null));
    expect(result.current).toBe("unknown");
    expect(detect).not.toHaveBeenCalled();
  });

  it("reports missing, then installed after the reader returns to the tab", async () => {
    detect.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { result } = renderHook(() => useExtensionPresence(extensionId));
    expect(result.current).toBe("checking");
    await waitFor(() => expect(result.current).toBe("missing"));

    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await waitFor(() => expect(result.current).toBe("installed"));
    expect(detect).toHaveBeenCalledTimes(2);
  });

  it("shows the banner again if the extension is removed", async () => {
    detect.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const { result } = renderHook(() => useExtensionPresence(extensionId));
    await waitFor(() => expect(result.current).toBe("installed"));

    act(() => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(result.current).toBe("missing"));
  });
});

describe("ExtensionInstallBanner", () => {
  it("links to the Chrome Web Store in a new tab", () => {
    render(<ExtensionInstallBanner />);
    expect(screen.getByRole("heading", { name: "Install the extension to start saving" })).toBeTruthy();
    const link = screen.getByRole("link", { name: /Add to Chrome/ });
    expect(link.getAttribute("href")).toBe("https://chromewebstore.google.com/search/Quiescent");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(screen.getByRole("button", { name: "Refresh this page" })).toBeTruthy();
  });
});
