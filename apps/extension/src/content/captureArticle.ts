import { Readability } from "@mozilla/readability";

function webUrl(value: string | null | undefined, baseUrl: string): string | undefined {
  if (!value?.trim()) return;
  try {
    const url = new URL(value, baseUrl);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    return;
  }
}

const snapshotAttributes = new Set([
  "href", "title", "src", "alt", "width", "height", "start", "scope", "colspan", "rowspan",
]);

function firstImageCandidate(srcset: string | null): string | undefined {
  return srcset?.trim().match(/^([^\s]+?)(?:\s|,\s|$)/)?.[1]?.replace(/,+$/, "");
}

export function captureArticle(document: Document) {
  const baseUrl = document.baseURI;
  const copy = document.cloneNode(true) as Document;
  const originalImages = document.images;

  // The detached document does not have the live page's selected image sources.
  Array.from(copy.images).forEach((image, index) => {
    const original = originalImages[index];
    const lazySource = webUrl(image.getAttribute("data-src"), baseUrl)
      ?? webUrl(image.getAttribute("data-lazy-src"), baseUrl);
    const isPlaceholder = lazySource && original.naturalWidth === 1 && original.naturalHeight === 1;
    const selectedSource = isPlaceholder ? undefined : webUrl(original.currentSrc, baseUrl);
    const source = selectedSource ?? lazySource ?? webUrl(image.getAttribute("src"), baseUrl);
    if (source) image.setAttribute("src", source);

    if (selectedSource && original.naturalWidth > 0 && original.naturalHeight > 0) {
      image.setAttribute("width", String(original.naturalWidth));
      image.setAttribute("height", String(original.naturalHeight));
    }
  });

  const article = new Readability(copy, { serializer: (element) => element }).parse();
  if (!(article?.content instanceof Element) || !article.textContent?.trim()) return null;
  const content = article.content;

  for (const link of content.querySelectorAll("a[href]")) {
    const href = webUrl(link.getAttribute("href"), baseUrl);
    if (href) link.setAttribute("href", href);
    else link.removeAttribute("href");
  }
  for (const image of content.querySelectorAll("img")) {
    const src = webUrl(image.getAttribute("src"), baseUrl)
      ?? webUrl(firstImageCandidate(image.getAttribute("srcset")), baseUrl);
    if (src) {
      image.setAttribute("src", src);
    } else {
      image.remove();
    }
  }
  content.querySelectorAll("picture source").forEach((source) => source.remove());
  for (const element of content.querySelectorAll("*")) {
    for (const attribute of Array.from(element.attributes)) {
      if (!snapshotAttributes.has(attribute.name)) element.removeAttribute(attribute.name);
    }
  }

  return { title: article.title?.trim() ?? "", content: content.innerHTML };
}
