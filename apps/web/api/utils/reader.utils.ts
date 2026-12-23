import sanitizeHtml from "sanitize-html";

import { AppError, HttpStatus } from "../errors/appError.js";

function absoluteWebUrl(value: string | undefined): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    return;
  }
}

export function sanitizeReaderHtml(html: string): string {
  const clean = sanitizeHtml(html, {
    allowedTags: [
      "article", "section", "div", "p", "br", "hr", "h2", "h3", "h4", "h5", "h6",
      "a", "span", "strong", "b", "em", "i", "u", "s", "sup", "sub", "mark", "small", "time", "abbr",
      "blockquote", "q", "pre", "code", "ul", "ol", "li", "dl", "dt", "dd",
      "figure", "figcaption", "img", "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td",
    ],
    allowedAttributes: {
      time: ["datetime"],
      a: ["href", "title"],
      img: ["src", "alt", "width", "height"],
      ol: ["start"],
      th: ["scope", "colspan", "rowspan"],
      td: ["colspan", "rowspan"],
      abbr: ["title"],
    },
    allowedSchemes: ["http", "https"],
    allowProtocolRelative: false,
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "template", "iframe", "svg", "math", "form"],
    transformTags: {
      h1: "h2",
      a: (tagName, attribs) => {
        const href = absoluteWebUrl(attribs.href);
        return { tagName, attribs: { ...(href && { href }), ...(attribs.title && { title: attribs.title }) } };
      },
      img: (tagName, attribs) => {
        const { alt, width, height } = attribs;
        const src = absoluteWebUrl(attribs.src);
        const dimensions: Record<string, string> = width && height && /^[1-9]\d{0,4}$/.test(width) && /^[1-9]\d{0,4}$/.test(height)
          ? { width, height } : {};
        return { tagName, attribs: { ...(src && { src }), ...(alt !== undefined && { alt }), ...dimensions } };
      },
    },
    exclusiveFilter: ({ tag, attribs }) => tag === "img" && !attribs.src,
  });

  const text = sanitizeHtml(clean, { allowedTags: [], allowedAttributes: {} });
  if (!text.replace(/&nbsp;|&#(?:160|x0*a0);/gi, " ").trim()) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Article HTML must contain readable text");
  }

  return clean;
}
