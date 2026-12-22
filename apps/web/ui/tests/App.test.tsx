import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useReaderSession } from "../src/hooks/useReaderSession";
import { listLibraryItems, setLibraryItemStatus } from "../src/service/library.service";
import { notifyReadingHistoryChanged } from "../src/utils/readingHistoryEvents";
import routes from "../src/App";
import AuthProvider from "../src/auth/AuthProvider";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { login, refreshSession } from "../src/service/auth.service";

vi.mock("../src/auth/authEvents", () => ({
  subscribeToAuthLoss: vi.fn(() => () => undefined),
}));

vi.mock("../src/auth/tokenStore", () => ({
  clearAccessToken: vi.fn(),
}));

vi.mock("../src/service/auth.service", () => ({
  refreshSession: vi.fn(),
  login: vi.fn(),
  signUp: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("../src/hooks/useReaderSession", () => ({
  useReaderSession: vi.fn(() => ({ result: null, finishVisitRef: { current: null } })),
}));

vi.mock("../src/hooks/useReaderAnnotations", () => ({ useReaderAnnotations: vi.fn().mockReturnValue({ annotations: [] }) }));
vi.mock("../src/hooks/useReadingProgress", () => ({ useReadingProgress: () => ({ saveError: null }) }));
vi.mock("../src/service/library.service", () => ({
  listLibraryItems: vi.fn(async () => []),
  setLibraryItemStatus: vi.fn(),
}));
vi.mock("../src/service/folders.service", () => ({ folderService: { list: async () => [] } }));
vi.mock("../src/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

const session = {
  accessToken: "test-token",
  user: {
    id: "reader",
    email: "reader@example.com",
    displayName: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
};

function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthProvider>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </AuthProvider>,
  );
  return router;
}

beforeEach(() => {
  vi.mocked(refreshSession).mockResolvedValue(null);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("App routes", () => {
  it("shows the landing page to guests after restoring the session", async () => {
    renderApp("/");
    expect(screen.getByRole("status")).toHaveTextContent("A little walk while we get ready…");
    expect(await screen.findByRole("heading", { name: "Read deeply in a noisy world.", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    for (const link of screen.getAllByRole("link", { name: "Get started" })) {
      expect(link).toHaveAttribute("href", "/login");
    }
  });

  it("shares the library request with Most recent read and refreshes on history changes", async () => {
    vi.mocked(refreshSession).mockResolvedValue(session);
    const reading = {
      title: "Article", domain: "example.com", type: "article", state: "reading",
      createdAt: "2026-01-01", readingProgress: 10,
    } as const;
    vi.mocked(listLibraryItems).mockClear().mockResolvedValueOnce([
      { ...reading, id: "older", lastOpenedAt: "2026-01-01" },
      { ...reading, id: "latest", lastOpenedAt: "2026-01-02" },
    ]);
    renderApp("/library");
    const link = await screen.findByRole("link", { name: "Most recent read" });
    expect(link).toHaveAttribute("href", "/library/read/latest");
    expect(listLibraryItems).toHaveBeenCalledTimes(1);
    notifyReadingHistoryChanged();
    await waitFor(() => expect(screen.queryByRole("link", { name: "Most recent read" })).toBeNull());
    expect(listLibraryItems).toHaveBeenCalledTimes(2);
  });

  it("collapses to library and folder icons in the reader and restores the sidebar on return", async () => {
    vi.mocked(refreshSession).mockResolvedValue(session);
    vi.mocked(listLibraryItems).mockResolvedValue([{
      title: "Article", domain: "example.com", type: "article", state: "reading",
      id: "latest", createdAt: "2026-01-01", lastOpenedAt: "2026-01-02", readingProgress: 10,
    }]);
    renderApp("/library");
    const library = await screen.findByRole("link", { name: "Library" });
    fireEvent.click(await screen.findByRole("link", { name: "Most recent read" }));
    await screen.findByText("Opening article…");
    expect(library).not.toHaveAttribute("aria-current");
    expect(library).not.toHaveAttribute("data-active");
    expect(library.querySelector("svg")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Most recent read" })).toBeNull();
    expect(screen.getByRole("link", { name: "Unfiled" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(screen.getByRole("link", { name: "Most recent read" })).toHaveAttribute("aria-current", "page");
    expect(library).not.toHaveAttribute("data-active");
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    fireEvent.click(library);
    await screen.findByRole("button", { name: "Collapse sidebar" });
    expect(library).toHaveAttribute("aria-current", "page");
  });

  it("returns to the missing article after switching accounts", async () => {
    vi.mocked(refreshSession).mockResolvedValue(session);
    vi.mocked(login).mockResolvedValue({ ...session, user: { ...session.user, id: "owner" } });
    vi.mocked(useReaderSession).mockReturnValue({
      result: { error: "This article isn’t in your current library.", notFound: true },
      retry: vi.fn(), finishVisitRef: { current: null },
    });
    const router = renderApp("/library/read/article");
    fireEvent.click(await screen.findByRole("button", { name: "Switch account" }));
    const email = await screen.findByLabelText(/email/i);
    fireEvent.change(email, { target: { value: "owner@example.com" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "password" } });
    fireEvent.submit(email.closest("form")!);
    await waitFor(() => expect(router.state.location.pathname).toBe("/library/read/article"));
    expect(useReaderSession).toHaveBeenCalledWith("owner", "article");
    vi.mocked(useReaderSession).mockReset();
  });

  it("opens notes on demand and keeps the reader controls accessible", async () => {
    vi.mocked(refreshSession).mockResolvedValue(session);
    vi.mocked(useReaderSession).mockReturnValue({
      result: {
        id: "visit", progress: 0, progressRevision: 0, scrollOffset: null,
        resource: {
          id: "article", title: "The Quiet Math of Compounding", sourceType: "url",
          sourceDomain: "example.com", status: "reading", content: "<p>Interest on interest.</p>",
        },
      },
      retry: vi.fn(), finishVisitRef: { current: null },
    });
    vi.mocked(setLibraryItemStatus).mockResolvedValue("finished");
    renderApp("/library/read/article");
    const pen = await screen.findByRole("button", { name: "Open highlights and notes" });
    expect(screen.queryByRole("complementary", { name: "Highlights and notes" })).toBeNull();
    fireEvent.click(pen);
    expect(screen.getByText("0 highlights · 0 notes")).toBeVisible();
    expect(screen.getByText(/Select any text to highlight it/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close highlights and notes" }));
    expect(screen.getByRole("button", { name: "Open highlights and notes" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Mark as finished" }));
    expect(await screen.findByRole("button", { name: "Finished" })).toHaveAttribute("aria-pressed", "true");
    expect(setLibraryItemStatus).toHaveBeenCalledWith("article", "finished");
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit full screen" }));
    expect(screen.getByRole("button", { name: "Full screen" })).toHaveAttribute("aria-pressed", "false");
    vi.mocked(useReaderSession).mockReset();
  });

  it("redirects signed-in visitors from home to Library", async () => {
    vi.mocked(refreshSession).mockResolvedValue(session);
    const router = renderApp("/");
    expect(await screen.findByRole("heading", { name: "Library", level: 1 })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/library");
  });
});
