import { useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";

import type { ReaderAnnotation } from "@/types/reader";
import {
  applyReaderHighlights, getReaderSections, getSelectedText, getSelectionBounds,
  type ReaderSection, type SelectedText, type SelectionBounds,
} from "@/utils/readerAnnotations";
import "./reader-html.css";

export function ReaderHtml({ sanitizedHtml, annotations, onSelectText, onSectionsChange, onOpenAnnotation }: {
  sanitizedHtml: string;
  annotations: ReaderAnnotation[];
  onSelectText: (selection: SelectedText | null, bounds: SelectionBounds | null) => void;
  onSectionsChange: (sections: ReaderSection[]) => void;
  onOpenAnnotation: (annotationId: string, bounds: SelectionBounds) => void;
}) {
  const container = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;

    // Reader snapshots are sanitized by the API before they are stored.
    const template = document.createElement("template");
    template.innerHTML = sanitizedHtml;
    const fragment = template.content;

    for (const link of fragment.querySelectorAll("a[href]")) {
      link.setAttribute("rel", "noreferrer");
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
        const label = image.getAttribute("alt")?.trim() || "Image unavailable";
        fallback.className = "reader-image-fallback";
        fallback.dataset.fallback = label;
        fallback.setAttribute("role", "img");
        fallback.setAttribute("aria-label", label);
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
    onSectionsChange(getReaderSections(element));
    applyReaderHighlights(element, annotations);
    return () => element.replaceChildren();
  }, [annotations, onSectionsChange, sanitizedHtml]);

  function captureSelection() {
    const element = container.current;
    if (element) {
      const selection = window.getSelection();
      onSelectText(getSelectedText(element, selection), getSelectionBounds(selection));
    }
  }

  function openAnnotation(event: MouseEvent<HTMLDivElement>) {
    if (!window.getSelection()?.isCollapsed) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const mark = target.closest<HTMLElement>("mark[data-annotation-id]");
    if (!mark?.dataset.annotationId) return;
    const rect = mark.getBoundingClientRect();
    onOpenAnnotation(mark.dataset.annotationId, {
      top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width,
    });
  }

  function openAnnotationByKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.matches("mark[data-annotation-id]")) return;
    event.preventDefault();
    const rect = target.getBoundingClientRect();
    const id = target.dataset.annotationId;
    if (id) onOpenAnnotation(id, {
      top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width,
    });
  }

  return (
    <div
      ref={container}
      className="reader-html mt-8 wrap-anywhere font-serif text-lg leading-8"
      onMouseUp={captureSelection}
      onKeyUp={captureSelection}
      onClick={openAnnotation}
      onKeyDown={openAnnotationByKeyboard}
    />
  );
}
