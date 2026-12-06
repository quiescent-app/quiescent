import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReaderAnnotation } from "@/types/reader";
import type { SelectionBounds } from "@/utils/readerAnnotations";

export function ReaderHighlightPopover({ annotation, bounds, error, saving, onSaveNote, onRemove, onClose }: {
  annotation: ReaderAnnotation;
  bounds: SelectionBounds;
  error: string | null;
  saving: boolean;
  onSaveNote: (note: string) => Promise<void>;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(annotation.note ?? "");
  const width = Math.min(336, window.innerWidth - 16);
  const left = Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8));
  const above = bounds.bottom + 250 > window.innerHeight;
  const top = above ? Math.max(8, bounds.top - 258) : bounds.bottom + 10;

  async function save() {
    try {
      await onSaveNote(note.trim());
      setEditing(false);
    } catch {
      return;
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Highlight actions"
      className="reader-highlight-popover fixed z-50 w-[min(21rem,calc(100vw-1rem))] rounded-xl border border-library-border border-t-2 border-t-library-foreground bg-card p-3 text-card-foreground shadow-2xl"
      style={{ left, top }}
    >
      <blockquote className="mb-3 px-1 text-sm text-library-muted-foreground">“{annotation.quote}”</blockquote>
      {editing ? (
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <label htmlFor="highlight-note" className="sr-only">Note</label>
          <textarea
            id="highlight-note"
            className="min-h-24 w-full rounded-md border border-library-border bg-card p-2 text-sm"
            placeholder="Write a note…"
            value={note}
            autoFocus
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onClose();
              }
            }}
          />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="submit" size="sm" disabled={saving || !note.trim()}>{saving ? "Saving…" : "Save note"}</Button>
          </div>
        </form>
      ) : (
        <>
          {annotation.note && <p className="mb-3 whitespace-pre-wrap text-sm">{annotation.note}</p>}
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={onRemove}>Unhighlight</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => { setNote(annotation.note ?? ""); setEditing(true); }}>
              {annotation.note ? "Edit note" : "Add note"}
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" className="ml-auto" aria-label="Close highlight actions" onClick={onClose}>
              <X aria-hidden="true" />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
