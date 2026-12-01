import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { ApiError, apiRequest } from "@/api/apiClient";
import { Button } from "@/components/ui/button";

interface ReadingCheckpoint {
  id: string;
  progress: number;
  revision: number;
  scrollOffset: number | null;
}

interface SavedReadingSession extends ReadingCheckpoint {
  resource: { id: string; title: string; sourceDomain: string | null; content: string };
}

function SavedArticle({ session }: { session: SavedReadingSession }) {
  const [checkpoint, setCheckpoint] = useState<ReadingCheckpoint>(session);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error" | "conflict">("idle");

  useEffect(() => {
    window.scrollTo(0, session.scrollOffset ?? 0);
  }, [session.scrollOffset]);

  async function savePosition() {
    const root = document.documentElement;
    const scrollOffset = Math.max(0, Math.round(window.scrollY));
    const distance = root.scrollHeight - root.clientHeight;
    const progress = distance > 0 ? Math.min(100, Math.round(scrollOffset / distance * 100)) : 100;
    setSaveStatus("saving");
    try {
      setCheckpoint(await apiRequest<ReadingCheckpoint>(`api/reader/sessions/${checkpoint.id}/progress`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ progress, scrollOffset, revision: checkpoint.revision }),
      }));
      setSaveStatus("saved");
    } catch (error) {
      setSaveStatus(error instanceof ApiError && error.status === 409 ? "conflict" : "error");
    }
  }

  return (
    <>
      <div className="sticky top-[var(--workspace-header,0px)] z-10 flex flex-wrap items-center justify-between gap-2 border-b border-library-border bg-library-background py-3">
        <LibraryLink />
        <div className="flex items-center gap-3">
          <span className="text-xs tabular-nums text-library-muted-foreground">{checkpoint.progress}% saved</span>
          <Button size="sm" variant="outline" disabled={saveStatus === "saving" || saveStatus === "conflict"} onClick={() => void savePosition()}>
            {saveStatus === "saving" ? "Saving…" : "Save position"}
          </Button>
        </div>
        {saveStatus === "saved" && <span role="status" className="sr-only">Reading position saved</span>}
        {saveStatus === "error" && <p role="alert" className="w-full text-sm">Couldn’t save your position. Try again.</p>}
        {saveStatus === "conflict" && <p role="alert" className="w-full text-sm">Your saved position changed. Reopen this article from the Library.</p>}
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
    apiRequest<SavedReadingSession>("api/reader/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resourceId: articleId }),
      signal: controller.signal,
    }).then((session) => {
      if (!controller.signal.aborted) setResult(session);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setResult({ error: error instanceof ApiError && (error.status === 404 || error.status === 409)
          ? error.message : "Couldn’t open this article. Try again." });
      }
    });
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
