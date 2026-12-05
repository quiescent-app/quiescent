import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { ApiError } from "@/api/http";
import { writeCheckpoint } from "@/service/reader.service";
import type { FinishReadingVisit, ReadingCheckpoint, ReadingPosition } from "@/types/reader";
import { isEndedSessionError, saveFinalCheckpoint } from "@/utils/finalReadingSave";

const POSITION_SAVE_INTERVAL_MS = 15_000;
const END_TOLERANCE_PX = 1;
const TOOLBAR_SCROLL_THRESHOLD_PX = 6;

export function useReadingProgress(
  userId: string,
  articleId: string,
  session: ReadingCheckpoint,
  finishVisitRef: RefObject<FinishReadingVisit | null>,
  articleRef: RefObject<HTMLElement | null>,
  setToolbarVisible: (visible: boolean) => void,
) {
  const [progress, setProgress] = useState(session.progress);
  const [atEnd, setAtEnd] = useState(false);
  const [saveError, setSaveError] = useState<"retry" | "conflict" | "exit" | null>(null);

  const measurePositionRef = useRef<(() => void) | null>(null);
  const measurePosition = useCallback(() => measurePositionRef.current?.(), []);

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

    function queuePosition(updateToolbar: boolean) {
      if (ended || ending || !recordPosition(updateToolbar) || conflict) return;
      timer ??= window.setTimeout(() => void savePosition(), POSITION_SAVE_INTERVAL_MS);
    }

    const trackPosition = () => queuePosition(true);
    const measurePosition = () => queuePosition(false);
    measurePositionRef.current = measurePosition;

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
      clearSaveTimer();
    };
  }, [articleId, articleRef, finishVisitRef, session, setToolbarVisible, userId]);

  return { progress, atEnd, saveError, measurePosition };
}
