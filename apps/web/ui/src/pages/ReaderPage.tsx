import { ArrowLeft } from "lucide-react";
import { useEffect, useLayoutEffect, type RefObject } from "react";
import { Link, useBlocker, useOutletContext, useParams } from "react-router-dom";

import { useAuth } from "@/auth/useAuth";
import { ReaderHtml } from "@/components/reader/ReaderHtml";
import { Button } from "@/components/ui/button";
import { useReaderSession } from "@/hooks/useReaderSession";
import { useReadingProgress } from "@/hooks/useReadingProgress";
import type { RegisterLogoutGuard } from "@/layout";
import type { FinishReadingVisit, SavedReadingSession } from "@/types/reader";

function SavedArticle({ userId, articleId, session, finishVisitRef }: {
  userId: string;
  articleId: string;
  session: SavedReadingSession;
  finishVisitRef: RefObject<FinishReadingVisit | null>;
}) {
  const { savedProgress, saveError } = useReadingProgress(userId, articleId, session, finishVisitRef);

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
    <section className="min-w-0 flex-1 bg-library-background px-4 text-library-foreground md:px-8">
      <div className="mx-auto w-full max-w-[68ch]">
        {result && "resource" in result ? (
          <SavedArticle key={result.id} userId={userId} articleId={articleId} session={result} finishVisitRef={finishVisitRef} />
        ) : (
          <div className="pt-3">
            <LibraryLink />
            {result === null ? <p role="status" className="mt-8 text-sm">Opening article…</p> : (
              <div className="mt-8 space-y-4">
                <p role="alert">{result.error}</p>
                <Button variant="outline" size="sm" onClick={retry}>Try again</Button>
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
  const { user } = useAuth();
  return user && articleId ? <ReaderArticle key={JSON.stringify([user.id, articleId])} userId={user.id} articleId={articleId} /> : null;
}
