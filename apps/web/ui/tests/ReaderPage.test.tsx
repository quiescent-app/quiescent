import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { apiRequest } from "../src/api/apiClient";
import ReaderPage from "../src/pages/ReaderPage";

vi.mock("../src/api/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/api/apiClient")>()),
  apiRequest: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.mocked(apiRequest).mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const checkpoint = { id: "session", progress: 24, progressRevision: 2, scrollOffset: 150 };
const resource = {
  id: "resource", title: "Saved article", sourceDomain: "example.com", sourceType: "url",
  content: "First paragraph.\n\n<script>Plain text</script>",
};

function renderReader(reactStrictMode = false) {
  const router = createMemoryRouter([
    { path: "/library/read/:articleId", element: <ReaderPage /> },
    { path: "/library", element: <h1>Library page</h1> },
  ], { initialEntries: ["/library/read/resource"] });
  return render(<RouterProvider router={router} />, { reactStrictMode });
}

beforeEach(() => {
  vi.mocked(apiRequest).mockResolvedValue(checkpoint);
});

function mockScroll() {
  let offset = 0;
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => offset);
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(1500);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(500);
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation((_x, y) => { offset = y; });
  return {
    scrollTo,
    scroll(y: number) {
      offset = y;
      fireEvent.scroll(window);
    },
  };
}

it("restores the saved offset and batches scroll changes into a save after 15 seconds", async () => {
  const { scroll, scrollTo } = mockScroll();
  vi.mocked(apiRequest)
    .mockResolvedValueOnce(resource)
    .mockResolvedValueOnce(checkpoint)
    .mockResolvedValueOnce({ id: "session", progress: 36, progressRevision: 3, scrollOffset: 360 });
  renderReader();

  expect(await screen.findByRole("heading", { name: "Saved article" })).toBeVisible();
  vi.useFakeTimers();
  expect(screen.getByText("<script>Plain text</script>")).toBeVisible();
  expect(document.querySelector("article script")).toBeNull();
  expect(scrollTo).toHaveBeenCalledWith(0, 150);
  expect(apiRequest).toHaveBeenNthCalledWith(1, "reader/resources/resource", { signal: expect.any(AbortSignal) });
  expect(apiRequest).toHaveBeenNthCalledWith(2, "reader/resources/resource/resume", {
    method: "POST",
  });
  expect(screen.queryByRole("button", { name: "Save position" })).toBeNull();
  scroll(150);
  await act(() => vi.advanceTimersByTimeAsync(15_000));
  expect(apiRequest).toHaveBeenCalledTimes(2);
  scroll(280);
  await act(() => vi.advanceTimersByTimeAsync(14_999));
  scroll(360);
  expect(apiRequest).toHaveBeenCalledTimes(2);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(apiRequest).toHaveBeenCalledTimes(3);
  expect(screen.getByText("36% saved")).toBeVisible();
  expect(apiRequest).toHaveBeenCalledWith("reader/sessions/session/progress", expect.objectContaining({
    method: "PATCH", body: JSON.stringify({ progress: 36, scrollOffset: 360, pageNumber: null, revision: 2 }),
  }));
});

it("renders sanitized formatting and preserves captions when publisher images fail", async () => {
  const { scrollTo } = mockScroll();
  vi.mocked(apiRequest).mockResolvedValueOnce({
    ...resource,
    contentFormat: "html",
    content: '<h2>Section heading</h2><p>Some <strong>formatted</strong> text. ' +
      '<a href="https://example.com/more">Read more</a><a href="javascript:void(0)">Unsafe link</a></p>' +
      '<figure><img src="https://example.com/bird.png" alt="A bird" width="640" height="360" onerror="discard">' +
      '<figcaption>A bird in flight</figcaption></figure>' +
      '<figure><img src="https://example.com/missing.png"><figcaption>A second caption</figcaption></figure>' +
      '<style>body { display: none }</style><script>discard</script><iframe src="https://example.com"></iframe>',
  });
  renderReader();

  expect(await screen.findByRole("heading", { name: "Section heading" })).toBeVisible();
  expect(screen.getByText("formatted").tagName).toBe("STRONG");
  expect(screen.getByRole("link", { name: "Read more" })).toHaveAttribute("href", "https://example.com/more");
  expect(screen.getByText("Unsafe link")).not.toHaveAttribute("href");
  expect(document.querySelector("article script, article style, article iframe, article [onerror]")).toBeNull();

  const image = screen.getByRole("img", { name: "A bird" });
  expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
  expect(image).toHaveAttribute("loading", "lazy");
  expect(image.parentElement?.style.aspectRatio).toBe("640 / 360");
  expect(scrollTo).toHaveBeenCalledWith(0, 150);
  fireEvent.error(image);
  fireEvent.error(document.querySelector('img[src="https://example.com/missing.png"]')!);
  expect(screen.getByText("A bird")).toBeVisible();
  expect(screen.getByText("Image unavailable")).toBeVisible();
  expect(screen.getByText("A bird in flight")).toBeVisible();
  expect(screen.getByText("A second caption")).toBeVisible();
});

