import { AppError, HttpStatus } from "../errors/appError.js";
import { readerResourceModel } from "../model/readerResource.model.js";
import { articleModel } from "../model/article.model.js";
import type { ReaderResource } from "../schema/readerResource.schema.js";
import { requireSavedContent, readerResourceService } from "./readerResource.service.js";
import { readerSessionService } from "./readerSession.service.js";

function readingResource(resource: ReaderResource) {
  if (resource.sourceType !== "url") throw new AppError(HttpStatus.NOT_FOUND, "Saved article not found");
  const { id, title, sourceDomain } = resource;
  return { id, title, sourceDomain, content: requireSavedContent(resource.content) };
}

export const savedReaderService = {
  async open(userId: string, id: string) {
    let resource = await readerResourceModel.findById({ userId }, id);
    if (!resource) {
      // Older Library entries carry an article ID until a Reader resource exists.
      const saved = await articleModel.findById(id, userId);
      if (!saved) throw new AppError(HttpStatus.NOT_FOUND, "Saved article not found");
      ({ resource } = await readerResourceService.resolveUrl(userId, {
        url: saved.url, title: saved.title, content: requireSavedContent(saved.content),
      }));
    } else if (resource.sourceType === "url" && resource.url && !resource.content?.trim()) {
      const legacy = await articleModel.findByUrl(resource.url, userId);
      ({ resource } = await readerResourceService.resolveUrl(userId, {
        url: resource.url, title: resource.title, content: requireSavedContent(legacy?.content),
      }));
    }

    const readable = readingResource(resource);
    const session = await readerSessionService.open(userId, resource.id, true);
    return { session, resource: readable };
  },

  async get(userId: string, id: string) {
    const session = await readerSessionService.findById(userId, id);
    const resource = await readerResourceService.findById(userId, session.resourceId);
    return { session, resource: readingResource(resource) };
  },
};
