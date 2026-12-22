import type { StartReadingProgressRequest } from "../types/readingProgress";
import { startReadingProgressTracking } from "./readingProgress";
import { isProbablyReaderable } from "@mozilla/readability";
import type { ArticleContentResponse, ReaderableResponse } from "../types/article";
import { captureArticle } from "./captureArticle";

chrome.runtime.onMessage.addListener(
  (message: StartReadingProgressRequest | { type: "GET_ARTICLE_CONTENT" | "CHECK_READERABLE" }, _sender, sendResponse) => {
    if (message.type === "CHECK_READERABLE") {
      sendResponse({ ok: true, readerable: isProbablyReaderable(document) } satisfies ReaderableResponse);
      return;
    }
    if (message.type === "GET_ARTICLE_CONTENT") {
      const url = window.location.href;
      const article = captureArticle(document);
      sendResponse((article ? { ok: true, url, ...article } : { ok: false, url }) satisfies ArticleContentResponse);
      return;
    }
    if (message.type !== "START_READING_PROGRESS") {
      return;
    }

    const progress = startReadingProgressTracking();
    sendResponse({ ok: true, progress });
  },
);

console.debug("[Quiescent] Reading progress content script ready");
