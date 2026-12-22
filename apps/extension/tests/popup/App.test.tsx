import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../src/popup/App";

const sendMessage = vi.fn();
const query = vi.fn();
const captureContent = vi.fn();
const executeScript = vi.fn();
const startProgress = vi.fn();
const checkReaderable = vi.fn();
const activatedListeners = new Set<() => void>();
beforeEach(() => {
  sendMessage.mockReset();
  query.mockReset();
  activatedListeners.clear();
  executeScript.mockReset().mockResolvedValue([]);
  startProgress.mockReset().mockResolvedValue({ ok: true, progress: 36 });
  checkReaderable.mockReset().mockResolvedValue({ ok: true, readerable: true });
  captureContent.mockReset().mockResolvedValue({ ok: true, url: "https://example.com/story#section", content: "<article><h1>Story</h1></article>" });
  sendMessage.mockResolvedValue({ ok: true, result: { authenticated: false } });
  query.mockResolvedValue([{ id: 7, title: "Story", url: "https://example.com/story" }]);
  vi.stubGlobal("chrome", {
    runtime: {
      id: "abcdefghijklmnopabcdefghijklmnop",
      sendMessage,
    },
    scripting: { executeScript },
    tabs: {
      query,
      sendMessage: (tabId: number, message: { type: string }, options: unknown) =>
        (message.type === "START_READING_PROGRESS" ? startProgress
          : message.type === "CHECK_READERABLE" ? checkReaderable : captureContent)(tabId, message, options),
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
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } }).mockResolvedValueOnce({ ok: true, result: { status: "saved", id: "r1" } });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    expect(sendMessage).toHaveBeenCalledWith({ type: "CHECK_ARTICLE", url: "https://example.com/story" });
    fireEvent.click(save);
    expect(await screen.findByRole("button", { name: "Read now" })).toBeDefined();
    expect(screen.getByText("Saved what's visible")).toBeDefined();
    expect(captureContent).toHaveBeenCalledWith(7, { type: "GET_ARTICLE_CONTENT" }, { frameId: 0 });
    expect(sendMessage).toHaveBeenCalledWith({ type: "SAVE_ARTICLE", article: { title: "Story", url: "https://example.com/story", content: "<article><h1>Story</h1></article>" } });
  });
  it("shows an existing article before saving", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true, email: "reader@example.com" } }).mockResolvedValueOnce({ ok: true, result: { status: "saved", id: "r1" } });
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<App />);
    expect(await screen.findByText("Already in your library")).toBeDefined();
    expect(screen.getByText("Signed in as reader@example.com")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Read now" }));
    expect(open).toHaveBeenCalledWith("http://localhost:5173/library/read/r1", "_blank");
    fireEvent.click(screen.getByRole("button", { name: "Open library" }));
    expect(open).toHaveBeenCalledWith("http://localhost:5173/library", "_blank");
    expect(captureContent).not.toHaveBeenCalled();
  });
  it.each([undefined, { ok: true, url: "https://example.com/other", content: "<p>Other page</p>" }])("does not save when content is unavailable or belongs to another page", async (response) => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } });
    captureContent.mockResolvedValue(response);
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    await screen.findByRole("alert");
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "SAVE_ARTICLE" }));
  });
  it("does not save if the content script cannot be reached", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } });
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
      .mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } })
      .mockResolvedValueOnce({ ok: true, result: { status: "saved", id: "r1" } });
    captureContent.mockRejectedValueOnce(new Error("Could not establish connection. Receiving end does not exist."));
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    expect(await screen.findByRole("button", { name: "Read now" })).toBeDefined();
    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 7, frameIds: [0] },
      files: ["content.js"],
    });
    expect(captureContent).toHaveBeenCalledTimes(2);
  });
  it("handles a duplicate returned when saving", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } }).mockResolvedValueOnce({ ok: true, result: { status: "already-saved", id: "r1" } });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    expect(await screen.findByText("Already in your library")).toBeDefined();
  });
  it("explains when Readability cannot find an article", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } });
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
      .mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } })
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
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } }).mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve; })).mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } });
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    await waitFor(() => expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SAVE_ARTICLE" })));
    query.mockResolvedValue([{ id: 8, title: "Second Story", url: "https://example.com/second" }]);
    const onActivated = (chrome.tabs.onActivated.addListener as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as () => void;
    await act(async () => { onActivated(); });
    await screen.findByText("Second Story");
    await act(async () => { finishSave({ ok: true, result: { status: "saved", id: "r1" } }); });
    expect(screen.queryByRole("button", { name: "Read now" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add to Quiescent" })).toBeDefined();
  });
  it("ignores a lookup response after the active tab changes", async () => {
    let finishLookup!: (value: unknown) => void;
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockImplementationOnce(() => new Promise(resolve => { finishLookup = resolve; })).mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } });
    render(<App />);
    await screen.findByRole("button", { name: "Checking..." });
    query.mockResolvedValue([{ id: 8, title: "Second Story", url: "https://example.com/second" }]);
    const onActivated = (chrome.tabs.onActivated.addListener as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as () => void;
    await act(async () => { onActivated(); });
    await screen.findByText("Second Story");
    await act(async () => { finishLookup({ ok: true, result: { status: "saved", id: "r1" } }); });
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    expect(screen.queryByText("Already in your library")).toBeNull();
  });
  it("discards captured HTML if the active tab changes during capture", async () => {
    let finishCapture!: (value: unknown) => void;
    captureContent.mockImplementationOnce(() => new Promise(resolve => { finishCapture = resolve; }));
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } })
      .mockResolvedValue({ ok: true, result: { status: "not-saved" } });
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

describe("popup page states", () => {
  it("opens the saved article in the reader after saving", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } })
      .mockResolvedValueOnce({ ok: true, result: { status: "not-saved" } })
      .mockResolvedValueOnce({ ok: true, result: { status: "saved", id: "r2" } });
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<App />);
    const save = await screen.findByRole("button", { name: "Add to Quiescent" });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    fireEvent.click(save);
    fireEvent.click(await screen.findByRole("button", { name: "Read now" }));
    expect(open).toHaveBeenCalledWith("http://localhost:5173/library/read/r2", "_blank");
    expect(screen.queryByRole("button", { name: "Open library" })).toBeNull();
  });

  it("offers the library on a page without an article", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValue({ ok: true, result: { status: "not-saved" } });
    checkReaderable.mockResolvedValue({ ok: true, readerable: false });
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<App />);
    expect(await screen.findByText("Can't save this page")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Add to Quiescent" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Library" }));
    expect(open).toHaveBeenCalledWith("http://localhost:5173/library", "_blank");
  });

  it("keeps the save button when the readability check cannot run", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } }).mockResolvedValue({ ok: true, result: { status: "not-saved" } });
    checkReaderable.mockRejectedValue(new Error("No receiver"));
    render(<App />);
    expect(await screen.findByRole("button", { name: "Add to Quiescent" })).toBeDefined();
  });

  it("asks for an article on a browser page", async () => {
    sendMessage.mockResolvedValueOnce({ ok: true, result: { authenticated: true } });
    query.mockResolvedValue([{ id: 9, title: "New Tab", url: "chrome://newtab/" }]);
    render(<App />);
    expect(await screen.findByText("Open an article to save it")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Library" })).toBeNull();
    expect(checkReaderable).not.toHaveBeenCalled();
  });
});

it("shows the article without a reading progress bar or tracking request", async () => {
  render(<App />);
  await screen.findByRole("heading", { name: "Story" });
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.queryByText("Reading progress")).toBeNull();
  expect(startProgress).not.toHaveBeenCalled();
});
