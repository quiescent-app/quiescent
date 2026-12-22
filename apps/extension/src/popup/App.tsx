import { useCallback, useEffect, useRef, useState } from "react";

import { previewFromTab, type ArticlePreview } from "./article";
import type { AuthStatus } from "../types/auth";
import type { ArticleContentResponse, ReaderableResponse } from "../types/article";
import "./styles.css";

type PageState = "loading" | "ready" | "not-article" | "unsupported" | "unavailable";
type SessionState = "loading" | "signed-out" | "signed-in";
type SaveState = "ready" | "saving" | "saved" | "already-saved" | "error";
type ArticleResult = { status: "saved" | "not-saved" | "already-saved"; id?: string };
type ArticleReply = { ok: boolean; result?: ArticleResult; authRequired?: boolean; message?: string };

const saveStatusText: Record<SaveState, string> = {
  ready: "",
  saving: "Saving...",
  saved: "Saved what's visible",
  "already-saved": "Already in your library",
  error: "",
};

// Open the same origin that can connect this extension in the background worker.
const webOrigin = new URL(import.meta.env.VITE_WEB_BASE_URL || "http://localhost:5173").origin;

// A failed check counts as readable; the save itself still reports pages with no article.
async function checkReaderable(tabId: number): Promise<boolean> {
  try {
    const response: ReaderableResponse | undefined = await chrome.tabs.sendMessage(
      tabId, { type: "CHECK_READERABLE" }, { frameId: 0 },
    );
    return response?.readerable ?? true;
  } catch {
    return true;
  }
}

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
  const [accountEmail, setAccountEmail] = useState<string>();
  const [saveState, setSaveState] = useState<SaveState>("ready");
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [pageState, setPageState] = useState<PageState>("loading");
  const [article, setArticle] = useState<ArticlePreview | null>(null);
  const [pageKey, setPageKey] = useState<string | null>(null);
  const [resourceId, setResourceId] = useState<string | null>(null);
  const [checkedPageKey, setCheckedPageKey] = useState<string | null>(null);
  const savingArticleUrl = useRef<string | null>(null);
  const completedSaves = useRef(new Map<string, "saved" | "already-saved">());
  const articleTabId = useRef<number | null>(null);
  const currentPageKey = useRef<string | null>(null);
  const requestVersion = useRef(0);
  const pageQueryVersion = useRef(0);

  const libraryUrl = `${webOrigin}/library`;
  const readerUrl = resourceId ? `${webOrigin}/library/read/${resourceId}` : libraryUrl;

  const updatePage = useCallback(async () => {
    const queryVersion = ++pageQueryVersion.current;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (queryVersion !== pageQueryVersion.current) return;
      const preview = previewFromTab(tab);
      const readerable = preview && tab?.id !== undefined ? await checkReaderable(tab.id) : true;
      if (queryVersion !== pageQueryVersion.current) return;
      articleTabId.current = tab?.id ?? null;
      const nextPageKey = preview ? `${tab?.id ?? "unknown"}:${preview.url}` : null;
      if (nextPageKey !== currentPageKey.current) {
        currentPageKey.current = nextPageKey;
        setPageKey(nextPageKey);
        setCheckedPageKey(null);
        requestVersion.current += 1;
        setSaveState("ready");
        setResourceId(null);
        setSaveErrorMessage(null);
        setCheckFailed(false);
      }
      setArticle(preview);
      setSaveState(savingArticleUrl.current ? "saving" : preview ? completedSaves.current.get(preview.url) ?? "ready" : "ready");
      setPageState(!preview ? "unsupported" : readerable ? "ready" : "not-article");
    } catch {
      if (queryVersion !== pageQueryVersion.current) return;
      currentPageKey.current = null;
      setPageKey(null);
      setCheckedPageKey(null);
      requestVersion.current += 1;
      setArticle(null);
      articleTabId.current = null;
      setPageState("unavailable");
    }
  }, []);
  useEffect(() => {
    let active = true;
    void chrome.runtime.sendMessage({ type: "AUTH_STATUS" }).then((reply: { ok: boolean; result?: AuthStatus }) => {
      if (!active) return;
      setAccountEmail(reply.result?.email);
      setSessionState(reply.ok && reply.result?.authenticated ? "signed-in" : "signed-out");
    }).catch(() => { if (active) setSessionState("signed-out"); });
    void Promise.resolve().then(() => {
      if (active) return updatePage();
    });
    const onTabChange = () => {
      setPageState("loading");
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
      } else if (reply.ok && reply.result?.status === "saved") {
        setResourceId(reply.result.id ?? null);
        setSaveState("already-saved");
      } else if (reply.ok && reply.result?.status === "not-saved") {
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
      if (reply.result?.status !== "saved" && reply.result?.status !== "already-saved") throw new Error("Could not save. Try again.");
      setResourceId(reply.result.id ?? null);
      setSaveState(reply.result.status);
    } catch (cause) {
      if (pageKey === currentPageKey.current && version === requestVersion.current) {
        setSaveState("error");
        setSaveErrorMessage(cause instanceof Error ? cause.message : "Could not save. Try again.");
      }
    }
  };
  const savePending = sessionState === "loading" || isChecking || saveState === "saving";

  return (
    <main className="popup-shell">
      <header className="popup-header">
        <div className="brand">
          <img alt="" className="brand-logo" src="/icons/quiescent-128.png" />
          <h1>Quiescent</h1>
        </div>
        <button aria-label="Close Quiescent" className="icon-button" onClick={() => window.close()} type="button">
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </header>

      <section aria-label="Save article" className="save-preview">
        {pageState === "loading" && <p className="status-copy page-status" role="status">Checking page…</p>}
        {(pageState === "unsupported" || pageState === "not-article") && (
          <div className="empty-state">
            <span className="empty-icon">
              {pageState === "unsupported" ? (
                <svg aria-hidden="true" className="icon" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 9h16" /></svg>
              ) : (
                <svg aria-hidden="true" className="icon" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M10 12l4 4M14 12l-4 4" /></svg>
              )}
            </span>
            <p className="empty-title" role="status">
              {pageState === "unsupported" ? "Open an article to save it" : "Can't save this page"}
            </p>
          </div>
        )}
        {pageState === "unavailable" && <p className="status-copy page-status" role="status">This page can't be checked. Reopen Quiescent to try again.</p>}
        {pageState === "ready" && article && (
          <>
            {sessionState === "signed-in" && saveStatusText[saveState] && (
              <p className="save-status" role="status">
                {saveState === "saving" && <span aria-hidden="true" className="spinner" />}
                {saveState === "saved" && (
                  <svg aria-hidden="true" className="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></svg>
                )}
                {saveState === "already-saved" && (
                  <svg aria-hidden="true" className="icon" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4zM9 10l2 2 4-4" /></svg>
                )}
                {saveStatusText[saveState]}
              </p>
            )}
            <article className="article-card">
              <h2 title={article.title}>{article.title}</h2>
              <p className="article-source" title={article.url}>
                <svg aria-hidden="true" className="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></svg>
                <span>{article.source}</span>
              </p>
            </article>
          </>
        )}

        {sessionState === "signed-out" ? (
          <>
            <p className="status-copy">Sign in to save articles to your Library.</p>
            <button className="save-button" onClick={() => window.open(`${webOrigin}/login?extensionId=${chrome.runtime.id}`, "_blank")} type="button">
              Sign in through the app
            </button>
          </>
        ) : pageState === "not-article" ? (
          <button className="save-button outline-button" onClick={() => window.open(libraryUrl, "_blank")} type="button">
            Library
          </button>
        ) : pageState === "ready" && article && (
          saveState === "saved" ? (
            <button className="save-button" onClick={() => window.open(readerUrl, "_blank")} type="button">
              Read now
            </button>
          ) : saveState === "already-saved" ? (
            <div className="button-row">
              <button className="save-button" onClick={() => window.open(readerUrl, "_blank")} type="button">
                Read now
              </button>
              <button className="save-button outline-button" onClick={() => window.open(libraryUrl, "_blank")} type="button">
                Open library
              </button>
            </div>
          ) : (
            <button className="save-button" disabled={savePending} onClick={() => void handleSave()} type="button">
              {sessionState === "loading" ? "Checking sign-in…" : isChecking ? "Checking..." : "Add to Quiescent"}
            </button>
          )
        )}

        {sessionState === "signed-in" && accountEmail && (
          <p className="status-copy account-email">Signed in as {accountEmail}</p>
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
