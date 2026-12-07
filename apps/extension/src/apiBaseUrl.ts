export function parseApiBaseUrl(value: string): URL {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
    url.href.includes("?") || url.href.includes("#")) {
    throw new Error("API URL must be an HTTP(S) base URL without credentials, a query, or a fragment.");
  }
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/`;
  return url;
}
