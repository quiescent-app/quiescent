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
  const blockFor = (node: Node) => {
    const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
    return element?.closest("p, h2, h3, h4, h5, h6, li, blockquote, pre, td, th, dt, dd");
  };
  const startBlock = blockFor(range.startContainer);
  if (!startBlock || startBlock !== blockFor(range.endContainer)) return null;
  const quote = selection.toString();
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

export function applyReaderHighlights(root: HTMLElement, annotations: ReaderAnnotation[]) {
  const highlights = [...annotations]
    .sort((a, b) => b.startOffset - a.startOffset);

  for (const highlight of highlights) {
    const range = rangeForOffsets(root, highlight.startOffset, highlight.endOffset);
    if (!range || range.toString() !== highlight.quote) continue;
    const mark = document.createElement("mark");
    mark.dataset.annotationId = highlight.id;
    mark.dataset.annotationKind = highlight.kind;
    mark.tabIndex = 0;
    mark.setAttribute("role", "button");
    mark.setAttribute("aria-label", `Annotation actions: ${highlight.quote}`);
    mark.append(range.extractContents());
    range.insertNode(mark);
  }
}
