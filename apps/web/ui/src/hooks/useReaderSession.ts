import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "@/api/http";
import { getSavedResource, resumeReadingSession } from "@/service/reader.service";
import type { FinishReadingVisit, SavedReadingSession } from "@/types/reader";
import { recoverPendingFinalSave, saveFinalCheckpoint } from "@/utils/finalReadingSave";

export function useReaderSession(userId: string, articleId: string) {
  const [result, setResult] = useState<SavedReadingSession | { error: string; notFound?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const finishVisitRef = useRef<FinishReadingVisit | null>(null);

  const retry = useCallback(() => {
    setResult(null);
    setAttempt((previous) => previous + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let disposed = false;
    let leaving: Promise<unknown> | undefined;
    let restoring = false;

    async function openArticle() {
      try {
        const resource = await getSavedResource(articleId, signal);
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

        try {
          await recoverPendingFinalSave(userId, articleId, signal);
        } catch {
          if (signal.aborted) return;
          setResult({ error: "Couldn’t restore your reading position. Try again." });
          return;
        }
        if (signal.aborted) return;

        const checkpoint = await resumeReadingSession(articleId);
        const finishBeforeArticleMounts = () =>
          saveFinalCheckpoint(userId, articleId, checkpoint, checkpoint).then(() => true, () => false);
        if (signal.aborted) {
          await finishBeforeArticleMounts();
          return;
        }
        // A visit can end before the article mounts and registers its latest scroll position.
        finishVisitRef.current = finishBeforeArticleMounts;
        setResult({ ...checkpoint, resource: { ...resource, content } });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) {
          setResult({ error: "This article isn’t in your current library.", notFound: true });
          return;
        }
        const message = error instanceof ApiError && error.status === 409
          ? error.message : "Couldn’t open this article. Try again.";
        setResult({ error: message });
      }
    }

    const opening = openArticle();

    function leavePage(capturePosition: boolean) {
      if (leaving) return leaving;
      controller.abort();
      leaving = Promise.all([opening, finishVisitRef.current?.(capturePosition)]);
      return leaving;
    }

    function onPageHide() {
      void leavePage(true);
    }

    function onPageShow(event: PageTransitionEvent) {
      if (!event.persisted || restoring) return;
      restoring = true;
      void leavePage(false).then(() => {
        if (!disposed) retry();
      });
    }

    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      disposed = true;
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      void leavePage(false);
      finishVisitRef.current = null;
    };
  }, [articleId, attempt, retry, userId]);

  return { result, retry, finishVisitRef };
}
