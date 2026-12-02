import { ArrowLeft, CircleCheck, Maximize2, Minimize2, Turtle, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Link, useBlocker, useOutletContext, useParams } from "react-router-dom";

import { ApiError, apiRequest } from "@/api/apiClient";
import { ReaderHtml } from "@/components/reader/ReaderHtml";
import { Button } from "@/components/ui/button";
import type { RegisterLogoutGuard } from "@/layout";
import { setLibraryItemStatus } from "@/service/library.service";
import type { LibraryItem } from "@/types/library";

import "./reader-page.css";

interface ReadingCheckpoint {
  id: string;
  progress: number;
  progressRevision: number;
  scrollOffset: number | null;
}

interface SavedReadingSession extends ReadingCheckpoint {
  resource: {
    id: string;
    title: string;
    sourceDomain: string | null;
    content: string;
    contentFormat?: "text" | "html";
    status: LibraryItem["state"];
  };
}

type SavedResource = Omit<SavedReadingSession["resource"], "content"> & {
  sourceType: "url" | "pdf";
  content: string | null;
};

const POSITION_SAVE_INTERVAL_MS = 15_000;
const END_TOLERANCE_PX = 1;
const TOOLBAR_SCROLL_THRESHOLD_PX = 6;

type ReadingPosition = Pick<ReadingCheckpoint, "progress" | "scrollOffset">;
type FinishVisit = (capturePosition: boolean) => Promise<boolean>;

function writeCheckpoint(checkpoint: ReadingCheckpoint, { progress, scrollOffset }: ReadingPosition, end = false) {
  return apiRequest<ReadingCheckpoint>(`reader/sessions/${checkpoint.id}/progress`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ progress, scrollOffset, pageNumber: null, revision: checkpoint.progressRevision, ...(end && { end }) }),
    keepalive: true,
  });
}

