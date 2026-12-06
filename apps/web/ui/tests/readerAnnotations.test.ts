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

    expect(root.querySelector("mark")?.textContent).toBe("selected phrase");
    expect(root.querySelectorAll("mark")).toHaveLength(1);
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
});
