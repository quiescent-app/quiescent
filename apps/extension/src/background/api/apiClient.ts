import { parseApiBaseUrl } from "../../apiBaseUrl";

export function apiUrl(path: string): URL {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!configured) throw new Error("API URL is not configured.");
  const base = parseApiBaseUrl(configured);
  // A single leading slash refers to the API root. Preserve // for the origin check.
  const endpoint = new URL(path.trim().replace(/^\/(?![/\\])/, "./"), base);
  if (endpoint.origin !== base.origin) {
    throw new Error("Authenticated requests must use the configured API origin.");
  }
  return endpoint;
}

export async function errorMessage(response: Response): Promise<string> {
  const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
  return body?.error?.message || `Request failed (${response.status}).`;
}
