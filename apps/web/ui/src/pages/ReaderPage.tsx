import { ArrowLeft, CircleCheck, Maximize2, Minimize2, Turtle, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Link, useBlocker, useOutletContext, useParams } from "react-router-dom";

import { useAuth } from "@/auth/useAuth";
import { Button } from "@/components/ui/button";
import { useReaderSession } from "@/hooks/useReaderSession";
import { useReadingProgress } from "@/hooks/useReadingProgress";
import type { RegisterLogoutGuard } from "@/layout";
import { setLibraryItemStatus } from "@/service/library.service";
import type { FinishReadingVisit, SavedReadingSession } from "@/types/reader";

import "./reader-page.css";

const END_TOLERANCE_PX = 1;

function SavedArticle({ userId, articleId, session, finishVisitRef }: {
  userId: string;
  articleId: string;
  session: SavedReadingSession;
  finishVisitRef: RefObject<FinishReadingVisit | null>;
}) {
  const [toolbarVisible, setToolbarVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [finished, setFinished] = useState(session.resource.status === "finished");
  const [dismissed, setDismissed] = useState(false);
  const [markingFinished, setMarkingFinished] = useState(false);
  const [finishError, setFinishError] = useState(false);
  const articleRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const fullscreenOwner = useRef(false);
  const fullscreenPending = useRef(false);
  const focusControlRef = useRef<HTMLButtonElement>(null);
  const focusAnchor = useRef<{ element: Element; offset: number } | null>(null);
  const lastFullscreenAnchor = useRef<{ element: Element; offset: number } | null>(null);
  const { progress, atEnd, saveError, measurePosition } = useReadingProgress(
    userId, articleId, session, finishVisitRef, articleRef, setToolbarVisible,
  );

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
    measurePosition();
    if (fullscreen) {
      captureFullscreenAnchor();
      lastFullscreenAnchor.current = focusAnchor.current;
      focusAnchor.current = null;
    }
  }, [captureFullscreenAnchor, fullscreen, measurePosition]);

  useEffect(() => {
    let active = false;
    const root = document.documentElement;
    function rememberFullscreenAnchor() {
      if (!fullscreenOwner.current || document.fullscreenElement !== root || focusAnchor.current) return;
      captureFullscreenAnchor();
      lastFullscreenAnchor.current = focusAnchor.current;
      focusAnchor.current = null;
    }

    function syncFullscreen() {
      const entered = fullscreenOwner.current && document.fullscreenElement === root;
      if (entered === active) return;

      if (!entered) focusAnchor.current ??= lastFullscreenAnchor.current;
      active = entered;
      setFullscreen(entered);
      setToolbarVisible(true);
      if (!entered) {
        fullscreenOwner.current = false;
        lastFullscreenAnchor.current = null;
        focusControlRef.current?.focus({ preventScroll: true });
      }
    }

    document.addEventListener("fullscreenchange", syncFullscreen);
    window.addEventListener("scroll", rememberFullscreenAnchor, { passive: true });
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      window.removeEventListener("scroll", rememberFullscreenAnchor);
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
        <div className="mt-8 space-y-5 wrap-anywhere font-serif text-lg leading-8">
          {session.resource.content.trim().split(/\n\s*\n/).map((paragraph, index) => (
            <p key={index} className="whitespace-pre-line">{paragraph}</p>
          ))}
        </div>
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

function ReaderArticle({ userId, articleId }: { userId: string; articleId: string }) {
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
    <section className="min-w-0 flex-1 bg-library-background text-library-foreground">
      {result && "resource" in result ? (
        <SavedArticle key={result.id} userId={userId} articleId={articleId} session={result} finishVisitRef={finishVisitRef} />
      ) : (
        <div className="mx-auto w-full max-w-[68ch] px-4 pt-3">
          <LibraryLink />
          {result === null ? <p role="status" className="mt-8 text-sm">Opening article…</p> : (
            <div className="mt-8 space-y-4">
              <p role="alert">{result.error}</p>
              <Button variant="outline" size="sm" onClick={retry}>Try again</Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function ReaderPage() {
  const { articleId } = useParams<"articleId">();
  const { user } = useAuth();
  return user && articleId ? <ReaderArticle key={JSON.stringify([user.id, articleId])} userId={user.id} articleId={articleId} /> : null;
}
