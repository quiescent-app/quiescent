import { useEffect, useState, type RefObject } from "react";

import { ApiError } from "@/api/http";
import { writeCheckpoint } from "@/service/reader.service";
import type { FinishReadingVisit, ReadingCheckpoint, ReadingPosition } from "@/types/reader";
import { isEndedSessionError, saveFinalCheckpoint } from "@/utils/finalReadingSave";

const POSITION_SAVE_INTERVAL_MS = 15_000;

export function useReadingProgress(
  userId: string,
  articleId: string,
  session: ReadingCheckpoint,
  finishVisitRef: RefObject<FinishReadingVisit | null>,
) {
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

    function clearSaveTimer() {
      window.clearTimeout(timer);
      timer = undefined;
    }

    async function savePosition() {
      clearSaveTimer();
      if (!mounted || ended || ending || conflict) return;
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
      clearSaveTimer();

      // Start the keepalive request immediately, even if an autosave is in flight.
      ending = saveFinalCheckpoint(userId, articleId, checkpoint, latestPosition).then(() => {
        ended = true;
        return true;
      }).catch((error: unknown) => {
        if (isEndedSessionError(error) || (error instanceof ApiError && (error.status === 401 || error.status === 404))) {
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
      clearSaveTimer();
    };
  }, [articleId, finishVisitRef, session, userId]);

  return { savedProgress, saveError };
}
