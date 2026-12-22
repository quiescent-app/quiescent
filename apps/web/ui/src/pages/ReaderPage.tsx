import { ArrowLeft, CircleCheck, Highlighter, Maximize2, Minimize2, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Link, useBlocker, useOutletContext, useParams } from "react-router-dom";

import { useAuth } from "@/auth/useAuth";
import { ProgressTurtle } from "@/components/custom/ProgressTurtle";
import { ReaderHtml } from "@/components/reader/ReaderHtml";
import { ReaderHighlightPopover } from "@/components/reader/ReaderHighlightPopover";
import { ReaderNotesPanel } from "@/components/reader/ReaderNotesPanel";
import { ReaderSelectionToolbar } from "@/components/reader/ReaderSelectionToolbar";
import { useSidebar } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { useReaderAnnotations } from "@/hooks/useReaderAnnotations";
import { useReaderSession } from "@/hooks/useReaderSession";
import { useReadingProgress } from "@/hooks/useReadingProgress";
import type { RegisterLogoutGuard } from "@/layout";
import type { FinishReadingVisit, SavedReadingSession } from "@/types/reader";
import { setLibraryItemStatus } from "@/service/library.service";
import { readAnnotationColors, storeAnnotationColors, type AnnotationAction } from "@/utils/annotationColorStorage";
import { getSelectionBounds, type ReaderSection, type SelectedText, type SelectionBounds } from "@/utils/readerAnnotations";

