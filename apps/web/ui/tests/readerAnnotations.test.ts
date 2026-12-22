import { describe, expect, it } from "vitest";

import type { ReaderAnnotation } from "../src/types/reader";
import { applyReaderHighlights, getReaderSections, getSelectedText } from "../src/utils/readerAnnotations";

describe("reader annotations", () => {
  it("captures selection text and offsets across nested article elements", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>before <em>selected</em> phrase after</p>";
    document.body.append(root);

    const paragraph = root.querySelector("p")!;
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.setStart(paragraph.firstChild!, 7);
    range.setEnd(paragraph.lastChild!, 7);
    selection.removeAllRanges();
    selection.addRange(range);

    expect(getSelectedText(root, selection)).toEqual({
      quote: "selected phrase",
      startOffset: 7,
      endOffset: 22,
    });
    selection.removeAllRanges();
    root.remove();
  });

  it("restores only highlights whose saved offsets still match the article text", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>before <em>selected</em> phrase after</p>";
    const annotation: ReaderAnnotation = {
      id: "annotation-1",
      resourceId: "resource-1",
      kind: "highlight",
      quote: "selected phrase",
      note: null,
      startOffset: 7,
      endOffset: 22,
      createdAt: "2026-01-01T00:00:00Z",
    };

    applyReaderHighlights(root, [annotation, { ...annotation, id: "stale", quote: "different" }]);

    const marks = Array.from(root.querySelectorAll<HTMLElement>("mark"));
    expect(marks.map((mark) => mark.textContent).join("")).toBe("selected phrase");
    expect(marks.every((mark) => mark.dataset.annotationId === "annotation-1")).toBe(true);
    expect(root.textContent).toBe("before selected phrase after");
  });

  it("calculates section anchors from reader heading positions", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>Opening</p><h2>Section one</h2><p>More text</p><h2>Section two</h2>";

    expect(getReaderSections(root)).toEqual([
      { id: "reader-section-0", title: "Section one", startOffset: 7 },
      { id: "reader-section-1", title: "Section two", startOffset: 27 },
    ]);
  });

  it("captures a selection across paragraphs using offsets that match the saved quote", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>First   paragraph\n  wraps</p><h2>Heading</h2><p>Second paragraph</p>";
    document.body.append(root);

    const selection = window.getSelection()!;
    const range = document.createRange();
    range.setStart(root.querySelector("p")!.firstChild!, 8);
    range.setEnd(root.querySelectorAll("p")[1].firstChild!, 6);
    selection.removeAllRanges();
    selection.addRange(range);

    const selected = getSelectedText(root, selection)!;
    expect(selected.quote).toBe("paragraph\n  wrapsHeadingSecond");
    expect(selected.endOffset - selected.startOffset).toBe(selected.quote.length);
    selection.removeAllRanges();
    root.remove();
  });

  it("marks each block of a multi-paragraph highlight without moving text between blocks", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>One two</p>\n<h2>Head</h2>\n<p>Three four</p>";
    const quote = "two\nHead\nThree";
    const annotation: ReaderAnnotation = {
      id: "multi", resourceId: "resource-1", kind: "highlight", quote, note: null,
      startOffset: 4, endOffset: 4 + quote.length, createdAt: "2026-01-01T00:00:00Z",
    };

    applyReaderHighlights(root, [annotation]);

    const marks = Array.from(root.querySelectorAll<HTMLElement>("mark[data-annotation-id='multi']"));
    expect(marks.map((mark) => mark.textContent)).toEqual(["two", "Head", "Three"]);
    expect(marks.map((mark) => mark.parentElement?.tagName)).toEqual(["P", "H2", "P"]);
    expect(marks[0].tabIndex).toBe(0);
    expect(marks[1].hasAttribute("tabindex")).toBe(false);
    expect(root.textContent).toBe("One two\nHead\nThree four");
  });
});
