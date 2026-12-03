import { useLayoutEffect, useRef } from "react";

import "./reader-html.css";

export function ReaderHtml({ sanitizedHtml }: { sanitizedHtml: string }) {
  const container = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;

    // Reader snapshots are sanitized by the API before they are stored.
    const template = document.createElement("template");
    template.innerHTML = sanitizedHtml;
    const fragment = template.content;

    for (const link of fragment.querySelectorAll("a[href]")) {
      link.rel = "noreferrer";
    }

    for (const image of fragment.querySelectorAll("img")) {
      const frame = document.createElement("span");
      frame.className = "reader-image";
      const width = image.getAttribute("width");
      const height = image.getAttribute("height");
      if (width && height) {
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
  }, [sanitizedHtml]);

  return <div ref={container} className="reader-html mt-8 wrap-anywhere font-serif text-lg leading-8" />;
}
