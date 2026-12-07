import { AppError, HttpStatus } from "../errors/appError.js";
import { readerAnnotationModel, type NewReaderAnnotation } from "../model/readerAnnotation.model.js";
import { readerResourceModel } from "../model/readerResource.model.js";

export class ReaderAnnotationService {
  async list(userId: string, resourceId: string) {
    await this.requireResource(userId, resourceId);
    return readerAnnotationModel.list({ userId }, resourceId);
  }

  async create(userId: string, resourceId: string, input: NewReaderAnnotation) {
    await this.requireResource(userId, resourceId);
    return readerAnnotationModel.create({ userId }, input);
  }

  async delete(userId: string, resourceId: string, annotationId: string) {
    await this.requireResource(userId, resourceId);
    const deleted = await readerAnnotationModel.delete({ userId }, resourceId, annotationId);
    if (!deleted) throw new AppError(HttpStatus.NOT_FOUND, "Reader annotation not found");
  }

  async updateNote(userId: string, resourceId: string, annotationId: string, note: string) {
    await this.requireResource(userId, resourceId);
    const updated = await readerAnnotationModel.updateNote({ userId }, resourceId, annotationId, note);
    if (!updated) throw new AppError(HttpStatus.NOT_FOUND, "Reader annotation not found");
    return updated;
  }

  private async requireResource(userId: string, resourceId: string) {
    const resource = await readerResourceModel.findById({ userId }, resourceId);
    if (!resource) throw new AppError(HttpStatus.NOT_FOUND, "Reader resource not found");
  }
}

export const readerAnnotationService = new ReaderAnnotationService();
