import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { ApiError, apiRequest } from "@/api/apiClient";
import { Button } from "@/components/ui/button";

interface ReadingCheckpoint {
  id: string;
  progress: number;
  progressRevision: number;
  scrollOffset: number | null;
}

interface SavedReadingSession extends ReadingCheckpoint {
  resource: { id: string; title: string; sourceDomain: string | null; content: string };
}

type SavedResource = Omit<SavedReadingSession["resource"], "content"> & {
  sourceType: "url" | "pdf";
  content: string | null;
};

const POSITION_SAVE_INTERVAL_MS = 750;

function SavedArticle({ session }: { session: SavedReadingSession }) {
  const [savedProgress, setSavedProgress] = useState(session.progress);
  const [saveError, setSaveError] = useState<"retry" | "conflict" | null>(null);

  useEffect(() => {
    window.scrollTo(0, session.scrollOffset ?? 0);
    const getScrollOffset = () => Math.max(0, Math.round(window.scrollY));
    let lastScrollOffset = getScrollOffset();
    let checkpoint: ReadingCheckpoint = session;
    let pending: Pick<ReadingCheckpoint, "progress" | "scrollOffset"> | null = null;
    let timer: number | undefined;
    let saving = false;
    let flushRequested = false;
    let conflict = false;
    let mounted = true;

    async function savePosition() {
      window.clearTimeout(timer);
      timer = undefined;
      if (!pending || conflict) return;
      if (saving) {
        flushRequested = true;
        return;
      }

      const position = pending;
      pending = null;
      if (position.progress === checkpoint.progress && position.scrollOffset === checkpoint.scrollOffset) return;

      saving = true;
      try {
        checkpoint = await apiRequest<ReadingCheckpoint>(`reader/sessions/${session.id}/progress`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...position, pageNumber: null, revision: checkpoint.progressRevision }),
          keepalive: true,
        });
        if (mounted) {
          setSavedProgress(checkpoint.progress);
          setSaveError(null);
        }
      } catch (error) {
        conflict = error instanceof ApiError && error.status === 409;
        pending ??= position;
        if (mounted) setSaveError(conflict ? "conflict" : "retry");
      } finally {
        saving = false;
        if (flushRequested) {
          flushRequested = false;
          void savePosition();
        }
      }
    }

    function trackPosition() {
      const scrollOffset = getScrollOffset();
      if (conflict || scrollOffset === lastScrollOffset) return;
      lastScrollOffset = scrollOffset;
      const root = document.documentElement;
      const distance = root.scrollHeight - root.clientHeight;
      const progress = distance > 0 ? Math.min(100, Math.round(scrollOffset / distance * 100)) : 100;
      pending = { progress, scrollOffset };
      timer ??= window.setTimeout(() => void savePosition(), POSITION_SAVE_INTERVAL_MS);
    }

    function flushPosition() {
      trackPosition();
      void savePosition();
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") flushPosition();
    }

    window.addEventListener("scroll", trackPosition, { passive: true });
    window.addEventListener("pagehide", flushPosition);
    window.addEventListener("online", savePosition);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      mounted = false;
      window.removeEventListener("scroll", trackPosition);
      window.removeEventListener("pagehide", flushPosition);
      window.removeEventListener("online", savePosition);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void savePosition();
    };
  }, [session]);

  return (
    <>
      <div className="sticky top-[var(--workspace-header,0px)] z-10 flex flex-wrap items-center justify-between gap-2 border-b border-library-border bg-library-background py-3">
        <LibraryLink />
        <span className="text-xs tabular-nums text-library-muted-foreground">{savedProgress}% saved</span>
        {saveError === "retry" && <p role="alert" className="w-full text-sm">Couldn’t save your position yet. Keep this article open and scroll to try again.</p>}
        {saveError === "conflict" && <p role="alert" className="w-full text-sm">Your saved position changed. Reopen this article from the Library.</p>}
      </div>
      <article className="pb-16 pt-10 md:pt-14" aria-labelledby="reader-title">
        <h1 id="reader-title" className="wrap-anywhere font-serif text-3xl leading-tight text-balance md:text-4xl">{session.resource.title}</h1>
        <p className="mt-3 wrap-anywhere text-sm text-library-muted-foreground">{session.resource.sourceDomain}</p>
        <div className="mt-8 space-y-5 wrap-anywhere font-serif text-lg leading-8">
          {session.resource.content.trim().split(/\n\s*\n/).map((paragraph, index) => (
            <p key={index} className="whitespace-pre-line">{paragraph}</p>
          ))}
        </div>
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

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const resourcePath = `reader/resources/${encodeURIComponent(articleId)}`;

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
          setResult({ error: "This saved item doesn’t have a text copy to read here." });
          return;
        }
        const checkpoint = await apiRequest<ReadingCheckpoint>(`${resourcePath}/resume`, { method: "POST", signal });
        if (!signal.aborted) setResult({ ...checkpoint, resource: { ...resource, content } });
      } catch (error) {
        if (!signal.aborted) {
          setResult({ error: error instanceof ApiError && (error.status === 404 || error.status === 409)
            ? error.message : "Couldn’t open this article. Try again." });
        }
      }
    }

    void openArticle();
    return () => controller.abort();
  }, [articleId, attempt]);

  return (
    <section className="min-w-0 flex-1 bg-library-background px-4 text-library-foreground md:px-8">
      <div className="mx-auto w-full max-w-[68ch]">
        {result && "resource" in result ? <SavedArticle session={result} /> : (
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
