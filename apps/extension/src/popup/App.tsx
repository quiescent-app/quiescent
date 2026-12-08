import { useCallback, useEffect, useRef, useState } from "react";

import type { ReadingProgressResponse, ReadingProgressUpdate } from "../types/readingProgress";
import { previewFromTab, type ArticlePreview } from "./article";
import type { ArticleContentResponse } from "../types/article";
import "./styles.css";

type ProgressState =
  | { status: "loading" }
  | { status: "tracking"; progress: number }
  | { status: "unavailable" };

type PageState = "loading" | "ready" | "unsupported" | "unavailable";
type SessionState = "loading" | "signed-out" | "signed-in";
type SaveState = "ready" | "saving" | "saved" | "already-saved" | "error";
type ArticleReply = { ok: boolean; result?: "saved" | "not-saved" | "already-saved"; authRequired?: boolean; message?: string };
const saveLabels: Record<SaveState, string> = {
  ready: "Add to Quiescent",
  saving: "Saving…",
  saved: "Saved",
  "already-saved": "Already saved",
  error: "Add to Quiescent",
};

const webOrigin = import.meta.env.VITE_WEB_BASE_URL || "http://localhost:5173";
async function getArticleContent(tabId: number): Promise<ArticleContentResponse | undefined> {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: "GET_ARTICLE_CONTENT" }, { frameId: 0 });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ["content.js"],
    });
    return chrome.tabs.sendMessage(tabId, { type: "GET_ARTICLE_CONTENT" }, { frameId: 0 });
  }
}

