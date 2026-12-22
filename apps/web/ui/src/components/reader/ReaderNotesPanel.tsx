import { Dialog } from "@base-ui/react/dialog";
import { Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReaderAnnotation } from "@/types/reader";

export interface ReaderAnnotationGroup {
  section: string;
  annotations: ReaderAnnotation[];
}

export function ReaderNotesPanel({ annotations, groups, loading, error, addingNote, noteDraft, onNoteDraftChange, onSaveNote, onCancelNote, onAddNote, onDeleteAnnotation, onJump, onClose, saving }: {
  annotations: ReaderAnnotation[];
  groups: ReaderAnnotationGroup[];
  loading: boolean;
  error: string | null;
  addingNote: boolean;
  noteDraft: string;
  onNoteDraftChange: (value: string) => void;
  onSaveNote: () => void;
  onCancelNote: () => void;
  onAddNote: (annotation: ReaderAnnotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onJump: (annotation: ReaderAnnotation) => void;
  onClose: () => void;
  saving: boolean;
}) {
  const noteCount = annotations.filter(({ note }) => note).length;
  return (
    <aside className="reader-notes-panel border-library-border bg-library-background text-library-foreground" aria-labelledby="reader-notes-title">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 id="reader-notes-title">Highlights and notes</h2>
          <p className="text-xs text-library-muted-foreground">
            {annotations.length} highlight{annotations.length === 1 ? "" : "s"} · {noteCount} note{noteCount === 1 ? "" : "s"}
          </p>
        </div>
        <Button autoFocus={!addingNote} type="button" variant="ghost" size="icon-lg" aria-label="Close highlights and notes" disabled={addingNote} onClick={onClose}>
          <X className="size-5" aria-hidden="true" />
        </Button>
      </header>
      {error && <p role="alert" className="mx-5 mt-3 text-sm text-destructive">{error}</p>}

      <Dialog.Root open={addingNote} onOpenChange={(open) => { if (!open) onCancelNote(); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-[99] bg-black/20 supports-backdrop-filter:backdrop-blur-[1px]" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-[100] w-[min(90vw,26rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-library-border bg-card p-5 text-card-foreground shadow-2xl outline-none">
            <Dialog.Title className="mb-3 font-serif text-2xl font-semibold">Add note</Dialog.Title>
            {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); onSaveNote(); }}>
              <label htmlFor="reader-note" className="block text-sm font-medium">Note</label>
              <textarea
                id="reader-note"
                className="min-h-24 w-full rounded-md border border-library-border bg-card p-2 text-card-foreground"
                value={noteDraft}
                onChange={(event) => onNoteDraftChange(event.target.value)}
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onCancelNote}>Cancel</Button>
                <Button type="submit" size="sm" disabled={saving || !noteDraft.trim()}>
                  {saving ? "Saving…" : "Save note"}
                </Button>
              </div>
            </form>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      {loading ? <p role="status" className="mx-5 mt-4 text-sm text-library-muted-foreground">Loading highlights and notes…</p> :
        annotations.length === 0 ? (
          <p className="reader-notes-empty px-5 text-center text-sm text-library-muted-foreground">
            No highlights yet.<br />Select any text to highlight it.
          </p>
        ) : (
          <div className="mt-2 px-5 pb-6">
            {groups.map(({ section, annotations: sectionAnnotations }) => (
              <section key={section} className="border-t border-library-border py-3 first:border-t-0">
                <h3 className="mb-2 text-xs font-medium text-library-muted-foreground">{section}</h3>
                <ol className="space-y-3">
                  {sectionAnnotations.map((annotation) => (
                    <li key={annotation.id} className="border-b border-library-border pb-3 last:border-0">
                      <button type="button" className="block w-full text-left" onClick={() => onJump(annotation)}>
                        <blockquote className="line-clamp-2 border-l-2 border-library-accent pl-3 text-sm text-library-muted-foreground" title={annotation.quote}>
                          “{annotation.quote}”
                        </blockquote>
                      </button>
                      {annotation.note && <p className="mt-2 whitespace-pre-wrap text-sm">{annotation.note}</p>}
                      <div className="mt-1 flex gap-1">
                        <Button type="button" variant="ghost" size="sm" onClick={() => onAddNote(annotation)}>
                          {annotation.note ? "Edit note" : "Add note"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={annotation.kind === "highlight" ? "Delete highlight" : "Delete note"}
                          onClick={() => onDeleteAnnotation(annotation.id)}
                        >
                          <Trash2 aria-hidden="true" /> Delete
                        </Button>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        )}
    </aside>
  );
}
