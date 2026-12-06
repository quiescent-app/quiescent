import "@testing-library/jest-dom/vitest";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ReaderNotesPanel } from "../src/components/reader/ReaderNotesPanel";
import type { ReaderAnnotation } from "../src/types/reader";

const highlight: ReaderAnnotation = {
  id: "highlight-1",
  resourceId: "resource-1",
  kind: "highlight",
  quote: "selected phrase",
  note: null,
  startOffset: 10,
  endOffset: 25,
  createdAt: "2026-01-01T00:00:00Z",
};

describe("ReaderNotesPanel", () => {
  it("shows highlights in the event log and lets the reader add a note to one", () => {
    const onAddNote = vi.fn();
    render(
      <ReaderNotesPanel
        annotations={[highlight]}
        groups={[{ section: "Introduction", annotations: [highlight] }]}
        loading={false}
        error={null}
        addingNote={false}
        noteDraft=""
        onNoteDraftChange={vi.fn()}
        onSaveNote={vi.fn()}
        onCancelNote={vi.fn()}
        onAddNote={onAddNote}
        onDeleteAnnotation={vi.fn()}
        onJump={vi.fn()}
        onClose={vi.fn()}
        saving={false}
      />,
    );

    expect(screen.getByRole("heading", { name: "Highlights and notes" })).toBeInTheDocument();
    expect(screen.getByText("“selected phrase”")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect(onAddNote).toHaveBeenCalledExactlyOnceWith(highlight);
  });

  it("shows a centered note dialog while adding a note", () => {
    render(
      <ReaderNotesPanel
        annotations={[]}
        groups={[]}
        loading={false}
        error={null}
        addingNote
        noteDraft=""
        onNoteDraftChange={vi.fn()}
        onSaveNote={vi.fn()}
        onCancelNote={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteAnnotation={vi.fn()}
        onJump={vi.fn()}
        onClose={vi.fn()}
        saving={false}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Add note" })).toBeInTheDocument();
    expect(screen.getByLabelText("Note")).toHaveFocus();
  });
});