function SavedArticle({ userId, articleId, session, finishVisitRef }: {
  userId: string;
  articleId: string;
  session: SavedReadingSession;
  finishVisitRef: RefObject<FinishReadingVisit | null>;
}) {
  const { saveError } = useReadingProgress(userId, articleId, session, finishVisitRef);
  const { annotations, loading, error, create, remove, updateNote } = useReaderAnnotations(articleId);
  const [selection, setSelection] = useState<SelectedText | null>(null);
  const [selectionBounds, setSelectionBounds] = useState<SelectionBounds | null>(null);
  const [sections, setSections] = useState<ReaderSection[]>([]);
  const [activeSectionIndex, setActiveSectionIndex] = useState(0);
  const [tickPositions, setTickPositions] = useState<number[]>([]);
  const [liveProgress, setLiveProgress] = useState(session.progress);
  const [panelOpen, setPanelOpen] = useState(false);
  const notesButton = useRef<HTMLButtonElement>(null);
  const wasPanelOpen = useRef(false);
  const [focusMode, setFocusMode] = useState(false);
  const [addingNote, setAddingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteTargetId, setNoteTargetId] = useState<string | null>(null);
  const [savingAnnotation, setSavingAnnotation] = useState(false);
  const [annotationPopover, setAnnotationPopover] = useState<{ id: string; bounds: SelectionBounds } | null>(null);
  const [finished, setFinished] = useState(session.resource.status === "finished");
  const [statusError, setStatusError] = useState<string | null>(null);
  const [annotationColors, setAnnotationColors] = useState(() => readAnnotationColors(userId));

  useLayoutEffect(() => {
    if (wasPanelOpen.current && !panelOpen) notesButton.current?.focus({ preventScroll: true });
    wasPanelOpen.current = panelOpen;
  }, [panelOpen]);

  function changeAnnotationColor(action: AnnotationAction, color: string) {
    const next = { ...annotationColors, [action]: color };
    setAnnotationColors(next);
    storeAnnotationColors(userId, next);
  }

  function clearSelection() {
    setSelection(null);
    setSelectionBounds(null);
    window.getSelection()?.removeAllRanges();
  }

  function captureSelection(nextSelection: SelectedText | null, bounds: SelectionBounds | null) {
    setSelection(nextSelection);
    setSelectionBounds(nextSelection ? bounds : null);
  }

  const onSectionsChange = useCallback((nextSections: ReaderSection[]) => setSections(nextSections), []);

  const onOpenAnnotation = useCallback((id: string, bounds: SelectionBounds) => {
    setAnnotationPopover({ id, bounds });
  }, []);

  const groups = useMemo(() => {
    const grouped = new Map<string, typeof annotations>();
    for (const annotation of annotations) {
      let section = "Introduction";
      for (const heading of sections) {
        if (heading.startOffset > annotation.startOffset) break;
        section = heading.title;
      }
      const items = grouped.get(section) ?? [];
      items.push(annotation);
      grouped.set(section, items);
    }
    return [...grouped].map(([section, items]) => ({ section, annotations: items }));
  }, [annotations, sections]);

  const refreshReadingUI = useCallback(() => {
    const documentHeight = Math.max(1, document.documentElement.scrollHeight);
    const scrollableHeight = documentHeight - window.innerHeight;
    setLiveProgress(scrollableHeight > 0
      ? Math.min(100, Math.round(window.scrollY / scrollableHeight * 100))
      : 100);
    const positions = sections.map((section) => {
      const heading = document.getElementById(section.id);
      return heading
        ? Math.max(0, Math.min(100, (heading.getBoundingClientRect().top + window.scrollY) / documentHeight * 100))
        : 0;
    });
    setTickPositions(positions);
    let activeIndex = -1;
    sections.forEach((section, index) => {
      const heading = document.getElementById(section.id);
      if (heading && heading.getBoundingClientRect().top <= 150) activeIndex = index;
    });
    setActiveSectionIndex(activeIndex + 1);
  }, [sections]);

  useEffect(() => {
    if (!annotationPopover) return;
    function dismissOutside(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[role="dialog"][aria-label="Highlight actions"]') ||
          target.closest("mark[data-annotation-id]")) return;
      setAnnotationPopover(null);
    }
    document.addEventListener("mousedown", dismissOutside);
    return () => document.removeEventListener("mousedown", dismissOutside);
  }, [annotationPopover]);

  useEffect(() => {
    const marks = document.querySelectorAll<HTMLElement>("mark[data-annotation-id]");
    marks.forEach((mark) => mark.classList.remove("reader-annotation-active"));
    if (!annotationPopover) return;
    const activeMarks = Array.from(marks).filter((mark) => mark.dataset.annotationId === annotationPopover.id);
    activeMarks.forEach((mark) => mark.classList.add("reader-annotation-active"));
    return () => activeMarks.forEach((mark) => mark.classList.remove("reader-annotation-active"));
  }, [annotationPopover]);

  useEffect(() => {
    if (!selection || addingNote) return;
    function updateToolbarPosition() {
      const nativeSelection = window.getSelection();
      const bounds = getSelectionBounds(nativeSelection);
      if (!bounds) {
        setSelection(null);
        setSelectionBounds(null);
        return;
      }
      setSelectionBounds(bounds);
    }
    window.addEventListener("scroll", updateToolbarPosition, true);
    window.addEventListener("resize", updateToolbarPosition);
    return () => {
      window.removeEventListener("scroll", updateToolbarPosition, true);
      window.removeEventListener("resize", updateToolbarPosition);
    };
  }, [addingNote, selection]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(refreshReadingUI);
    window.addEventListener("scroll", refreshReadingUI, { passive: true });
    window.addEventListener("resize", refreshReadingUI);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", refreshReadingUI);
      window.removeEventListener("resize", refreshReadingUI);
    };
  }, [refreshReadingUI, panelOpen, focusMode]);

  useEffect(() => {
    document.body.classList.toggle("reader-focus-mode", focusMode);
    return () => document.body.classList.remove("reader-focus-mode");
  }, [focusMode]);

  useEffect(() => {
    function onFullscreenChange() {
      if (!document.fullscreenElement) setFocusMode(false);
    }
    window.addEventListener("fullscreenchange", onFullscreenChange);
    return () => window.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const toggleFocusMode = useCallback(async () => {
    const next = !focusMode;
    setFocusMode(next);
    if (next && !document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        // The wider focus layout remains available when the browser blocks fullscreen.
      }
    } else if (!next && document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
    }
  }, [focusMode]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (addingNote || event.target instanceof HTMLInputElement ||
          event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLElement && event.target.isContentEditable ||
          event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") {
        if (annotationPopover) setAnnotationPopover(null);
        else if (panelOpen) setPanelOpen(false);
        else if (focusMode) {
          setFocusMode(false);
          if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        }
      } else if (event.key.toLowerCase() === "f") {
        void toggleFocusMode();
      } else if (event.key.toLowerCase() === "h") {
        setPanelOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [addingNote, annotationPopover, focusMode, panelOpen, toggleFocusMode]);

  async function addHighlight() {
    if (!selection) return;
    setSavingAnnotation(true);
    try {
      await create({ ...selection, kind: "highlight", note: null });
      clearSelection();
    } catch {
      return;
    } finally {
      setSavingAnnotation(false);
    }
  }

  async function beginNoteForSelection() {
    if (!selection) return;
    setPanelOpen(true);
    setSavingAnnotation(true);
    try {
      const annotation = await create({ ...selection, kind: "highlight", note: null });
      setSelection(null);
      setSelectionBounds(null);
      window.getSelection()?.removeAllRanges();
      setNoteTargetId(annotation.id);
      setNoteDraft("");
      setPanelOpen(true);
      setAddingNote(true);
    } catch {
      return;
    } finally {
      setSavingAnnotation(false);
    }
  }

  async function saveNote() {
    if ((!selection && !noteTargetId) || !noteDraft.trim()) return;
    setSavingAnnotation(true);
    try {
      if (noteTargetId) await updateNote(noteTargetId, noteDraft.trim());
      else if (selection) await create({ ...selection, kind: "note", note: noteDraft.trim() });
      clearSelection();
      setAddingNote(false);
      setNoteDraft("");
      setNoteTargetId(null);
    } catch {
      return;
    } finally {
      setSavingAnnotation(false);
    }
  }

  async function deleteAnnotation(id: string): Promise<boolean> {
    try {
      await remove(id);
      return true;
    } catch {
      return false;
    }
  }

  async function toggleFinished() {
    setStatusError(null);
    try {
      const next = !finished;
      await setLibraryItemStatus(articleId, next ? "finished" : "reading");
      setFinished(next);
    } catch {
      setStatusError("Couldn’t update the reading status. Try again.");
    }
  }

  function jumpToAnnotation(annotation: (typeof annotations)[number]) {
    const marks = Array.from(document.querySelectorAll<HTMLElement>("mark[data-annotation-id]"))
      .filter((element) => element.dataset.annotationId === annotation.id);
    if (marks.length === 0) return;
    marks[0].scrollIntoView({ behavior: "smooth", block: "center" });
    for (const mark of marks) {
      mark.classList.remove("reader-annotation-flash");
      void mark.offsetWidth;
      mark.classList.add("reader-annotation-flash");
    }
  }

  const sectionNumber = activeSectionIndex + 1;
  const sectionCount = sections.length + 1;
  const openAnnotation = annotationPopover
    ? annotations.find(({ id }) => id === annotationPopover.id) ?? null
    : null;

  return (
    <div
      className={`reader-page relative min-w-0 flex-1 ${panelOpen ? "reader-page-panel-open" : ""}`}
      style={{ "--reader-highlight-color": annotationColors.highlight, "--reader-note-color": annotationColors.note } as CSSProperties}
    >
      <div className="reader-main min-w-0 px-4 text-library-foreground md:px-8">
        <div className="reader-sticky-controls sticky top-[var(--workspace-header,0px)] z-10">
          <div className="reader-progress-row">
            <div className="reader-progress-track" role="progressbar" aria-label="Reading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={liveProgress}>
              <div className="reader-progress-fill" style={{ width: `${liveProgress}%` }} />
              <ProgressTurtle progress={liveProgress} />
            </div>
            <span className="reader-progress-percent">{liveProgress}%</span>
          </div>
          <div className="reader-toolbar">
            <Link to="/library?status=in_progress" aria-label="Exit reading" title="Exit reading" className="reader-exit">
              <X aria-hidden="true" />
            </Link>
            <p className="reader-toolbar-title truncate" title={session.resource.title}>{session.resource.title}</p>
            <Button className="reader-finish-button" type="button" size="sm" variant="ghost"
              aria-pressed={finished} onClick={() => void toggleFinished()}>
              <CircleCheck aria-hidden="true" className="size-4" />
              <span>{finished ? "Finished" : "Mark as finished"}</span>
            </Button>
            <Button className="reader-fullscreen-button" type="button" size="icon-lg" variant="ghost"
              aria-label={focusMode ? "Exit full screen" : "Full screen"} aria-pressed={focusMode}
              onClick={() => void toggleFocusMode()}>
              {focusMode ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            </Button>
          </div>
          {!panelOpen && error && <p role="alert" className="pb-2 text-sm text-destructive">{error}</p>}
          {statusError && <p role="alert" className="pb-2 text-sm text-destructive">{statusError}</p>}
          {saveError === "retry" && <p role="alert" className="w-full text-sm">Couldn’t save your position yet. Keep this article open and scroll to try again.</p>}
          {saveError === "conflict" && <p role="alert" className="w-full text-sm">Your saved position changed. Reopen this article from the Library.</p>}
          {saveError === "exit" && <p role="alert" className="w-full text-sm">Couldn’t save your place before leaving. Try again.</p>}
        </div>
        <article className={`reader-article-card ${focusMode ? "reader-article-card-focus" : ""}`} aria-labelledby="reader-title">
          <h1 id="reader-title" className="wrap-anywhere text-balance">{session.resource.title}</h1>
          <ReaderHtml
            sanitizedHtml={session.resource.content}
            annotations={annotations}
            onSelectText={captureSelection}
            onSectionsChange={onSectionsChange}
            onOpenAnnotation={onOpenAnnotation}
          />
        </article>
      </div>
      {panelOpen && (
        <ReaderNotesPanel
          annotations={annotations}
          groups={groups}
          loading={loading}
          error={error}
          addingNote={addingNote}
          noteDraft={noteDraft}
          onNoteDraftChange={setNoteDraft}
          onSaveNote={() => void saveNote()}
          onCancelNote={() => { setAddingNote(false); setNoteDraft(""); setNoteTargetId(null); }}
          onAddNote={(annotation) => {
            setSelection(null);
            setSelectionBounds(null);
            setNoteTargetId(annotation.id);
            setNoteDraft(annotation.note ?? "");
            setAddingNote(true);
          }}
          onDeleteAnnotation={(id) => void deleteAnnotation(id)}
          onJump={jumpToAnnotation}
          onClose={() => setPanelOpen(false)}
          saving={savingAnnotation}
        />
      )}
      {!panelOpen && (
        <Button
          type="button"
          size="icon-lg"
          variant="outline"
          ref={notesButton}
          className="reader-highlights-fab fixed z-20 rounded-full"
          aria-label="Open highlights and notes"
          title="Highlights and notes (H)"
          onClick={() => setPanelOpen(true)}
        >
          <Highlighter className="size-5" aria-hidden="true" />
        </Button>
      )}
      {!panelOpen && sections.map((section, index) => (
        <button
          key={section.id}
          type="button"
          aria-label={`Go to ${section.title}`}
          className={`reader-section-tick fixed right-1 z-10 h-1 w-3 rounded-full ${activeSectionIndex === index + 1 ? "bg-library-foreground" : "bg-library-muted-foreground"}`}
          style={{ top: `${56 + ((window.innerHeight - 80) * (tickPositions[index] ?? 0) / 100)}px` }}
          onClick={() => document.getElementById(section.id)?.scrollIntoView({ behavior: "smooth" })}
        />
      ))}
      <div className="reader-section-pill fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full border border-library-border bg-library-background px-3 py-1 text-xs text-library-muted-foreground">
        Section {sectionNumber} / {sectionCount}
      </div>
      {selection && selectionBounds && !addingNote && (
        <ReaderSelectionToolbar
          style={{
            left: `${Math.min(Math.max(selectionBounds.left + selectionBounds.width / 2, 160), window.innerWidth - 160)}px`,
            top: `${selectionBounds.top > 56 ? selectionBounds.top - 8 : selectionBounds.bottom + 8}px`,
            transform: `translate(-50%, ${selectionBounds.top > 56 ? "-100%" : "0"})`,
          }}
          colors={annotationColors}
          disabled={savingAnnotation}
          onHighlight={() => void addHighlight()}
          onAddNote={() => void beginNoteForSelection()}
          onColorChange={changeAnnotationColor}
        />
      )}
      {openAnnotation && annotationPopover && (
        <ReaderHighlightPopover
          key={openAnnotation.id}
          annotation={openAnnotation}
          bounds={annotationPopover.bounds}
          error={error}
          saving={savingAnnotation}
          onSaveNote={async (note) => { await updateNote(openAnnotation.id, note); setAnnotationPopover(null); }}
          onRemove={() => {
            void deleteAnnotation(openAnnotation.id).then((deleted) => {
              if (deleted) setAnnotationPopover(null);
            });
          }}
          onClose={() => setAnnotationPopover(null)}
        />
      )}
    </div>
  );
}

function LibraryLink() {
  return (
    <Link to="/library" className="inline-flex min-h-9 items-center gap-2 rounded-sm text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
      <ArrowLeft className="size-4" aria-hidden="true" /> Library
    </Link>
  );
}

function ReaderArticle({ userId, articleId }: { userId: string; articleId: string }) {
  const { user, logout } = useAuth();
  const { result, retry, finishVisitRef } = useReaderSession(userId, articleId);
  const registerLogoutGuard = useOutletContext<RegisterLogoutGuard | null>();
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    currentLocation.pathname !== nextLocation.pathname && finishVisitRef.current !== null,
  );

  useLayoutEffect(() => registerLogoutGuard?.(() => finishVisitRef.current?.(true) ?? true),
    [finishVisitRef, registerLogoutGuard]);

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    let active = true;
    void (finishVisitRef.current?.(true) ?? Promise.resolve(true)).then((saved) => {
      if (!active) return;
      if (saved) blocker.proceed();
      else blocker.reset();
    });
    return () => { active = false; };
  }, [blocker, finishVisitRef]);

  return (
    <section className="flex min-w-0 flex-1 bg-library-background text-library-foreground">
      {result && "resource" in result ? (
        <SavedArticle key={result.id} userId={userId} articleId={articleId} session={result} finishVisitRef={finishVisitRef} />
      ) : (
        <div className="px-4 pt-3 md:px-8">
          <LibraryLink />
          {result === null ? <p role="status" className="mt-8 text-sm">Opening article…</p> : (
            <div className="mt-8 space-y-4">
              <p role="alert">{result.error}</p>
              {result.notFound && (
                <p className="max-w-md text-sm wrap-anywhere">
                  You’re signed in as {user?.email}. If you saved this article with the extension,
                  check which account it shows. The article may also have been deleted.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {result.notFound && (
                  <Button size="sm" onClick={() => void logout()}>Switch account</Button>
                )}
                <Button variant="outline" size="sm" onClick={retry}>Try again</Button>
              </div>
            </div>
          )}
          </div>
      )}
    </section>
  );
}

export default function ReaderPage() {
  const { open: sidebarOpen, setOpen: setSidebarOpen } = useSidebar();
  const initialSidebarOpen = useRef(sidebarOpen);
  const setSidebarOpenRef = useRef(setSidebarOpen);

  useLayoutEffect(() => {
    setSidebarOpenRef.current = setSidebarOpen;
  }, [setSidebarOpen]);

  useLayoutEffect(() => {
    const wasOpen = initialSidebarOpen.current;
    setSidebarOpenRef.current(false);
    return () => setSidebarOpenRef.current(wasOpen);
  }, []);

  const { articleId } = useParams<"articleId">();
  const { user } = useAuth();
  return user && articleId ? <ReaderArticle key={JSON.stringify([user.id, articleId])} userId={user.id} articleId={articleId} /> : null;
}
