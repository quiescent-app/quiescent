import type { ReaderAnnotation } from "@/types/reader";

export interface SelectedText {
  quote: string;
  startOffset: number;
  endOffset: number;
}

export interface SelectionBounds {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
}

export interface ReaderSection {
  id: string;
  title: string;
  startOffset: number;
}

export function getSelectionBounds(selection: Selection | null): SelectionBounds | null {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const { top, left, right, bottom, width } = selection.getRangeAt(0).getBoundingClientRect();
  return { top, left, right, bottom, width };
}

export function getSelectedText(root: HTMLElement, selection: Selection | null): SelectedText | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  for (const mark of root.querySelectorAll("mark[data-annotation-id]")) {
    if (range.intersectsNode(mark)) return null;
  }
  // Range text matches the offsets below; Selection.toString() collapses whitespace and adds line breaks.
  const quote = range.toString();
  if (!quote.trim()) return null;

  const start = document.createRange();
  start.selectNodeContents(root);
  start.setEnd(range.startContainer, range.startOffset);
  const end = document.createRange();
  end.selectNodeContents(root);
  end.setEnd(range.endContainer, range.endOffset);
  const startOffset = start.toString().length;
  const endOffset = end.toString().length;
  return endOffset > startOffset ? { quote, startOffset, endOffset } : null;
}

export function getReaderSections(root: HTMLElement): ReaderSection[] {
  return Array.from(root.querySelectorAll("h2")).map((heading, index) => {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.setEndBefore(heading);
    const id = `reader-section-${index}`;
    heading.id = id;
    return { id, title: heading.textContent?.trim() || "Untitled section", startOffset: range.toString().length };
  });
}

function rangeForOffsets(root: HTMLElement, startOffset: number, endOffset: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  let position = 0;
  let startNode: Node | null = null;
  let startInNode = 0;
  let endNode: Node | null = null;
  let endInNode = 0;

  while ((node = walker.nextNode())) {
    const length = node.textContent?.length ?? 0;
    if (!startNode && startOffset >= position && startOffset <= position + length) {
      startNode = node;
      startInNode = startOffset - position;
    }
    if (endOffset >= position && endOffset <= position + length) {
      endNode = node;
      endInNode = endOffset - position;
      break;
    }
    position += length;
  }

  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startInNode);
  range.setEnd(endNode, endInNode);
  return range;
}

/** Text nodes inside a range, trimmed to the selected part so each can be wrapped without crossing blocks. */
function textSegments(range: Range): Text[] {
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node: Node | null = walker.currentNode.nodeType === Node.TEXT_NODE ? walker.currentNode : walker.nextNode();
  for (; node; node = walker.nextNode()) {
    if (range.intersectsNode(node)) nodes.push(node as Text);
  }
  const segments: Text[] = [];
  for (const text of nodes) {
    const start = text === range.startContainer ? range.startOffset : 0;
    const end = text === range.endContainer ? range.endOffset : text.length;
    if (end <= start || !text.data.slice(start, end).trim()) continue;
    const segment = start > 0 ? text.splitText(start) : text;
    if (end - start < segment.length) segment.splitText(end - start);
    segments.push(segment);
  }
  return segments;
}

export function applyReaderHighlights(root: HTMLElement, annotations: ReaderAnnotation[]) {
  for (const highlight of annotations) {
    const range = rangeForOffsets(root, highlight.startOffset, highlight.endOffset);
    if (!range || range.toString() !== highlight.quote) continue;
    textSegments(range).forEach((segment, index) => {
      const mark = document.createElement("mark");
      mark.dataset.annotationId = highlight.id;
      mark.dataset.annotationKind = highlight.kind;
      mark.dataset.annotationNote = highlight.note ? "true" : "false";
      if (index === 0) {
        mark.tabIndex = 0;
        mark.setAttribute("role", "button");
        mark.setAttribute("aria-label", `Annotation actions: ${highlight.quote}`);
      }
      segment.replaceWith(mark);
      mark.append(segment);
    });
  }
}
