import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../src/popup/App";

const sendMessage = vi.fn();
const query = vi.fn();
const captureContent = vi.fn();
const executeScript = vi.fn();
const startProgress = vi.fn();
const addRuntimeListener = vi.fn();
const activatedListeners = new Set<() => void>();
beforeEach(() => {
  sendMessage.mockReset();
  query.mockReset();
  activatedListeners.clear();
  executeScript.mockReset().mockResolvedValue([]);
  startProgress.mockReset().mockResolvedValue({ ok: true, progress: 36 });
  addRuntimeListener.mockReset();
  captureContent.mockReset().mockResolvedValue({ ok: true, url: "https://example.com/story#section", content: "<article><h1>Story</h1></article>" });
  sendMessage.mockResolvedValue({ ok: true, result: { authenticated: false } });
  query.mockResolvedValue([{ id: 7, title: "Story", url: "https://example.com/story" }]);
  vi.stubGlobal("chrome", {
    runtime: {
      id: "abcdefghijklmnopabcdefghijklmnop",
      sendMessage,
      onMessage: { addListener: addRuntimeListener, removeListener: vi.fn() },
    },
    scripting: { executeScript },
    tabs: {
      query,
      sendMessage: (tabId: number, message: { type: string }, options: unknown) =>
        (message.type === "START_READING_PROGRESS" ? startProgress : captureContent)(tabId, message, options),
      onActivated: { addListener: vi.fn((listener: () => void) => activatedListeners.add(listener)), removeListener: vi.fn() },
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("popup auth handoff", () => {
  it("opens web login for a disconnected extension", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in through the app" }));
    
    expect(open).toHaveBeenCalledWith("http://localhost:5173/login?extensionId=abcdefghijklmnopabcdefghijklmnop", "_blank");
    expect(screen.queryByRole("button", { name: "Add to Quiescent" })).toBeNull();
  });

  it("saves after an extension session is present", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: "not-saved" }).mockResolvedValueOnce({ ok: true, result: "saved" });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    expect(sendMessage).toHaveBeenCalledWith({ type: "CHECK_ARTICLE", url: "https://example.com/story" });
    fireEvent.click(save);
    expect(await screen.findByRole("button", { name: "Saved" })).toBeDefined();
    expect(captureContent).toHaveBeenCalledWith(7, { type: "GET_ARTICLE_CONTENT" }, { frameId: 0 });
    expect(sendMessage).toHaveBeenCalledWith({ type: "SAVE_ARTICLE", article: { title: "Story", url: "https://example.com/story", content: "<article><h1>Story</h1></article>" } });
  });
  it("shows an existing article before saving", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: "saved" });
    render(<App />);
    const button = await screen.findByRole("button", { name: "Already saved" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(captureContent).not.toHaveBeenCalled();
  });
  it.each([undefined, { ok: true, url: "https://example.com/other", content: "<p>Other page</p>" }])("does not save when content is unavailable or belongs to another page", async (response) => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: "not-saved" });
    captureContent.mockResolvedValue(response);
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    await screen.findByRole("alert");
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "SAVE_ARTICLE" }));
  });
  it("does not save if the content script cannot be reached", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: "not-saved" });
    captureContent.mockRejectedValue(new Error("No receiver"));
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    await screen.findByRole("alert");
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "SAVE_ARTICLE" }));
  });
  it("injects the content script when the active tab has no message listener", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } })
      .mockResolvedValueOnce({ ok: true, result: "not-saved" })
      .mockResolvedValueOnce({ ok: true, result: "saved" });
    captureContent.mockRejectedValueOnce(new Error("Could not establish connection. Receiving end does not exist."));
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    expect(await screen.findByRole("button", { name: "Saved" })).toBeDefined();
    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 7, frameIds: [0] },
      files: ["content.js"],
    });
    expect(captureContent).toHaveBeenCalledTimes(2);
  });
  it("handles a duplicate returned when saving", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: "not-saved" }).mockResolvedValueOnce({ ok: true, result: "already-saved" });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    expect(await screen.findByRole("button", { name: "Already saved" })).toBeDefined();
  });
  it("explains when Readability cannot find an article", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: "not-saved" });
    captureContent.mockResolvedValue({ ok: false, url: "https://example.com/story" });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "No readable article was found on this page.");
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "SAVE_ARTICLE" }));
  });
  it("allows saving when the status lookup fails and reports a failed save", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: false });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await screen.findByText("Could not check saved status. You can still try saving.");
    expect(save.hasAttribute("disabled")).toBe(false);
    fireEvent.click(save);
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Could not save. Try again.");
    expect(save.hasAttribute("disabled")).toBe(false);
  });
  it("shows a save error returned by the API", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } })
      .mockResolvedValueOnce({ ok: true, result: "not-saved" })
      .mockResolvedValueOnce({ ok: false, message: "Request body is too large" });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Request body is too large");
  });
  it("asks for sign in when the article lookup finds an expired session", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: false, authRequired: true });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Sign in through the app" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Add to Quiescent" })).toBeNull();
  });
  it("ignores a save response after the active tab changes", async () => {
    let finishSave!: (value: unknown) => void;
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: "not-saved" }).mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve; })).mockResolvedValueOnce({ ok: true, result: "not-saved" });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    await waitFor(() => expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SAVE_ARTICLE" })));
    query.mockResolvedValue([{ id: 8, title: "Second Story", url: "https://example.com/second" }]);
    const onActivated = (chrome.tabs.onActivated.addListener as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as () => void;
    await act(async () => { onActivated(); });
    await screen.findByText("Second Story");
    await act(async () => { finishSave({ ok: true, result: "saved" }); });
    expect(screen.queryByRole("button", { name: "Saved" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add to Quiescent" })).toBeDefined();
  });
  it("ignores a lookup response after the active tab changes", async () => {
    let finishLookup!: (value: unknown) => void;
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockImplementationOnce(() => new Promise(resolve => { finishLookup = resolve; })).mockResolvedValueOnce({ ok: true, result: "not-saved" });
    render(<App />);
    await screen.findByRole("button", { name: "Checking..." });
    query.mockResolvedValue([{ id: 8, title: "Second Story", url: "https://example.com/second" }]);
    const onActivated = (chrome.tabs.onActivated.addListener as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as () => void;
    await act(async () => { onActivated(); });
    await screen.findByText("Second Story");
    await act(async () => { finishLookup({ ok: true, result: "saved" }); });
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    expect(screen.queryByRole("button", { name: "Already saved" })).toBeNull();
  });
  it("discards captured HTML if the active tab changes during capture", async () => {
    let finishCapture!: (value: unknown) => void;
    captureContent.mockImplementationOnce(() => new Promise(resolve => { finishCapture = resolve; }));
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } })
      .mockResolvedValue({ ok: true, result: "not-saved" });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    query.mockResolvedValue([{ id: 8, title: "Second Story", url: "https://example.com/second" }]);
    await act(async () => { activatedListeners.forEach(listener => listener()); });
    await screen.findByText("Second Story");
    await act(async () => {
      finishCapture({ ok: true, url: "https://example.com/story", content: "<p>Story</p>" });
    });
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "SAVE_ARTICLE" }));
  });
});

