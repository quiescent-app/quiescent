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
  "datetime", "href", "title", "src", "alt", "width", "height", "start", "scope", "colspan", "rowspan",
]);

function firstImageCandidate(srcset: string | null): string | undefined {
  return srcset?.trim().match(/^([^\s]+?)(?:\s|,\s|$)/)?.[1]?.replace(/,+$/, "");
}

function substackPost(copy: Document) {
  const post = copy.querySelector("article:has(.post-title)");
  const content = post?.querySelector(".body.markup");
  if (!post || !content?.textContent?.trim()) return null;

  const preview = !!post.querySelector(".paywall");
  // Readability can discard short headings alongside Substack's share controls.
  content.querySelectorAll("button, svg, script, style, form, [hidden], [aria-hidden=true], .paywall")
    .forEach(element => element.remove());
  const promotions = new Set<string>();
  for (const quote of Array.from(content.querySelectorAll(":scope > blockquote")).reverse()) {
    if (!quote.querySelector("a.button-wrapper")) continue;
    const text = quote.textContent.trim().replace(/\s+/g, " ");
    if (promotions.has(text)) quote.remove();
    promotions.add(text);
  }
  const authors = Array.from(post.querySelectorAll(".byline-wrapper a"), link => link.textContent.trim()).filter(Boolean);
  return {
    title: post.querySelector(".post-title")?.textContent,
    byline: [...new Set(authors)].join(", "),
    publishedTime: post.querySelector(".byline-wrapper time[datetime]")?.getAttribute("datetime"),
    content,
    preview,
  };
}

function publicationTime(copy: Document, value: string | null | undefined) {
  const stamp = value?.trim();
  if (!stamp || !/^\d{4}-\d{2}-\d{2}(?:$|[T ]\d{2}:\d{2})/.test(stamp)) return null;
  const date = new Date(stamp);
  if (!Number.isFinite(date.getTime())) return null;

  const dateOnly = stamp.length === 10;
  if (dateOnly && date.toISOString().slice(0, 10) !== stamp) return null;
  const time = copy.createElement("time");
  time.dateTime = stamp;
  // Keep the saved text stable across devices so highlight offsets don't shift.
  time.textContent = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    ...(dateOnly ? { timeZone: "UTC" } : { timeStyle: "short" }),
  }).format(date);
  return time;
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

  const post = substackPost(copy);
  const article = post ?? new Readability(copy, { serializer: (element) => element }).parse();
  const content = article?.content;
  if (!article || !(content instanceof Element) || !content.textContent?.trim()) return null;

  const author = article.byline?.trim().replace(/^by\s+/i, "");
  const published = publicationTime(copy, article.publishedTime
    ?? document.querySelector('meta[property="article:published_time"]')?.getAttribute("content")
    ?? document.querySelector('article time[itemprop="datePublished"]')?.getAttribute("datetime"));
  const first = content.firstElementChild;
  const existing = author && first?.matches("p") && first.textContent.trim().toLowerCase() === `by ${author.toLowerCase()}`;
  const byline = existing ? first : copy.createElement("p");
  if (author && !existing && !content.textContent.trim().toLowerCase().startsWith(`by ${author.toLowerCase()}`)) {
    const name = copy.createElement("strong");
    name.textContent = `By ${author}`;
    byline.append(name);
  }
  if (published) {
    const detail = copy.createElement("small");
    detail.append(published);
    if (byline.hasChildNodes()) byline.append(" · ");
    byline.append(detail);
  }
  if (!existing && byline.hasChildNodes()) content.prepend(byline);
  if (post?.preview) {
    const notice = copy.createElement("p");
    const link = copy.createElement("a");
    link.href = document.URL;
    link.textContent = "Continue on Substack";
    notice.append("End of preview. ", link, " with a paid subscription.");
    content.append(notice);
  }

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
