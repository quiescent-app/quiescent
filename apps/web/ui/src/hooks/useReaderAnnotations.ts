import { useCallback, useEffect, useState } from "react";

import {
  createReaderAnnotation, deleteReaderAnnotation, getReaderAnnotations, updateReaderAnnotationNote,
} from "@/service/reader.service";
import type { ReaderAnnotation, ReaderAnnotationInput } from "@/types/reader";

export function useReaderAnnotations(resourceId: string) {
  const [annotations, setAnnotations] = useState<ReaderAnnotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getReaderAnnotations(resourceId, controller.signal).then((items) => {
      if (controller.signal.aborted) return;
      setAnnotations((current) => {
        const byId = new Map(items.map((item) => [item.id, item]));
        for (const item of current) byId.set(item.id, item);
        return [...byId.values()].sort((a, b) => a.startOffset - b.startOffset);
      });
      setLoading(false);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setLoading(false);
      setError("Couldn’t load your highlights and notes. Try refreshing.");
    });
    return () => controller.abort();
  }, [resourceId]);

  const create = useCallback(async (input: ReaderAnnotationInput) => {
    setError(null);
    try {
      const annotation = await createReaderAnnotation(resourceId, input);
      setAnnotations((current) => [...current, annotation].sort((a, b) => a.startOffset - b.startOffset));
      return annotation;
    } catch (error) {
      setError("Couldn’t save your annotation. Try again.");
      throw error;
    }
  }, [resourceId]);

  const remove = useCallback(async (annotationId: string) => {
    setError(null);
    try {
      await deleteReaderAnnotation(resourceId, annotationId);
      setAnnotations((current) => current.filter(({ id }) => id !== annotationId));
    } catch (error) {
      setError("Couldn’t delete your note. Try again.");
      throw error;
    }
  }, [resourceId]);

  const updateNote = useCallback(async (annotationId: string, note: string) => {
    setError(null);
    try {
      const updated = await updateReaderAnnotationNote(resourceId, annotationId, note);
      setAnnotations((current) => current.map((annotation) => annotation.id === annotationId ? updated : annotation));
      return updated;
    } catch (error) {
      setError("Couldn’t save your note. Try again.");
      throw error;
    }
  }, [resourceId]);

  return { annotations, loading, error, create, remove, updateNote };
}
