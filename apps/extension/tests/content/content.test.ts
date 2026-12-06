import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("article HTML capture", () => {
  it("returns the article HTML and URL without capturing the rest of the page", async () => {
    const addListener = vi.fn();
    vi.stubGlobal("chrome", { runtime: { onMessage: { addListener } } });
    document.body.innerHTML = '<nav>Navigation</nav><article><h1>Story</h1><p>A <strong>formatted</strong> paragraph.</p><img src="/image.jpg"></article>';
    const articleHtml = document.querySelector("article")?.outerHTML;
    await import("../../src/content/index");
    const listener = addListener.mock.calls[0][0];
    const respond = vi.fn();

    listener({ type: "GET_ARTICLE_CONTENT" }, {}, respond);

    expect(respond).toHaveBeenCalledWith({ ok: true, url: window.location.href, content: articleHtml });
    expect(document.body.innerHTML).toContain("<nav>Navigation</nav>");
  });
});
