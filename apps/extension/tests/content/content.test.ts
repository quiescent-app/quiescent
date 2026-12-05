import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("article HTML capture", () => {
  it("returns the current document HTML and URL without changing the page", async () => {
    const addListener = vi.fn();
    vi.stubGlobal("chrome", { runtime: { onMessage: { addListener } } });
    document.body.innerHTML = '<article><h1>Story</h1><p>A <strong>formatted</strong> paragraph.</p><img src="/image.jpg"></article>';
    const html = document.documentElement.outerHTML;
    await import("../../src/content/index");
    const listener = addListener.mock.calls[0][0];
    const respond = vi.fn();

    listener({ type: "GET_ARTICLE_CONTENT" }, {}, respond);

    expect(respond).toHaveBeenCalledWith({ ok: true, url: window.location.href, content: html });
    expect(document.documentElement.outerHTML).toBe(html);
  });
});
