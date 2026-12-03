import DOMPurify from "dompurify";
import { useLayoutEffect, useRef } from "react";

import "./reader-html.css";

function isAbsoluteWebUrl(value: string | null): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function ReaderHtml({ content }: { content: string }) {
  const container = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;

    const fragment = DOMPurify.sanitize(content, {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS: [
        "article", "section", "div", "p", "br", "hr", "h2", "h3", "h4", "h5", "h6",
        "a", "span", "strong", "b", "em", "i", "u", "s", "sup", "sub", "mark", "small", "abbr",
        "blockquote", "q", "pre", "code", "ul", "ol", "li", "dl", "dt", "dd",
        "figure", "figcaption", "img", "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td",
      ],
      ALLOWED_ATTR: ["href", "title", "src", "alt", "width", "height", "start", "scope", "colspan", "rowspan"],
      ADD_FORBID_CONTENTS: ["form", "iframe", "math", "script", "style", "svg", "template"],
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
    });

    for (const link of fragment.querySelectorAll("a[href]")) {
      if (isAbsoluteWebUrl(link.getAttribute("href"))) link.rel = "noreferrer";
      else link.removeAttribute("href");
    }

    for (const image of fragment.querySelectorAll("img")) {
      const frame = document.createElement("span");
      frame.className = "reader-image";
      const width = image.getAttribute("width") ?? "";
      const height = image.getAttribute("height") ?? "";
      if (/^[1-9]\d{0,4}$/.test(width) && /^[1-9]\d{0,4}$/.test(height)) {
        frame.style.inlineSize = `${width}px`;
        frame.style.aspectRatio = `${width} / ${height}`;
      }

      function showFallback() {
        const fallback = document.createElement("span");
        fallback.className = "reader-image-fallback";
        fallback.textContent = image.getAttribute("alt")?.trim() || "Image unavailable";
        frame.replaceChildren(fallback);
      }

      image.replaceWith(frame);
      if (!isAbsoluteWebUrl(image.getAttribute("src"))) {
        showFallback();
        continue;
      }
      image.setAttribute("loading", "lazy");
      image.setAttribute("decoding", "async");
      image.setAttribute("referrerpolicy", "no-referrer");
      image.addEventListener("error", showFallback, { once: true });
      frame.append(image);
    }

    for (const table of fragment.querySelectorAll("table")) {
      const scroller = document.createElement("div");
      scroller.className = "reader-table-scroll";
      table.replaceWith(scroller);
      scroller.append(table);
    }

    element.replaceChildren(fragment);
    return () => element.replaceChildren();
  }, [content]);

  return <div ref={container} className="reader-html mt-8 wrap-anywhere font-serif text-lg leading-8" />;
}