describe("popup reading progress", () => {
  it("shows and updates progress without requiring a click", async () => {
    render(<App />);
    const bar = await screen.findByRole("progressbar", { name: "Reading progress" });
    const marker = bar.querySelector<SVGSVGElement>('svg[aria-hidden="true"]');
    expect(bar.getAttribute("aria-valuenow")).toBe("36");
    expect(marker?.style.left).toBe("36%");
    expect(startProgress).toHaveBeenCalledWith(7, { type: "START_READING_PROGRESS" }, { frameId: 0 });

    const listener = addRuntimeListener.mock.calls[0][0];
    const update = { type: "READING_PROGRESS_UPDATE", url: "https://example.com/story", progress: 58 };
    act(() => { listener(update, { tab: { id: 7 }, frameId: 2 }); });
    expect(bar.getAttribute("aria-valuenow")).toBe("36");
    act(() => { listener(update, { tab: { id: 7 }, frameId: 0 }); });
    expect(bar.getAttribute("aria-valuenow")).toBe("58");
    expect(marker?.style.left).toBe("58%");
  });

  it("ignores a late result from a tab the reader has left", async () => {
    let finishProgress!: (response: unknown) => void;
    startProgress.mockImplementationOnce(() => new Promise(resolve => { finishProgress = resolve; }));
    render(<App />);
    await waitFor(() => expect(startProgress).toHaveBeenCalledTimes(1));
    query.mockResolvedValue([{ id: 8, title: "Second Story", url: "https://example.com/second" }]);
    await act(async () => { activatedListeners.forEach(listener => listener()); });

    const bar = await screen.findByRole("progressbar", { name: "Reading progress" });
    await act(async () => { finishProgress({ ok: true, progress: 90 }); });
    expect(bar.getAttribute("aria-valuenow")).toBe("36");
  });
});
