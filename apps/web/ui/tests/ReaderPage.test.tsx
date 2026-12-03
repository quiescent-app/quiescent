import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { apiRequest } from "@/api/apiClient";
import ReaderPage from "@/pages/ReaderPage";

vi.mock("@/api/apiClient", () => ({ apiRequest: vi.fn() }));
vi.mock("@/auth/useAuth", () => ({ useAuth: () => ({ user: { id: "reader" } }) }));

const checkpoint = { id: "session", progress: 24, progressRevision: 2, scrollOffset: 150 };
const resource = {
  id: "resource",
  title: "Saved article",
  sourceDomain: "example.com",
  sourceType: "url",
  content: "First paragraph.\n\n<script>Plain text</script>",
};

function renderReader() {
  const router = createMemoryRouter([
    { path: "/library/read/:articleId", element: <ReaderPage /> },
  ], { initialEntries: ["/library/read/resource"] });
  return render(<RouterProvider router={router} />);
}

beforeEach(() => {
  vi.mocked(apiRequest).mockReset().mockResolvedValue(checkpoint);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

it("renders older plain-text saves as text", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.mocked(apiRequest).mockResolvedValueOnce(resource);
  renderReader();

  expect(await screen.findByText("First paragraph.")).toBeVisible();
  expect(screen.getByText("<script>Plain text</script>")).toBeVisible();
  expect(document.querySelector("article script")).toBeNull();
});

it("renders sanitized formatting and preserves captions when publisher images fail", async () => {
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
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
