import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError, HttpStatus } from "../../errors/appError.js";
import { readerAnnotationModel } from "../../model/readerAnnotation.model.js";
import { readerResourceModel } from "../../model/readerResource.model.js";
import { ReaderAnnotationService } from "../../service/readerAnnotation.service.js";

const mocks = vi.hoisted(() => ({
  annotations: { list: vi.fn(), create: vi.fn(), delete: vi.fn(), updateNote: vi.fn() },
  resources: { findById: vi.fn() },
}));

vi.mock("../../model/readerAnnotation.model.js", () => ({ readerAnnotationModel: mocks.annotations }));
vi.mock("../../model/readerResource.model.js", () => ({ readerResourceModel: mocks.resources }));

describe("ReaderAnnotationService", () => {
  const userId = "00000000-0000-4000-8000-000000000001";
  const resourceId = "00000000-0000-4000-8000-000000000002";
  const annotationId = "00000000-0000-4000-8000-000000000003";
  const annotation = {
    id: annotationId, userId, resourceId, kind: "note" as const, quote: "selected phrase", note: "Remember this",
    startOffset: 4, endOffset: 19, createdAt: new Date("2026-01-01"),
  };
  let service: ReaderAnnotationService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new ReaderAnnotationService();
    mocks.resources.findById.mockResolvedValue({ id: resourceId, userId });
  });

  it("lists annotations only after confirming the authenticated owner owns the resource", async () => {
    mocks.annotations.list.mockResolvedValue([annotation]);
    await expect(service.list(userId, resourceId)).resolves.toEqual([annotation]);
    expect(readerResourceModel.findById).toHaveBeenCalledExactlyOnceWith({ userId }, resourceId);
    expect(readerAnnotationModel.list).toHaveBeenCalledExactlyOnceWith({ userId }, resourceId);
  });

  it("creates an annotation for the authenticated owner and route resource", async () => {
    mocks.annotations.create.mockResolvedValue(annotation);
    const input = {
      resourceId, kind: "note" as const, quote: annotation.quote, note: annotation.note,
      startOffset: annotation.startOffset, endOffset: annotation.endOffset,
    };
    await expect(service.create(userId, resourceId, input)).resolves.toBe(annotation);
    expect(readerAnnotationModel.create).toHaveBeenCalledExactlyOnceWith({ userId }, input);
  });

  it("deletes only an annotation belonging to the owner and selected resource", async () => {
    mocks.annotations.delete.mockResolvedValue(true);
    await expect(service.delete(userId, resourceId, annotationId)).resolves.toBeUndefined();
    expect(readerAnnotationModel.delete).toHaveBeenCalledExactlyOnceWith({ userId }, resourceId, annotationId);
  });

  it("updates the note attached to an owned annotation", async () => {
    const updated = { ...annotation, note: "Updated note" };
    mocks.annotations.updateNote.mockResolvedValue(updated);
    await expect(service.updateNote(userId, resourceId, annotationId, "Updated note")).resolves.toBe(updated);
    expect(readerAnnotationModel.updateNote).toHaveBeenCalledExactlyOnceWith(
      { userId }, resourceId, annotationId, "Updated note",
    );
  });

  it("does not access annotations when the resource is missing or belongs to another user", async () => {
    mocks.resources.findById.mockResolvedValue(null);
    await expect(service.list(userId, resourceId)).rejects.toMatchObject({
      statusCode: HttpStatus.NOT_FOUND, message: "Reader resource not found",
    } satisfies Partial<AppError>);
    expect(readerAnnotationModel.list).not.toHaveBeenCalled();
    expect(readerAnnotationModel.create).not.toHaveBeenCalled();
    expect(readerAnnotationModel.delete).not.toHaveBeenCalled();
    expect(readerAnnotationModel.updateNote).not.toHaveBeenCalled();
  });

  it("returns not found when the requested annotation is not owned", async () => {
    mocks.annotations.delete.mockResolvedValue(false);
    await expect(service.delete(userId, resourceId, annotationId)).rejects.toMatchObject({
      statusCode: HttpStatus.NOT_FOUND, message: "Reader annotation not found",
    });
  });
});
