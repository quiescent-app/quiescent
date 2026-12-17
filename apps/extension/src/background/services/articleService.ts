import type { SaveArticleInput } from "../../types/article";
import { errorMessage } from "../api/apiClient";
import { authenticatedRequest } from "./authService";

type ResourceSummary = { id?: unknown; hasContent?: unknown } | null;

function resourceId(resource: ResourceSummary): string | undefined {
  return typeof resource?.id === "string" ? resource.id : undefined;
}

export async function checkArticle(url: string): Promise<{ status: "saved" | "not-saved"; id?: string }> {
  const query = new URLSearchParams({ url });
  const response = await authenticatedRequest(`/reader/resources/by-url?${query}`, { method: "GET" });
  if (response.status === 404) return { status: "not-saved" };
  if (!response.ok) throw new Error(await errorMessage(response));
  const resource: ResourceSummary = await response.json();
  if (typeof resource?.hasContent !== "boolean") throw new Error("Invalid Reader resource response.");
  return resource.hasContent ? { status: "saved", id: resourceId(resource) } : { status: "not-saved" };
}

export async function saveArticle(article: SaveArticleInput): Promise<{ status: "saved" | "already-saved"; id?: string }> {
  const response = await authenticatedRequest("/reader/resources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(article),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const resource: ResourceSummary = await response.json().catch(() => null);
  return { status: response.status === 200 ? "already-saved" : "saved", id: resourceId(resource) };
}
