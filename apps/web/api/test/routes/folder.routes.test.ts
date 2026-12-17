import type { RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../app.js";
import { AppError, HttpStatus } from "../../errors/appError.js";
import { createAccessToken } from "../../utils/token.utils.js";

const { controller } = vi.hoisted(() => ({ controller: {
  list: vi.fn<RequestHandler>(), create: vi.fn<RequestHandler>(), update: vi.fn<RequestHandler>(),
  manageReadings: vi.fn<RequestHandler>(), remove: vi.fn<RequestHandler>(), updateFolderOfResource: vi.fn<RequestHandler>(),
} }));
vi.mock("../../controller/folder.controller.js", () => ({ folderController: controller }));

const userId = "00000000-0000-4000-8000-000000000001";
const folderId = "00000000-0000-4000-8000-000000000002";
const readingId = "00000000-0000-4000-8000-000000000003";
const routes = [
  ["get", "/library/folders", "list", undefined, 200],
  ["post", "/library/folders", "create", { name: "Research" }, 201],
  ["patch", `/library/folders/${folderId}`, "update", { name: "Renamed" }, 200],
  ["put", `/library/folders/${folderId}/readings`, "manageReadings", { readingIds: [readingId] }, 200],
  ["delete", `/library/folders/${folderId}`, "remove", undefined, 200],
  ["put", `/library/readings/${readingId}/folders`, "updateFolderOfResource", { folderIds: [folderId] }, 200],
] as const;
let token: string;

beforeEach(async () => {
  vi.resetAllMocks();
  token = await createAccessToken(userId);
  for (const [name, handler] of Object.entries(controller)) {
    handler.mockImplementation((_req, res) => { res.status(name === "create" ? 201 : 200).json({ ok: true }); });
  }
});

describe("folder routes", () => {
  it.each(routes)("should dispatch authenticated %s %s to %s", async (method, path, handler, body, status) => {
    const response = await request(createApp())[method](path).auth(token, { type: "bearer" }).send(body);
    expect(response.status).toBe(status);
    expect(response.body).toEqual({ ok: true });
    expect(controller[handler]).toHaveBeenCalledOnce();
    const [req, res] = controller[handler].mock.calls[0]!;
    expect(req.body).toEqual(body);
    expect(res.locals.userId).toBe(userId);
    if (handler === "updateFolderOfResource") expect(req.params.id).toBe(readingId);
    else if (handler !== "list" && handler !== "create") expect(req.params.id).toBe(folderId);
    for (const [name, mock] of Object.entries(controller)) {
      if (name !== handler) expect(mock).not.toHaveBeenCalled();
    }
  });

  it.each(routes)("should reject missing authentication for %s %s", async (method, path, _handler, body) => {
    await request(createApp())[method](path).send(body).expect(HttpStatus.UNAUTHORIZED);
    for (const handler of Object.values(controller)) expect(handler).not.toHaveBeenCalled();
  });

  it.each(routes)("should reject invalid authentication for %s %s", async (method, path, _handler, body) => {
    await request(createApp())[method](path).set("Authorization", "Bearer invalid-token").send(body).expect(HttpStatus.UNAUTHORIZED);
    for (const handler of Object.values(controller)) expect(handler).not.toHaveBeenCalled();
  });

  it("rejects invalid URL IDs before dispatching a folder handler", async () => {
    await request(createApp()).delete("/library/folders/invalid").auth(token, { type: "bearer" }).expect(400);
    await request(createApp()).put("/library/readings/invalid/folders").auth(token, { type: "bearer" }).expect(400);
    expect(controller.remove).not.toHaveBeenCalled();
    expect(controller.updateFolderOfResource).not.toHaveBeenCalled();
  });

  it("should reject malformed JSON before dispatching the controller", async () => {
    const response = await request(createApp()).post("/library/folders").auth(token, { type: "bearer" })
      .set("Content-Type", "application/json").send("{").expect(HttpStatus.BAD_REQUEST);
    expect(response.body).toEqual({ error: { message: "Request body must contain valid JSON" } });
    expect(controller.create).not.toHaveBeenCalled();
  });

  it("should enforce the application's JSON body size limit", async () => {
    await request(createApp()).post("/library/folders").auth(token, { type: "bearer" })
      .send({ name: "x".repeat(17 * 1024) }).expect(HttpStatus.PAYLOAD_TOO_LARGE);
    expect(controller.create).not.toHaveBeenCalled();
  });

  it("should route controller errors through the application's error middleware", async () => {
    controller.create.mockImplementationOnce(async () => { throw new AppError(HttpStatus.CONFLICT, "Folder limit reached"); });
    const response = await request(createApp()).post("/library/folders").auth(token, { type: "bearer" })
      .send({ name: "Research" }).expect(HttpStatus.CONFLICT);
    expect(response.body).toEqual({ error: { message: "Folder limit reached" } });
  });

  it("should return 404 for an unknown folder endpoint without dispatching a controller", async () => {
    await request(createApp()).get("/library/folders/unknown/path").auth(token, { type: "bearer" }).expect(HttpStatus.NOT_FOUND);
    for (const handler of Object.values(controller)) expect(handler).not.toHaveBeenCalled();
  });
});
