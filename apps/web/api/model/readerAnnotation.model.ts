import { and, eq } from "drizzle-orm";
import { database } from "../db/client.js";
import { readerAnnotations, type ReaderAnnotation } from "../schema/readerAnnotation.schema.js";
import type { ReaderOwner } from "./readerResource.model.js";

export type NewReaderAnnotation = Pick<ReaderAnnotation, "resourceId" | "kind" | "quote" | "note" | "startOffset" | "endOffset">;

/** Stores a user's highlights and notes on their saved reader resources. */
export class ReaderAnnotationModel {
  async list(owner: ReaderOwner, resourceId: string): Promise<ReaderAnnotation[]> {
    return database.select().from(readerAnnotations)
      .where(and(eq(readerAnnotations.userId, owner.userId), eq(readerAnnotations.resourceId, resourceId)))
      .orderBy(readerAnnotations.startOffset, readerAnnotations.createdAt);
  }

  async create(owner: ReaderOwner, input: NewReaderAnnotation): Promise<ReaderAnnotation> {
    const [annotation] = await database.insert(readerAnnotations)
      .values({ ...input, userId: owner.userId })
      .returning();
    if (!annotation) throw new Error("Reader annotation insert returned no row");
    return annotation;
  }

  async delete(owner: ReaderOwner, resourceId: string, annotationId: string): Promise<boolean> {
    const deleted = await database.delete(readerAnnotations).where(and(
      eq(readerAnnotations.id, annotationId),
      eq(readerAnnotations.resourceId, resourceId),
      eq(readerAnnotations.userId, owner.userId),
    )).returning({ id: readerAnnotations.id });
    return deleted.length > 0;
  }

  async updateNote(owner: ReaderOwner, resourceId: string, annotationId: string, note: string): Promise<ReaderAnnotation | null> {
    const [updated] = await database.update(readerAnnotations).set({ note })
      .where(and(
        eq(readerAnnotations.id, annotationId),
        eq(readerAnnotations.resourceId, resourceId),
        eq(readerAnnotations.userId, owner.userId),
      )).returning();
    return updated ?? null;
  }
}

export const readerAnnotationModel = new ReaderAnnotationModel();
