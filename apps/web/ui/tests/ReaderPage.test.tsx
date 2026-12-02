import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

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

function renderReader() {
  return render(
    <MemoryRouter initialEntries={["/library/read/resource"]}>
      <Routes><Route path="/library/read/:articleId" element={<ReaderPage />} /></Routes>
    </MemoryRouter>,
  );
}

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

it("restores the saved offset and automatically saves the latest scroll position", async () => {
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
    method: "POST", signal: expect.any(AbortSignal),
  });
  expect(screen.queryByRole("button", { name: "Save position" })).toBeNull();
  scroll(150);
  await act(() => vi.advanceTimersByTimeAsync(750));
  expect(apiRequest).toHaveBeenCalledTimes(2);
  scroll(280);
  scroll(360);
  expect(apiRequest).toHaveBeenCalledTimes(2);
  await act(() => vi.advanceTimersByTimeAsync(750));
  expect(screen.getByText("36% saved")).toBeVisible();
  expect(apiRequest).toHaveBeenCalledWith("reader/sessions/session/progress", expect.objectContaining({
    method: "PATCH", body: JSON.stringify({ progress: 36, scrollOffset: 360, pageNumber: null, revision: 2 }),
  }));
});

it("flushes the latest pending position on exit using the revision returned by an in-flight save", async () => {
  const { scroll } = mockScroll();
  const firstSave = { id: "session", progress: 36, progressRevision: 3, scrollOffset: 360 };
  const { promise, resolve } = Promise.withResolvers<typeof firstSave>();
  vi.mocked(apiRequest)
    .mockResolvedValueOnce(resource)
    .mockResolvedValueOnce(checkpoint)
    .mockReturnValueOnce(promise)
    .mockResolvedValueOnce({ id: "session", progress: 68, progressRevision: 4, scrollOffset: 680 });
  const { unmount } = renderReader();
  await screen.findByRole("heading", { name: "Saved article" });
  vi.useFakeTimers();

  scroll(360);
  await act(() => vi.advanceTimersByTimeAsync(750));
  scroll(680);
  fireEvent(window, new Event("pagehide"));
  unmount();
  expect(apiRequest).toHaveBeenCalledTimes(3);

  await act(async () => { resolve(firstSave); });
  expect(apiRequest).toHaveBeenCalledTimes(4);
  expect(apiRequest).toHaveBeenLastCalledWith("reader/sessions/session/progress", expect.objectContaining({
    method: "PATCH", keepalive: true, body: JSON.stringify({ progress: 68, scrollOffset: 680, pageNumber: null, revision: 3 }),
  }));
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
  const message = "This saved item doesn’t have a text copy to read here.";
  vi.mocked(apiRequest).mockResolvedValueOnce({ ...resource, content: null });
  renderReader();

  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(apiRequest).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
  expect(screen.queryByRole("button", { name: "Save position" })).toBeNull();
});
