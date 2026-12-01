import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { apiRequest } from "../src/api/apiClient";
import LibraryPage from "../src/pages/LibraryPage";
import type { LibraryItem } from "../src/types/library";

vi.mock("../src/api/apiClient", () => ({ apiRequest: vi.fn() }));

const article: LibraryItem = {
  id: "article", title: "Saved from the extension", domain: "example.com", type: "article",
  state: "reading", readingProgress: 45, createdAt: "2026-11-01T12:00:00Z",
  lastOpenedAt: "2026-11-02T12:00:00Z",
};

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("shows the reading state, saved progress, and last opened time", async () => {
  vi.mocked(apiRequest).mockResolvedValue([article, {
    ...article, id: "pdf", title: "Waiting for upload", type: "pdf", domain: "Uploaded PDF",
    state: "not_started", readingProgress: 0, lastOpenedAt: null,
  }]);
  render(<MemoryRouter><LibraryPage /></MemoryRouter>);
  expect(screen.getByRole("status")).toHaveTextContent("Loading your library");
  expect(await screen.findByRole("heading", { name: article.title })).toBeVisible();
  expect(screen.getByRole("link", { name: article.title })).toHaveAttribute("href", "/library/read/article");
  expect(screen.getByRole("progressbar", { name: `Reading progress for ${article.title}` })).toHaveAttribute("aria-valuenow", "45");
  expect(within(screen.getByRole("region", { name: "Reading" })).getByRole("link", { name: article.title })).toBeVisible();
  expect(within(screen.getByRole("region", { name: "Read Later" })).getByText("Waiting for upload")).toBeVisible();
  expect(screen.getByText("Last opened").querySelector("time")).toHaveAttribute("datetime", article.lastOpenedAt);
  expect(screen.getByText("PDF unavailable")).toBeVisible();
  expect(within(screen.getByRole("region", { name: "Finished" })).getByText("Nothing finished yet. Finished articles will appear here.")).toBeVisible();
  expect(apiRequest).toHaveBeenCalledWith("reader/library", { signal: expect.any(AbortSignal) });
});

it("groups finished items and supports sorting, filtering, and clearing filters", async () => {
  vi.mocked(apiRequest).mockResolvedValue([
    article,
    { ...article, id: "newer", title: "Newer save", domain: "other.example", createdAt: "2026-11-03T12:00:00Z" },
    { ...article, id: "done", title: "Finished story", state: "finished", readingProgress: 100 },
  ]);
  render(<MemoryRouter><LibraryPage /></MemoryRouter>);
  const reading = within(await screen.findByRole("region", { name: "Reading" }));
  expect(reading.getAllByRole("link")[0]).toHaveTextContent("Newer save");
  expect(within(screen.getByRole("region", { name: "Finished" })).getByRole("link")).toHaveTextContent("Finished story");

  fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "oldest" } });
  expect(reading.getAllByRole("link")[0]).toHaveTextContent(article.title);
  fireEvent.change(screen.getByLabelText("Source"), { target: { value: "other.example" } });
  expect(reading.getAllByRole("link")).toHaveLength(1);
  fireEvent.change(screen.getByLabelText("Type"), { target: { value: "pdf" } });
  expect(screen.getByText("No items match these filters.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByRole("link", { name: article.title })).toBeVisible();
});

it("lets the user retry and shows the empty state when there are no saved items", async () => {
  vi.mocked(apiRequest).mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce([]);
  render(<MemoryRouter><LibraryPage /></MemoryRouter>);
  expect(await screen.findByRole("alert")).toHaveTextContent("Your library couldn’t be loaded");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "Your library is empty" })).toBeVisible();
});
