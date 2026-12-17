import { afterEach, describe, expect, it, vi } from "vitest";

import { captureArticle } from "../../src/content/captureArticle";

const paragraph = "A long enough paragraph to help reader mode pick this story out of the surrounding page. ".repeat(9);

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

describe("article HTML capture", () => {
  it("extracts a formatted article using the live page's image and link URLs without changing the page", async () => {
    const addListener = vi.fn();
    vi.stubGlobal("chrome", { runtime: { onMessage: { addListener } } });
    document.head.innerHTML = '<title>Story</title><base href="https://publisher.example/edition/">';
    document.body.innerHTML = `
      <nav><a href="/nav">Site navigation</a></nav>
      <article>
        <h1>Story</h1><p><strong>Formatted</strong> ${paragraph}<a href="../next">Next article</a></p>
        <figure><picture><source srcset="large.jpg 1000w"><img src="small.jpg" alt="Bird"></picture>
          <figcaption>A bird in flight</figcaption></figure>
        <img src="data:image/png;base64,AAAA" data-src="/lazy.jpg" alt="Lazy image">
        <img srcset="srcset-only.jpg 1x, other.jpg 2x" alt="Srcset image">
      </article>`;
    Object.defineProperties(document.images[0], {
      currentSrc: { value: "https://images.publisher.example/chosen.jpg" },
      naturalWidth: { value: 640 },
      naturalHeight: { value: 360 },
    });
    const html = document.documentElement.outerHTML;
    await import("../../src/content/index");
    const listener = addListener.mock.calls[0][0];
    const respond = vi.fn();

    listener({ type: "GET_ARTICLE_CONTENT" }, {}, respond);

    expect(respond).toHaveBeenCalledWith({
      ok: true, url: window.location.href, title: "Story", content: expect.any(String),
    });
    const extracted = new DOMParser().parseFromString(respond.mock.calls[0][0].content, "text/html");
    expect(extracted.body.textContent).not.toContain("Site navigation");
    expect(extracted.querySelector("strong")?.textContent).toBe("Formatted");
    expect(extracted.querySelector("a")?.href).toBe("https://publisher.example/next");
    expect(extracted.querySelector("figcaption")?.textContent).toBe("A bird in flight");
    expect(Array.from(extracted.images, image => image.src)).toEqual([
      "https://images.publisher.example/chosen.jpg",
      "https://publisher.example/lazy.jpg",
      "https://publisher.example/edition/srcset-only.jpg",
    ]);
    expect(extracted.images[0].alt).toBe("Bird");
    expect(extracted.images[0].width).toBe(640);
    expect(extracted.images[0].height).toBe(360);
    expect(extracted.querySelector("[srcset], [data-src], source")).toBeNull();
    expect(document.documentElement.outerHTML).toBe(html);
  });

  it("reports whether the page looks like an article", async () => {
    vi.resetModules();
    const addListener = vi.fn();
    vi.stubGlobal("chrome", { runtime: { onMessage: { addListener } } });
    await import("../../src/content/index");
    const listener = addListener.mock.calls[0][0];
    const respond = vi.fn();

    document.body.innerHTML = `<article><h1>Story</h1><p>${paragraph}</p><p>${paragraph}</p></article>`;
    listener({ type: "CHECK_READERABLE" }, {}, respond);
    document.body.innerHTML = '<main><a href="/one">Markets steady</a><a href="/two">Council approves bike lanes</a></main>';
    listener({ type: "CHECK_READERABLE" }, {}, respond);

    expect(respond.mock.calls).toEqual([[{ ok: true, readerable: true }], [{ ok: true, readerable: false }]]);
  });

  it("returns no snapshot for a page without readable content", () => {
    document.body.innerHTML = '<form><input type="search"></form><div aria-hidden="true"></div>';
    expect(captureArticle(document)).toBeNull();
  });
});
