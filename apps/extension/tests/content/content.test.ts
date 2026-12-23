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

  it("keeps the Substack byline, sections and preview boundary without repeating promotions", () => {
    const promo = '<blockquote>Offer <a class="button-wrapper" href="/offer">Subscribe</a></blockquote>';
    document.body.innerHTML = `<article><h1 class="post-title">Story</h1>
      <div class="byline-wrapper"><a></a><a>Vu Trinh</a><time datetime="2026-12-22T05:15:29.980Z">Dec 21</time><span>Paid</span></div>
      <div class="body markup">${promo}<figure><img src="/cover.png"></figure>
        <h1>Intro<button>Share</button></h1><p>First.</p><p>Second.</p>${promo}</div>
      <div class="paywall">Sign in</div></article>`;
    const snapshot = captureArticle(document)!;
    expect(snapshot.title).toBe("Story");
    const body = new DOMParser().parseFromString(snapshot.content, "text/html").body;
    const stamp = "2026-12-22T05:15:29.980Z";
    const label = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(stamp));
    expect(body.firstElementChild?.textContent).toBe(`By Vu Trinh · ${label}`);
    expect(body.querySelector("time")?.dateTime).toBe(stamp);
    expect(body.querySelector("h1")?.textContent).toBe("Intro");
    expect(body.querySelectorAll("blockquote")).toHaveLength(1);
    expect(body.querySelector("figure + h1 + p + p")?.textContent).toBe("Second.");
    expect(body.lastElementChild?.textContent).toContain("End of preview");
    expect(document.querySelectorAll("blockquote")).toHaveLength(2);
  });

  it("preserves Readability authors as plain text on other publications", () => {
    document.head.innerHTML = '<meta name="author" content="By Jo &amp; Lee">';
    document.body.innerHTML = `<article><p>${paragraph}</p></article>`;
    expect(captureArticle(document)?.content).toMatch(/^<p><strong>By Jo &amp; Lee<\/strong><\/p>/);
  });

  it("keeps date-only publication metadata on the original calendar day and ignores invalid dates", () => {
    document.body.innerHTML = `<article><p>${paragraph}</p></article>`;
    document.head.innerHTML = '<meta property="article:published_time" content="2026-12-21">';
    const label = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(2026, 11, 21));
    expect(captureArticle(document)?.content).toContain(`<time datetime="2026-12-21">${label}</time>`);
    document.head.innerHTML = '<meta property="article:published_time" content="invalid">';
    expect(captureArticle(document)?.content).not.toContain("<time");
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
