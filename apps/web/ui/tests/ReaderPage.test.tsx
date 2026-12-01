import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { ApiError, apiRequest } from "../src/api/apiClient";
import ReaderPage from "../src/pages/ReaderPage";

vi.mock("../src/api/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/api/apiClient")>()),
  apiRequest: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("renders a saved Reader resource as text and saves a reading position", async () => {
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.mocked(apiRequest)
    .mockResolvedValueOnce({
      id: "session", progress: 24, revision: 2, scrollOffset: 150,
      resource: { id: "resource", title: "Saved article", sourceDomain: "example.com", content: "First paragraph.\n\n<script>Plain text</script>" },
    })
    .mockResolvedValueOnce({ id: "session", progress: 100, revision: 3, scrollOffset: 0 });
  render(
    <MemoryRouter initialEntries={["/library/read/resource"]}>
      <Routes><Route path="/library/read/:articleId" element={<ReaderPage />} /></Routes>
    </MemoryRouter>,
  );

  expect(await screen.findByRole("heading", { name: "Saved article" })).toBeVisible();
  expect(screen.getByText("<script>Plain text</script>")).toBeVisible();
  expect(document.querySelector("article script")).toBeNull();
  await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 150));
  expect(apiRequest).toHaveBeenCalledWith("api/reader/sessions", expect.objectContaining({
    method: "POST", body: JSON.stringify({ resourceId: "resource" }),
  }));
  fireEvent.click(screen.getByRole("button", { name: "Save position" }));
  expect(await screen.findByText("100% saved")).toBeVisible();
  expect(apiRequest).toHaveBeenCalledWith("api/reader/sessions/session/progress", expect.objectContaining({
    method: "PATCH", body: JSON.stringify({ progress: 100, scrollOffset: 0, revision: 2 }),
  }));
});

it("explains when a saved URL has no text and offers a way back to the Library", async () => {
  const message = "This saved item doesn’t have a text copy to read here.";
  vi.mocked(apiRequest).mockRejectedValueOnce(new ApiError(message, 409));
  render(
    <MemoryRouter initialEntries={["/library/read/resource"]}>
      <Routes><Route path="/library/read/:articleId" element={<ReaderPage />} /></Routes>
    </MemoryRouter>,
  );

  expect(await screen.findByText(message, { selector: '[role="alert"]' })).toBeVisible();
  expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
  expect(screen.queryByRole("button", { name: "Save position" })).toBeNull();
});
