import type { SaveArticleInput } from "../../types/article";
import { errorMessage } from "../api/apiClient";
import { authenticatedRequest } from "./authService";

export async function checkArticle(url: string): Promise<"saved" | "not-saved"> {
  const query = new URLSearchParams({ url });
  const response = await authenticatedRequest(`/reader/resources/by-url?${query}`, { method: "GET" });
  if (response.status === 404) return "not-saved";
  if (!response.ok) throw new Error(await errorMessage(response));
  const resource: { hasContent?: unknown } | null = await response.json();
  if (typeof resource?.hasContent !== "boolean") throw new Error("Invalid Reader resource response.");
  return resource.hasContent ? "saved" : "not-saved";
}

export async function saveArticle(article: SaveArticleInput): Promise<"saved" | "already-saved"> {
  const response = await authenticatedRequest("/reader/resources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(article),
  });
  if (response.status === 200) return "already-saved";
  if (!response.ok) throw new Error(await errorMessage(response));
  return "saved";
}
