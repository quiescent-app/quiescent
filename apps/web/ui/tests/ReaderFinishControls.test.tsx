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

it("keeps the visible paragraph in place when entering fullscreen and when the browser exits", async () => {
  const root = document.documentElement;
  let fullscreenElement: Element | null = null;
  const fullscreenDescriptor = Object.getOwnPropertyDescriptor(document, "fullscreenElement");
  const requestDescriptor = Object.getOwnPropertyDescriptor(root, "requestFullscreen");
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.spyOn(window, "scrollY", "get").mockReturnValue(300);
  vi.spyOn(root, "scrollHeight", "get").mockReturnValue(1500);
  vi.spyOn(root, "clientHeight", "get").mockReturnValue(500);
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreenElement });
  Object.defineProperty(root, "requestFullscreen", {
    configurable: true,
    value: async () => {
      fullscreenElement = root;
      fireEvent(document, new Event("fullscreenchange"));
    },
  });

  try {
    const router = createMemoryRouter([{ path: "/library/read/:articleId", element: <ReaderPage /> }], {
      initialEntries: ["/library/read/article"],
    });
    render(<RouterProvider router={router} />);
    const paragraph = screen.getByText("Article text");
    const heading = screen.getByRole("heading", { name: "Saved article" });
    const bar = screen.getByRole("progressbar", { name: "Reading progress" });
    vi.spyOn(heading, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -20, 300, 20));
    vi.spyOn(paragraph, "getBoundingClientRect").mockImplementation(() =>
      new DOMRect(0, fullscreenElement ? 100 : 140, 300, 40));
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 30));

    fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
    expect(await screen.findByRole("button", { name: "Exit fullscreen" })).toBeInTheDocument();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 260);

    fullscreenElement = null;
    fireEvent(document, new Event("fullscreenchange"));
    expect(screen.getByRole("button", { name: "Enter fullscreen" })).toHaveFocus();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 340);
  } finally {
    cleanup();
    if (fullscreenDescriptor) Object.defineProperty(document, "fullscreenElement", fullscreenDescriptor);
    else Reflect.deleteProperty(document, "fullscreenElement");
    if (requestDescriptor) Object.defineProperty(root, "requestFullscreen", requestDescriptor);
    else Reflect.deleteProperty(root, "requestFullscreen");
  }
});
