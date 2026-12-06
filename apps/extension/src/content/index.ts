import type { StartReadingProgressRequest } from "../types/readingProgress";
import { startReadingProgressTracking } from "./readingProgress";
import type { ArticleContentResponse } from "../types/article";



chrome.runtime.onMessage.addListener(
  (message: StartReadingProgressRequest | { type: "GET_ARTICLE_CONTENT" }, _sender, sendResponse) => {
    if (message.type === "GET_ARTICLE_CONTENT") {
      sendResponse({
        ok: true,
        url: window.location.href,
        content: document.querySelector("article")?.outerHTML ?? document.body.innerHTML,
      } satisfies ArticleContentResponse);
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