function App() {
  const [sessionState, setSessionState] = useState<SessionState>("loading");
  const [saveState, setSaveState] = useState<SaveState>("ready");
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [pageState, setPageState] = useState<PageState>("loading");
  const [article, setArticle] = useState<ArticlePreview | null>(null);
  const [pageKey, setPageKey] = useState<string | null>(null);
  const [checkedPageKey, setCheckedPageKey] = useState<string | null>(null);
  const [progressState, setProgressState] = useState<ProgressState>({ status: "loading" });
  const savingArticleUrl = useRef<string | null>(null);
  const completedSaves = useRef(new Map<string, "saved" | "already-saved">());
  const progressTarget = useRef<{ tabId: number; url: string } | null>(null);
  const articleTabId = useRef<number | null>(null);
  const currentPageKey = useRef<string | null>(null);
  const requestVersion = useRef(0);
  const pageQueryVersion = useRef(0);

  const updateReadingProgress = useCallback(async (tab: chrome.tabs.Tab | undefined) => {
    if (tab?.id === undefined || !tab.url || !/^(https?|file):/.test(tab.url)) {
      progressTarget.current = null;
      setProgressState({ status: "unavailable" });
      return;
    }

    const target = { tabId: tab.id, url: tab.url };
    if (progressTarget.current?.tabId === target.tabId && progressTarget.current.url === target.url) return;
    progressTarget.current = target;
    setProgressState({ status: "loading" });

    try {
      const response: ReadingProgressResponse | undefined = await chrome.tabs.sendMessage(
        target.tabId, { type: "START_READING_PROGRESS" }, { frameId: 0 },
      );
      if (!response?.ok || !Number.isFinite(response.progress)) throw new Error("Progress unavailable");
      if (progressTarget.current === target) {
        setProgressState({ status: "tracking", progress: response.progress });
      }
    } catch {
      if (progressTarget.current === target) setProgressState({ status: "unavailable" });
    }
  }, []);

  const updatePage = useCallback(async () => {
    const queryVersion = ++pageQueryVersion.current;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (queryVersion !== pageQueryVersion.current) return;
      const preview = previewFromTab(tab);
      articleTabId.current = tab?.id ?? null;
      const nextPageKey = preview ? `${tab?.id ?? "unknown"}:${preview.url}` : null;
      if (nextPageKey !== currentPageKey.current) {
        currentPageKey.current = nextPageKey;
        setPageKey(nextPageKey);
        setCheckedPageKey(null);
        requestVersion.current += 1;
        setSaveState("ready");
        setSaveErrorMessage(null);
        setCheckFailed(false);
      }
      setArticle(preview);
      setSaveState(savingArticleUrl.current ? "saving" : preview ? completedSaves.current.get(preview.url) ?? "ready" : "ready");
      setPageState(preview ? "ready" : "unsupported");
      void updateReadingProgress(tab);
    } catch {
      if (queryVersion !== pageQueryVersion.current) return;
      currentPageKey.current = null;
      setPageKey(null);
      setCheckedPageKey(null);
      requestVersion.current += 1;
      setArticle(null);
      articleTabId.current = null;
      setPageState("unavailable");
      void updateReadingProgress(undefined);
    }
  }, [updateReadingProgress]);
  useEffect(() => {
    let active = true;
    void chrome.runtime.sendMessage({ type: "AUTH_STATUS" }).then((reply: { ok: boolean; result?: { authenticated: boolean } }) => {
      if (active) setSessionState(reply.ok && reply.result?.authenticated ? "signed-in" : "signed-out");
    }).catch(() => { if (active) setSessionState("signed-out"); });
    void Promise.resolve().then(() => {
      if (active) return updatePage();
    });
    const onTabChange = () => {
      progressTarget.current = null;
      setPageState("loading");
      setProgressState({ status: "loading" });
      void updatePage();
    };

    const onTabUpdated = (tabId: number, changeInfo: { url?: string; title?: string; status?: string }) => {
      if (tabId !== articleTabId.current) return;
      if (changeInfo.url || changeInfo.status === "loading" || changeInfo.status === "complete") {
        onTabChange();
      } else if (changeInfo.title) {
        void updatePage();
      }
    };

    chrome.tabs.onActivated.addListener(onTabChange);
    chrome.tabs.onUpdated.addListener(onTabUpdated);
    return () => {
      active = false;
      pageQueryVersion.current += 1;
      progressTarget.current = null;
      chrome.tabs.onActivated.removeListener(onTabChange);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
    };
  }, [updatePage]);

  const articleUrl = article?.url;
  const isChecking = sessionState === "signed-in" && !!articleUrl && checkedPageKey !== pageKey;

  useEffect(() => {
    if (!articleUrl || sessionState !== "signed-in") return;
    const checkedPageKey = pageKey;
    const version = ++requestVersion.current;
    let active = true;
    void chrome.runtime.sendMessage({ type: "CHECK_ARTICLE", url: articleUrl }).then((reply: ArticleReply) => {
      if (!active || checkedPageKey !== currentPageKey.current || version !== requestVersion.current) return;
      setCheckedPageKey(checkedPageKey);
      if (reply.authRequired) {
        setSessionState("signed-out");
        setSaveState("ready");
      } else if (reply.ok && reply.result === "saved") {
        setSaveState("already-saved");
      } else if (reply.ok && reply.result === "not-saved") {
        setSaveState("ready");
      } else {
        setSaveState("ready");
        setCheckFailed(true);
      }
    }).catch(() => {
      if (!active || checkedPageKey !== currentPageKey.current || version !== requestVersion.current) return;
      setCheckedPageKey(checkedPageKey);
      setSaveState("ready");
      setCheckFailed(true);
    });
    return () => { active = false; };
  }, [articleUrl, pageKey, sessionState]);

  const handleSave = async () => {
    if (!article || pageState !== "ready" || sessionState !== "signed-in" || isChecking || (saveState !== "ready" && saveState !== "error")) return;
    const pageKey = currentPageKey.current;
    const tabId = articleTabId.current;
    const version = ++requestVersion.current;
    setSaveState("saving");
    setSaveErrorMessage(null);
    setCheckFailed(false);
    try {
      if (tabId === null) throw new Error("Page unavailable");
      const captured = await getArticleContent(tabId);
      if (pageKey !== currentPageKey.current || version !== requestVersion.current) return;
      if (!captured ||
        previewFromTab({ url: captured.url } as chrome.tabs.Tab)?.url !== article.url) {
        throw new Error("Page changed or content unavailable");
      }
      if (!captured.ok) {
        setSaveErrorMessage("No readable article was found on this page.");
        setSaveState("error");
        return;
      }
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (pageKey !== currentPageKey.current || version !== requestVersion.current) return;
      if (activeTab?.id !== tabId || previewFromTab(activeTab)?.url !== article.url ||
        typeof captured.content !== "string") {
        throw new Error("Page changed or content unavailable");
      }
      const reply = await chrome.runtime.sendMessage({
        type: "SAVE_ARTICLE",
        article: { title: captured.title?.trim() || article.title, url: article.url, content: captured.content },
      }) as ArticleReply;
      if (pageKey !== currentPageKey.current || version !== requestVersion.current) return;
      if (reply.authRequired) {
        setSessionState("signed-out");
        setSaveState("ready");
        return;
      }
      if (!reply.ok || !reply.result) throw new Error(reply.message ?? "Could not save. Try again.");
      if (reply.result !== "saved" && reply.result !== "already-saved") throw new Error("Could not save. Try again.");
      setSaveState(reply.result);
    } catch (cause) {
      if (pageKey === currentPageKey.current && version === requestVersion.current) {
        setSaveState("error");
        setSaveErrorMessage(cause instanceof Error ? cause.message : "Could not save. Try again.");
      }
    }
  };
  useEffect(() => {
    const listener = (message: ReadingProgressUpdate, sender: chrome.runtime.MessageSender) => {
      const target = progressTarget.current;
      if (message.type === "READING_PROGRESS_UPDATE" && target && sender.tab?.id === target.tabId &&
        sender.frameId === 0 && message.url === target.url && Number.isFinite(message.progress)) {
        setProgressState({ status: "tracking", progress: message.progress });
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  const saved = saveState === "saved" || saveState === "already-saved";
  const savePending = sessionState === "loading" || isChecking || saveState === "saving";

  const readingProgress = (
    <div className="reading-progress" aria-busy={progressState.status === "loading"}>
      <div className="progress-value">
        <span id="popup-progress-label">Reading progress</span>
        {progressState.status === "tracking" ? (
          <strong>{progressState.progress}%</strong>
        ) : (
          <span className="progress-status" role="status">
            {progressState.status === "loading" ? "Checking…" : "Unavailable"}
          </span>
        )}
      </div>
      <div
        className="progress-track"
        role={progressState.status === "tracking" ? "progressbar" : undefined}
        aria-labelledby={progressState.status === "tracking" ? "popup-progress-label" : undefined}
        aria-valuemin={progressState.status === "tracking" ? 0 : undefined}
        aria-valuemax={progressState.status === "tracking" ? 100 : undefined}
        aria-valuenow={progressState.status === "tracking" ? progressState.progress : undefined}
      >
        {progressState.status === "tracking" && (
          <>
            <span className="progress-fill" style={{ width: `${progressState.progress}%` }} />
            <svg
              aria-hidden="true"
              className="progress-marker"
              viewBox="0 0 20 14"
              style={{ left: `${progressState.progress}%` }}
            >
              <circle cx="3" cy="7.5" r="2.4" fill="var(--q-celadon)" stroke="var(--q-ink)" strokeWidth="1.1" />
              <circle cx="2.6" cy="7.3" r=".75" fill="var(--q-ink)" />
              <path d="M5.6 10.5A6.4 7 0 0 1 18.4 10.5Z" fill="var(--q-celadon)" stroke="var(--q-ink)" strokeWidth="1.2" />
              <path d="m12 5.6 1.9 1.1v2.2L12 10l-1.9-1.1V6.7z" fill="none" stroke="var(--q-ink)" strokeWidth="1" />
              <rect x="5" y="10" width="14" height="2.8" rx="1.4" fill="var(--q-harbor)" stroke="var(--q-ink)" strokeWidth="1" />
            </svg>
          </>
        )}
      </div>
    </div>
  );

  return (
    <main className="popup-shell">
      <header className="popup-header">
        <div className="brand">
          <img alt="" className="brand-logo" src="/icons/quiescent-128.png" />
          <h1>Quiescent</h1>
        </div>
        <div className="header-actions">
          <button className="app-link" onClick={() => window.open(webOrigin, "_blank")} type="button">
            Open app
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 17 17 7M7 7h10v10" /></svg>
          </button>
          <button aria-label="Close Quiescent" className="icon-button" onClick={() => window.close()} type="button">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </div>
      </header>

      <section aria-label="Save article" className="save-preview">
        {pageState === "loading" && <p className="status-copy page-status" role="status">Checking page…</p>}
        {pageState === "unsupported" && <p className="status-copy page-status" role="status">Open a regular website to save an article.</p>}
        {pageState === "unavailable" && <p className="status-copy page-status" role="status">This page can't be checked. Reopen Quiescent to try again.</p>}
        {pageState === "ready" && article && (
          <>
            <p className="preview-label">Current page</p>
            <article className="article-card">
              <p className="article-source">{article.source}</p>
              <h2>{article.title}</h2>
              <p className="article-url" title={article.url}>{article.url}</p>
              {readingProgress}
            </article>
          </>
        )}

        {pageState === "unsupported" && progressState.status === "tracking" && readingProgress}

        {sessionState === "signed-out" ? (
          <>
            <p className="status-copy">Sign in to save articles to your Library.</p>
            <button className="save-button" onClick={() => window.open(`${webOrigin}/login?extensionId=${chrome.runtime.id}`, "_blank")} type="button">
              Sign in through the app
            </button>
          </>
        ) : pageState === "ready" && article && (
          <button className="save-button" data-saved={saved || undefined} disabled={savePending || saved} onClick={() => void handleSave()} type="button">
            {saved && <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>}
            {sessionState === "loading" ? "Checking sign-in…" : isChecking ? "Checking..." : saveLabels[saveState]}
          </button>
        )}

        {pageState === "ready" && sessionState === "signed-in" && checkFailed && (
          <p className="status-copy notice" role="status">Could not check saved status. You can still try saving.</p>
        )}
        {pageState === "ready" && sessionState === "signed-in" && saveState === "error" && (
          <p className="status-copy notice" role="alert">{saveErrorMessage ?? "Could not save. Try again."}</p>
        )}
      </section>
    </main>
  );
}

export default App;
