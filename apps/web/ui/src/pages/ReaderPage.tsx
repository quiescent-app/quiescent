import { ArrowLeft } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Link, useBlocker, useOutletContext, useParams } from "react-router-dom";

import { ApiError, apiRequest } from "@/api/apiClient";
import { ReaderHtml } from "@/components/reader/ReaderHtml";
import { Button } from "@/components/ui/button";
import type { RegisterLogoutGuard } from "@/layout";

interface ReadingCheckpoint {
  id: string;
  progress: number;
  progressRevision: number;
  scrollOffset: number | null;
}

interface SavedReadingSession extends ReadingCheckpoint {
  resource: { id: string; title: string; sourceDomain: string | null; content: string; contentFormat?: "text" | "html" };
}

type SavedResource = Omit<SavedReadingSession["resource"], "content"> & {
  sourceType: "url" | "pdf";
  content: string | null;
};

const POSITION_SAVE_INTERVAL_MS = 15_000;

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
  const [savedProgress, setSavedProgress] = useState(session.progress);
  const [saveError, setSaveError] = useState<"retry" | "conflict" | "exit" | null>(null);

  useEffect(() => {
    window.scrollTo(0, session.scrollOffset ?? 0);
    const getScrollOffset = () => Math.max(0, Math.round(window.scrollY));
    let lastScrollOffset = getScrollOffset();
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
        if (mounted && !ending) {
          setSavedProgress(checkpoint.progress);
          setSaveError(null);
        }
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

    function recordPosition() {
      const scrollOffset = getScrollOffset();
      if (scrollOffset === lastScrollOffset) return false;
      lastScrollOffset = scrollOffset;
      const root = document.documentElement;
      const distance = root.scrollHeight - root.clientHeight;
      const progress = distance > 0 ? Math.min(100, Math.round(scrollOffset / distance * 100)) : 100;
      latestPosition = { progress, scrollOffset };
      return true;
    }

    function trackPosition() {
      if (ended || ending || !recordPosition() || conflict) return;
      timer ??= window.setTimeout(() => void savePosition(), POSITION_SAVE_INTERVAL_MS);
    }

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

    window.addEventListener("scroll", trackPosition, { passive: true });
    window.addEventListener("online", savePosition);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      mounted = false;
      window.removeEventListener("scroll", trackPosition);
      window.removeEventListener("online", savePosition);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearTimeout(timer);
    };
  }, [finishVisitRef, session]);

  return (
    <>
      <div className="sticky top-[var(--workspace-header,0px)] z-10 flex flex-wrap items-center justify-between gap-2 border-b border-library-border bg-library-background py-3">
        <LibraryLink />
        <span className="ml-auto text-xs tabular-nums text-library-muted-foreground">{savedProgress}% saved</span>
        {saveError === "retry" && <p role="alert" className="w-full text-sm">Couldn’t save your position yet. Keep this article open and scroll to try again.</p>}
        {saveError === "conflict" && <p role="alert" className="w-full text-sm">Your saved position changed. Reopen this article from the Library.</p>}
        {saveError === "exit" && <p role="alert" className="w-full text-sm">Couldn’t save your place before leaving. Try again.</p>}
      </div>
      <article className="pb-16 pt-10 md:pt-14" aria-labelledby="reader-title">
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
    </>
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
  const [result, setResult] = useState<SavedReadingSession | { error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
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
        const checkpoint = await apiRequest<ReadingCheckpoint>(`${resourcePath}/resume`, { method: "POST" });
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
          setResult({ error: error instanceof ApiError && (error.status === 404 || error.status === 409)
            ? error.message : "Couldn’t open this article. Try again." });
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
        setAttempt((previous) => previous + 1);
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
    <section className="min-w-0 flex-1 bg-library-background px-4 text-library-foreground md:px-8">
      <div className="mx-auto w-full max-w-[68ch]">
        {result && "resource" in result ? <SavedArticle session={result} finishVisitRef={finishVisitRef} /> : (
          <div className="pt-3">
            <LibraryLink />
            {result === null ? <p role="status" className="mt-8 text-sm">Opening article…</p> : (
              <div className="mt-8 space-y-4">
                <p role="alert">{result.error}</p>
                <Button variant="outline" size="sm" onClick={() => {
                  setResult(null);
                  setAttempt((previous) => previous + 1);
                }}>Try again</Button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default function ReaderPage() {
  const { articleId } = useParams<"articleId">();
  return articleId ? <ReaderArticle key={articleId} articleId={articleId} /> : null;
}