it("sends the last recorded position and ends the visit on pagehide while an autosave is in flight", async () => {
  const { scroll } = mockScroll();
  const firstSave = { id: "session", progress: 36, progressRevision: 3, scrollOffset: 360 };
  const { promise, resolve } = Promise.withResolvers<typeof firstSave>();
  vi.mocked(apiRequest)
    .mockResolvedValueOnce(resource)
    .mockResolvedValueOnce(checkpoint)
    .mockReturnValueOnce(promise)
    .mockResolvedValueOnce({ id: "session", progress: 68, progressRevision: 4, scrollOffset: 680, endedAt: "2026-01-01" });
  const { unmount } = renderReader();
  await screen.findByRole("heading", { name: "Saved article" });
  vi.useFakeTimers();

  scroll(360);
  await act(() => vi.advanceTimersByTimeAsync(15_000));
  scroll(680);
  fireEvent(window, new Event("pagehide"));
  unmount();
  expect(apiRequest).toHaveBeenCalledTimes(4);
  expect(apiRequest).toHaveBeenLastCalledWith("reader/sessions/session/progress", expect.objectContaining({
    method: "PATCH", keepalive: true, body: JSON.stringify({ progress: 68, scrollOffset: 680, pageNumber: null, revision: 2, end: true }),
  }));

  await act(async () => { resolve(firstSave); });
  expect(apiRequest).toHaveBeenCalledTimes(4);
});

it("saves the final position and ends the session before returning to the Library", async () => {
  const { scroll } = mockScroll();
  const expected = { progress: 43, scrollOffset: 430 };
  const { promise, resolve } = Promise.withResolvers<typeof checkpoint>();
  vi.mocked(apiRequest).mockResolvedValueOnce(resource).mockResolvedValueOnce(checkpoint).mockReturnValueOnce(promise);
  renderReader();
  await screen.findByRole("heading", { name: "Saved article" });

  scroll(expected.scrollOffset);
  fireEvent.click(screen.getByRole("link", { name: "Library" }));

  await waitFor(() => expect(apiRequest).toHaveBeenCalledTimes(3));
  expect(apiRequest).toHaveBeenLastCalledWith("reader/sessions/session/progress", expect.objectContaining({
    method: "PATCH", keepalive: true, body: JSON.stringify({ ...expected, pageNumber: null, revision: 2, end: true }),
  }));
  expect(screen.getByRole("heading", { name: "Saved article" })).toBeVisible();

  await act(async () => resolve({ ...checkpoint, ...expected, progressRevision: 3 }));
  expect(await screen.findByRole("heading", { name: "Library page" })).toBeVisible();
  expect(apiRequest).toHaveBeenCalledTimes(3);
});

it("ends a session that finishes opening after the reader has already left", async () => {
  const { promise, resolve } = Promise.withResolvers<typeof checkpoint>();
  vi.mocked(apiRequest).mockResolvedValueOnce(resource).mockReturnValueOnce(promise);
  renderReader();
  await waitFor(() => expect(apiRequest).toHaveBeenCalledTimes(2));

  fireEvent.click(screen.getByRole("link", { name: "Library" }));
  await screen.findByRole("heading", { name: "Library page" });
  await act(async () => resolve(checkpoint));
  expect(apiRequest).toHaveBeenLastCalledWith("reader/sessions/session/progress", expect.objectContaining({
    method: "PATCH", keepalive: true, body: JSON.stringify({ progress: 24, scrollOffset: 150, pageNumber: null, revision: 2, end: true }),
  }));
});

it("opens one visit when Strict Mode replays effects", async () => {
  mockScroll();
  vi.mocked(apiRequest).mockImplementation(async (path) => path === "reader/resources/resource" ? resource : checkpoint);
  renderReader(true);
  await screen.findByRole("heading", { name: "Saved article" });

  expect(vi.mocked(apiRequest).mock.calls.filter(([path]) => path.endsWith("/resume"))).toHaveLength(1);
  expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path.endsWith("/progress"))).toBe(false);
});

it("starts a new visit when the browser restores the page after the final save", async () => {
  mockScroll();
  const { promise, resolve } = Promise.withResolvers<typeof checkpoint>();
  vi.mocked(apiRequest)
    .mockResolvedValueOnce(resource)
    .mockResolvedValueOnce(checkpoint)
    .mockReturnValueOnce(promise)
    .mockResolvedValueOnce(resource)
    .mockResolvedValueOnce({ ...checkpoint, id: "next-session", progressRevision: 0 });
  renderReader();
  await screen.findByRole("heading", { name: "Saved article" });

  fireEvent(window, new PageTransitionEvent("pagehide", { persisted: true }));
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  expect(apiRequest).toHaveBeenCalledTimes(3);
  await act(async () => resolve({ ...checkpoint, progressRevision: 3 }));

  await waitFor(() => expect(apiRequest).toHaveBeenCalledTimes(5));
  expect(apiRequest).toHaveBeenLastCalledWith("reader/resources/resource/resume", { method: "POST" });
  expect(await screen.findByRole("heading", { name: "Saved article" })).toBeVisible();
});

it("flushes a pending scroll immediately when the tab is hidden", async () => {
  const { scroll } = mockScroll();
  vi.mocked(apiRequest).mockResolvedValueOnce(resource)
    .mockResolvedValueOnce(checkpoint)
    .mockResolvedValueOnce({ id: "session", progress: 0, progressRevision: 3, scrollOffset: 0 });
  renderReader();
  await screen.findByRole("heading", { name: "Saved article" });
  vi.useFakeTimers();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");

  scroll(0);
  await act(async () => { fireEvent(document, new Event("visibilitychange")); });
  expect(screen.getByText("0% saved")).toBeVisible();
  expect(apiRequest).toHaveBeenLastCalledWith("reader/sessions/session/progress", expect.objectContaining({
    method: "PATCH", keepalive: true, body: JSON.stringify({ progress: 0, scrollOffset: 0, pageNumber: null, revision: 2 }),
  }));
});

it("explains when a saved URL has no text and offers a way back to the Library", async () => {
  const message = "This saved item doesn’t have a saved copy to read here.";
  vi.mocked(apiRequest).mockResolvedValueOnce({ ...resource, content: null });
  renderReader();

  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(apiRequest).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
  expect(screen.queryByRole("button", { name: "Save position" })).toBeNull();
});