function SavedArticle({ session, finishVisitRef }: {
  session: SavedReadingSession;
  finishVisitRef: RefObject<FinishVisit | null>;
}) {
  const [progress, setProgress] = useState(session.progress);
  const [atEnd, setAtEnd] = useState(false);
  const [toolbarVisible, setToolbarVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [finished, setFinished] = useState(session.resource.status === "finished");
  const [dismissed, setDismissed] = useState(false);
  const [markingFinished, setMarkingFinished] = useState(false);
  const [finishError, setFinishError] = useState(false);
  const articleRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const measurePositionRef = useRef<(() => void) | null>(null);
  const fullscreenOwner = useRef(false);
  const fullscreenPending = useRef(false);
  const focusControlRef = useRef<HTMLButtonElement>(null);
  const focusAnchor = useRef<{ element: Element; offset: number } | null>(null);
  const [saveError, setSaveError] = useState<"retry" | "conflict" | "exit" | null>(null);

  const captureFullscreenAnchor = useCallback(() => {
    const article = articleRef.current;
    const strip = progressRef.current;
    if (article && strip) {
      const line = strip.getBoundingClientRect().bottom;
      const blocks = article.querySelectorAll("h1, h2, h3, h4, p, li, pre, figure, table");
      const element = Array.from(blocks).find((block) => block.getBoundingClientRect().bottom > line) ?? article;
      focusAnchor.current = { element, offset: element.getBoundingClientRect().top - line };
    }
  }, []);

  useLayoutEffect(() => {
    const anchor = focusAnchor.current;
    const strip = progressRef.current;
    if (!anchor || !strip) return;
    focusAnchor.current = null;
    const delta = anchor.element.getBoundingClientRect().top - strip.getBoundingClientRect().bottom - anchor.offset;
    if (Math.abs(delta) > END_TOLERANCE_PX) window.scrollTo(0, Math.max(0, window.scrollY + delta));
    measurePositionRef.current?.();
  }, [fullscreen]);

  useEffect(() => {
    let active = false;
    const root = document.documentElement;
    function syncFullscreen() {
      const entered = fullscreenOwner.current && document.fullscreenElement === root;
      if (entered === active) return;

      if (!focusAnchor.current) captureFullscreenAnchor();
      active = entered;
      setFullscreen(entered);
      setToolbarVisible(true);
      if (!entered) {
        fullscreenOwner.current = false;
        focusControlRef.current?.focus({ preventScroll: true });
      }
    }

    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      if (fullscreenOwner.current && document.fullscreenElement === root) {
        void document.exitFullscreen().catch(() => {});
      }
      fullscreenOwner.current = false;
    };
  }, [captureFullscreenAnchor]);

  async function toggleFullscreen() {
    if (fullscreenPending.current) return;
    const root = document.documentElement;
    fullscreenPending.current = true;
    setFullscreenError(null);
    captureFullscreenAnchor();
    try {
      if (fullscreen) {
        await document.exitFullscreen();
      } else {
        fullscreenOwner.current = true;
        await root.requestFullscreen({ navigationUI: "hide" });
        // The Reader may have closed before the browser finished the transition.
        if (!fullscreenOwner.current && document.fullscreenElement === root) {
          await document.exitFullscreen();
        }
      }
    } catch {
      if (!fullscreen) fullscreenOwner.current = false;
      focusAnchor.current = null;
      setFullscreenError(fullscreen ? "Couldn’t exit fullscreen. Try again." : "Couldn’t enter fullscreen. Try again.");
    } finally {
      fullscreenPending.current = false;
    }
  }

  async function markAsFinished(trigger: HTMLButtonElement) {
    if (finished || markingFinished) return;
    setMarkingFinished(true);
    setFinishError(false);
    try {
      await setLibraryItemStatus(session.resource.id, "finished");
      if (document.activeElement === trigger) progressRef.current?.focus({ preventScroll: true });
      setFinished(true);
      setToolbarVisible(true);
    } catch {
      setFinishError(true);
    } finally {
      setMarkingFinished(false);
    }
  }

  useLayoutEffect(() => {
    window.scrollTo(0, session.scrollOffset ?? 0);
  }, [session]);

  useEffect(() => {
    const getScrollOffset = () => Math.max(0, Math.round(window.scrollY));
    let lastScrollOffset = getScrollOffset();
    let toolbarScrollOffset = lastScrollOffset;
    let lastProgress: number | undefined;
    let checkpoint: ReadingCheckpoint = session;
    let latestPosition: ReadingPosition = { progress: session.progress, scrollOffset: session.scrollOffset };
    let timer: number | undefined;
    let saving = false;
    let flushRequested = false;
    let conflict = false;
    let mounted = true;
    let ended = false;
    let ending: Promise<boolean> | null = null;

    async function savePosition() {
      window.clearTimeout(timer);
      timer = undefined;
      if (ended || ending || conflict) return;
      if (saving) {
        flushRequested = true;
        return;
      }

      const position = latestPosition;
      if (position.progress === checkpoint.progress && position.scrollOffset === checkpoint.scrollOffset) return;

      saving = true;
      try {
        const saved = await writeCheckpoint(checkpoint, position);
        if (ended) return;
        checkpoint = saved;
        if (mounted && !ending) setSaveError(null);
      } catch (error) {
        if (!ended && !ending) {
          conflict = error instanceof ApiError && error.status === 409;
          if (mounted) setSaveError(conflict ? "conflict" : "retry");
        }
      } finally {
        saving = false;
        if (flushRequested) {
          flushRequested = false;
          void savePosition();
        }
      }
    }

    function recordPosition(updateToolbar = false) {
      const scrollOffset = getScrollOffset();
      const root = document.documentElement;
      const distance = Math.max(0, root.scrollHeight - root.clientHeight);
      const end = scrollOffset >= distance - END_TOLERANCE_PX;
      const nextProgress = end ? 100 : Math.floor(scrollOffset * 100 / distance);

      setProgress(nextProgress);
      setAtEnd(end);
      if (updateToolbar && (scrollOffset === 0 || Math.abs(scrollOffset - toolbarScrollOffset) >= TOOLBAR_SCROLL_THRESHOLD_PX)) {
        setToolbarVisible(scrollOffset === 0 || scrollOffset < toolbarScrollOffset);
        toolbarScrollOffset = scrollOffset;
      }
      if (scrollOffset === lastScrollOffset && nextProgress === lastProgress) return false;
      lastScrollOffset = scrollOffset;
      lastProgress = nextProgress;
      latestPosition = { progress: nextProgress, scrollOffset };
      return true;
    }

    // Measure the restored position immediately so the bar starts in the right place.
    recordPosition();
    if (lastProgress !== 100) {
      latestPosition = { progress: session.progress, scrollOffset: session.scrollOffset };
    }

    function queuePosition(trackToolbar: boolean) {
      if (ended || ending || !recordPosition(trackToolbar) || conflict) return;
      timer ??= window.setTimeout(() => void savePosition(), POSITION_SAVE_INTERVAL_MS);
    }

    const trackPosition = () => queuePosition(true);
    const measurePosition = () => queuePosition(false);
    measurePositionRef.current = measurePosition;

    finishVisitRef.current = (capturePosition) => {
      if (ended) return Promise.resolve(true);
      if (ending) return ending;
      if (capturePosition) recordPosition();
      window.clearTimeout(timer);
      timer = undefined;

      // Start the keepalive request immediately, even if an autosave is in flight.
      ending = writeCheckpoint(checkpoint, latestPosition, true).then(() => {
        ended = true;
        return true;
      }).catch((error: unknown) => {
        if (error instanceof ApiError && (error.status === 401 || error.status === 404 ||
            (error.status === 400 && error.message === "Ended sessions cannot be changed"))) {
          ended = true;
          return true;
        }
        if (mounted) setSaveError("exit");
        return false;
      }).finally(() => { ending = null; });
      return ending;
    };

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        recordPosition();
        void savePosition();
      }
    }

    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measurePosition) : null;
    if (articleRef.current) observer?.observe(articleRef.current);
    window.addEventListener("scroll", trackPosition, { passive: true });
    window.addEventListener("resize", measurePosition);
    window.addEventListener("online", savePosition);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      mounted = false;
      measurePositionRef.current = null;
      observer?.disconnect();
      window.removeEventListener("scroll", trackPosition);
      window.removeEventListener("resize", measurePosition);
      window.removeEventListener("online", savePosition);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearTimeout(timer);
    };
  }, [finishVisitRef, session]);

  const showPrompt = atEnd && !finished && !dismissed;
  const showToolbar = toolbarVisible || Boolean(saveError || fullscreenError) || finishError;
  const fullscreenAvailable = typeof document.documentElement.requestFullscreen === "function" && document.fullscreenEnabled !== false;
  const FullscreenIcon = fullscreen ? Minimize2 : Maximize2;
  const fullscreenLabel = fullscreen ? "Exit fullscreen" : "Enter fullscreen";

  return (
    <div className="reader-view" data-fullscreen={fullscreen || undefined}>
      <div className="reader-top">
        <div
          ref={progressRef}
          className="reader-progress"
          role="progressbar"
          aria-label="Reading progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          tabIndex={-1}
        >
          <div className="reader-progress-track" aria-hidden="true">
            <span className="reader-progress-fill" style={{ width: `${progress}%` }} />
            <Turtle className="reader-progress-turtle" style={{ left: `${progress}%` }} />
          </div>
          <span className="reader-progress-number" aria-hidden="true">{progress}%</span>
        </div>
        <div className="reader-toolbar" data-visible={showToolbar || undefined} role="group" aria-label="Reader controls">
          <div className="reader-toolbar-row">
            <Link to="/library" className="reader-toolbar-control reader-close" aria-label="Close reader" title="Back to Library">
              <X aria-hidden="true" />
            </Link>
            <span className="reader-toolbar-title" aria-hidden="true">{session.resource.title}</span>
            <div className="reader-toolbar-actions">
              {finished ? (
                <span className="reader-finished" role="status"><CircleCheck aria-hidden="true" /> <span className="sr-only sm:not-sr-only">Finished</span></span>
              ) : (
                <button className="reader-toolbar-control" type="button" aria-label="Mark as finished" disabled={markingFinished} onClick={(event) => void markAsFinished(event.currentTarget)}>
                  <CircleCheck aria-hidden="true" /> <span className="hidden sm:inline">Mark as finished</span>
                </button>
              )}
              {fullscreenAvailable && (
                <button
                  ref={focusControlRef}
                  className="reader-toolbar-control"
                  type="button"
                  aria-label={fullscreenLabel}
                  title={fullscreenLabel}
                  onClick={() => void toggleFullscreen()}
                >
                  <FullscreenIcon aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          {fullscreenError && <p role="alert" className="reader-notice">{fullscreenError}</p>}
          {saveError === "retry" && <p role="alert" className="reader-notice">Couldn’t save your position yet. Keep this article open and scroll to try again.</p>}
          {saveError === "conflict" && <p role="alert" className="reader-notice">Your saved position changed. Reopen this article from the Library.</p>}
          {saveError === "exit" && <p role="alert" className="reader-notice">Couldn’t save your place before leaving. Try again.</p>}
          {finishError && !showPrompt && <p role="alert" className="reader-notice">Couldn’t mark this article as finished. Try again.</p>}
        </div>
      </div>
      <article ref={articleRef} className="reader-article" aria-labelledby="reader-title">
        <h1 id="reader-title" className="wrap-anywhere font-serif text-3xl leading-tight text-balance md:text-4xl">{session.resource.title}</h1>
        <p className="mt-3 wrap-anywhere text-sm text-library-muted-foreground">{session.resource.sourceDomain}</p>
        {session.resource.contentFormat === "html" ? <ReaderHtml content={session.resource.content} /> : (
          <div className="mt-8 space-y-5 wrap-anywhere font-serif text-lg leading-8">
            {session.resource.content.trim().split(/\n\s*\n/).map((paragraph, index) => (
              <p key={index} className="whitespace-pre-line">{paragraph}</p>
            ))}
          </div>
        )}
      </article>
      <div className="reader-finish-anchor">
        <div
          className="reader-finish-prompt"
          data-visible={showPrompt || undefined}
          role="group"
          aria-labelledby="reader-finish-title"
          aria-hidden={!showPrompt || undefined}
          inert={!showPrompt}
        >
          <p id="reader-finish-title">Finished?</p>
          <button className="reader-finish-primary" type="button" disabled={markingFinished} onClick={(event) => void markAsFinished(event.currentTarget)}>
            {markingFinished ? "Marking…" : "Mark as finished"}
          </button>
          <button className="reader-dismiss" type="button" disabled={markingFinished} onClick={(event) => {
            if (document.activeElement === event.currentTarget) progressRef.current?.focus({ preventScroll: true });
            setDismissed(true);
            setFinishError(false);
          }}>Not yet</button>
          {finishError && showPrompt && <p className="reader-notice" role="alert">Couldn’t mark this article as finished. Try again.</p>}
        </div>
      </div>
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

function ReaderArticle({ articleId }: { articleId: string }) {
  const [result, setResult] = useState<SavedReadingSession | { error: string; openSessionId?: string } | null>(null);
  const [attempt, setAttempt] = useState<{ replaceSessionId?: string }>({});
  const finishVisitRef = useRef<FinishVisit | null>(null);
  const registerLogoutGuard = useOutletContext<RegisterLogoutGuard | null>();
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    currentLocation.pathname !== nextLocation.pathname && finishVisitRef.current !== null,
  );

  useLayoutEffect(() => registerLogoutGuard?.(() => finishVisitRef.current?.(true) ?? true), [registerLogoutGuard]);

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    let active = true;
    void (finishVisitRef.current?.(true) ?? Promise.resolve(true)).then((saved) => {
      if (!active) return;
      if (saved) blocker.proceed();
      else blocker.reset();
    });
    return () => { active = false; };
  }, [blocker]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const resourcePath = `reader/resources/${encodeURIComponent(articleId)}`;
    let disposed = false;

    async function openArticle() {
      try {
        const resource = await apiRequest<SavedResource>(resourcePath, { signal });
        if (signal.aborted) return;
        const { content } = resource;
        if (resource.sourceType === "pdf") {
          setResult({ error: "PDF upload is not ready" });
          return;
        }
        if (!content?.trim()) {
          setResult({ error: "This saved item doesn’t have a saved copy to read here." });
          return;
        }
        const checkpoint = await apiRequest<ReadingCheckpoint>(`${resourcePath}/resume`, {
          method: "POST",
          ...(attempt.replaceSessionId && {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ replaceSessionId: attempt.replaceSessionId }),
          }),
        });
        if (signal.aborted) {
          await writeCheckpoint(checkpoint, checkpoint, true);
          return;
        }
        // Leave a final-save handler in place even before the article mounts.
        let closing: Promise<boolean> | undefined;
        finishVisitRef.current = () => closing ??= writeCheckpoint(checkpoint, checkpoint, true).then(() => true, () => false);
        setResult({ ...checkpoint, resource: { ...resource, content } });
      } catch (error) {
        if (!signal.aborted) {
          const openSessionId = error instanceof ApiError && error.status === 409 ? error.details?.openSessionId : undefined;
          setResult({
            error: error instanceof ApiError && (error.status === 404 || error.status === 409)
              ? error.message : "Couldn’t open this article. Try again.",
            ...(typeof openSessionId === "string" && { openSessionId }),
          });
        }
      }
    }

    function leavePage() {
      controller.abort();
      void finishVisitRef.current?.(false);
    }

    function restorePage(event: PageTransitionEvent) {
      if (!event.persisted) return;
      void (finishVisitRef.current?.(false) ?? Promise.resolve()).then(() => {
        if (disposed) return;
        setResult(null);
        setAttempt({});
      });
    }

    window.addEventListener("pagehide", leavePage);
    window.addEventListener("pageshow", restorePage);
    void openArticle();
    return () => {
      disposed = true;
      window.removeEventListener("pagehide", leavePage);
      window.removeEventListener("pageshow", restorePage);
      leavePage();
      finishVisitRef.current = null;
    };
  }, [articleId, attempt]);

  return (
    <section className="min-w-0 flex-1 bg-library-background text-library-foreground">
      {result && "resource" in result ? <SavedArticle session={result} finishVisitRef={finishVisitRef} /> : (
        <div className="mx-auto w-full max-w-[68ch] px-4 pt-3">
          <LibraryLink />
          {result === null ? <p role="status" className="mt-8 text-sm">Opening article…</p> : (
            <div className="mt-8 space-y-4">
              <p role="alert">{result.error}</p>
              <Button variant="outline" size="sm" onClick={() => {
                setResult(null);
                setAttempt({ replaceSessionId: result.openSessionId });
              }}>{result.openSessionId ? "Resume here" : "Try again"}</Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function ReaderPage() {
  const { articleId } = useParams<"articleId">();
  return articleId ? <ReaderArticle key={articleId} articleId={articleId} /> : null;
}
