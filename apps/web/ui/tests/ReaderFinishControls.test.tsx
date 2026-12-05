import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import ReaderPage from "@/pages/ReaderPage";
import { setLibraryItemStatus } from "@/service/library.service";

vi.mock("@/auth/useAuth", () => ({ useAuth: () => ({ user: { id: "reader" } }) }));
vi.mock("@/hooks/useReaderSession", () => {
  const session = {
    id: "session", progress: 0, progressRevision: 0, scrollOffset: 0,
    resource: { id: "article", title: "Saved article", content: "Article text", status: "reading" },
  };
  const finishVisitRef = { current: null };
  return { useReaderSession: () => ({ result: session, finishVisitRef }) };
});
vi.mock("@/service/library.service", () => ({ setLibraryItemStatus: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("shows the end prompt at 100% and only marks Finished after confirmation", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const scrollY = vi.spyOn(window, "scrollY", "get").mockReturnValue(0);
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(1500);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(500);
  vi.mocked(setLibraryItemStatus).mockResolvedValue("finished");
  const router = createMemoryRouter([{ path: "/library/read/:articleId", element: <ReaderPage /> }], {
    initialEntries: ["/library/read/article"],
  });
  render(<RouterProvider router={router} />);

  const bar = screen.getByRole("progressbar", { name: "Reading progress" });
  expect(bar).toHaveAttribute("aria-valuenow", "0");
  expect(screen.queryByRole("group", { name: "Finished?" })).toBeNull();

  scrollY.mockReturnValue(1000);
  fireEvent.scroll(window);
  expect(bar).toHaveAttribute("aria-valuenow", "100");
  expect(screen.getByRole("group", { name: "Finished?" })).toBeVisible();
  expect(setLibraryItemStatus).not.toHaveBeenCalled();

  fireEvent.click(within(screen.getByRole("group", { name: "Finished?" })).getByRole("button", { name: "Mark as finished" }));
  expect(await screen.findByText("Finished", { exact: true })).toBeInTheDocument();
  expect(setLibraryItemStatus).toHaveBeenCalledWith("article", "finished");
  expect(screen.queryByRole("group", { name: "Finished?" })).toBeNull();
});
