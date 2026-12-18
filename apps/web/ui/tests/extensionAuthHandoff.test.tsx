import "@testing-library/jest-dom/vitest";

import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import routes from "../src/App";
import AuthProvider from "../src/auth/AuthProvider";
import { connectExtension } from "../src/auth/connectExtension";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { login, refreshSession, signUp } from "../src/service/auth.service";
import { listLibraryItems } from "../src/service/library.service";
import type { AuthSession } from "../src/types/auth";

vi.mock("../src/auth/connectExtension", () => ({ connectExtension: vi.fn() }));
vi.mock("../src/service/auth.service", () => ({
  refreshSession: vi.fn(),
  login: vi.fn(),
  signUp: vi.fn(),
}));
vi.mock("../src/service/folders.service", () => ({ folderService: { list: async () => [] } }));
vi.mock("../src/service/library.service", () => ({ listLibraryItems: vi.fn() }));
vi.mock("../src/hooks/use-mobile", () => ({ useIsMobile: () => false }));

const extensionId = "a".repeat(32);
const loginPath = `/login?extensionId=${extensionId}`;
const session: AuthSession = {
  accessToken: "test-token",
  user: {
    id: "reader",
    email: "reader@example.com",
    displayName: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
};

function renderAuth(initialEntries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries });
  render(
    <StrictMode>
      <AuthProvider>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </AuthProvider>
    </StrictMode>,
  );
  return router;
}

beforeEach(() => {
  vi.mocked(refreshSession).mockResolvedValue(null);
  vi.mocked(connectExtension).mockResolvedValue(undefined);
  vi.mocked(login).mockResolvedValue(session);
  vi.mocked(signUp).mockResolvedValue(session);
  vi.mocked(listLibraryItems).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

describe("extension auth handoff", () => {
  it("preserves the extension ID between login and signup", async () => {
    renderAuth([loginPath]);
    expect(await screen.findByRole("link", { name: "Create account" }))
      .toHaveAttribute("href", `/signup?extensionId=${extensionId}`);
  });

  it("keeps one loader mounted through acknowledgment and the final walk before replacing the login entry", async () => {
    const restoration = Promise.withResolvers<AuthSession>();
    const acknowledgment = Promise.withResolvers<void>();
    const finalWalk = Promise.withResolvers<void>();
    const animate = vi.fn<(keyframes: Keyframe[]) => unknown>(() => ({
      finished: finalWalk.promise,
      cancel: vi.fn(),
    }));
    const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");
    Object.defineProperty(Element.prototype, "animate", { configurable: true, value: animate });
    onTestFinished(() => {
      if (originalAnimate) Object.defineProperty(Element.prototype, "animate", originalAnimate);
      else Reflect.deleteProperty(Element.prototype, "animate");
    });
    vi.mocked(refreshSession).mockReturnValue(restoration.promise);
    vi.mocked(connectExtension).mockReturnValue(acknowledgment.promise);
    localStorage.setItem("quiescent-landing-theme", "dark");

    const router = renderAuth(["/privacy", loginPath]);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("A little walk while we get ready…");
    expect(screen.getByRole("main")).toHaveClass("dark");
    expect(screen.getByRole("main").querySelector("img")).toHaveAttribute("src", expect.stringContaining("quiescent-128.png"));
    expect(connectExtension).not.toHaveBeenCalled();

    await act(async () => restoration.resolve(session));

    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent("Connecting your extension…");
    expect(connectExtension).toHaveBeenCalledExactlyOnceWith(extensionId);
    expect(router.state.location.pathname).toBe("/login");
    expect(screen.queryByLabelText("Email address")).not.toBeInTheDocument();
    expect(screen.queryByText("Extension connected")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Go to your library" })).not.toBeInTheDocument();
    expect(animate).not.toHaveBeenCalled();

    await act(async () => acknowledgment.resolve());

    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]?.[0]).toContainEqual({ transform: "translateX(100%)" });
    expect(screen.getByRole("status")).toBe(status);
    expect(router.state.location.pathname).toBe("/login");

    await act(async () => finalWalk.resolve());

    expect(await screen.findByRole("heading", { name: "Library", level: 1 })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/library");
    expect(router.state.location.search).toBe("");
    expect(status).not.toBeInTheDocument();

    await act(async () => router.navigate(-1));

    expect(router.state.location.pathname).toBe("/privacy");
    expect(connectExtension).toHaveBeenCalledTimes(1);
  });

  it.each([
    { page: "login", button: "Sign in", submit: login },
    { page: "signup", button: "Create account", submit: signUp },
  ])("shows the $page form for a signed-out reader before connecting", async ({ page, button, submit }) => {
    const acknowledgment = Promise.withResolvers<void>();
    vi.mocked(connectExtension).mockReturnValue(acknowledgment.promise);
    const router = renderAuth([`/${page}?extensionId=${extensionId}`]);

    const email = await screen.findByLabelText("Email address");
    expect(connectExtension).not.toHaveBeenCalled();
    // Only sign-up asks for Privacy Policy consent before submitting
    if (page === "signup") fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(email, { target: { value: session.user.email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: button }));

    expect(await screen.findByText("Connecting your extension…")).toBeInTheDocument();
    expect(submit).toHaveBeenCalledExactlyOnceWith({ email: session.user.email, password: "password123" });
    expect(connectExtension).toHaveBeenCalledExactlyOnceWith(extensionId);
    expect(router.state.location.pathname).toBe(`/${page}`);

    await act(async () => acknowledgment.resolve());

    expect(await screen.findByRole("heading", { name: "Library", level: 1 })).toBeInTheDocument();
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("offers a retry after a failure and opens Library after the retry is acknowledged", async () => {
    const acknowledgment = Promise.withResolvers<void>();
    vi.mocked(refreshSession).mockResolvedValue(session);
    vi.mocked(connectExtension)
      .mockRejectedValueOnce(new Error("Could not connect"))
      .mockReturnValueOnce(acknowledgment.promise);
    const router = renderAuth([loginPath]);

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t connect the extension");
    expect(router.state.location.pathname).toBe("/login");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Connecting your extension…")).toBeInTheDocument();
    expect(connectExtension).toHaveBeenCalledTimes(2);
    expect(connectExtension).toHaveBeenLastCalledWith(extensionId);
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();

    await act(async () => acknowledgment.resolve());

    expect(await screen.findByRole("heading", { name: "Library", level: 1 })).toBeInTheDocument();
  });

  it("stays on the new route if Chrome acknowledges after the reader leaves", async () => {
    const acknowledgment = Promise.withResolvers<void>();
    vi.mocked(refreshSession).mockResolvedValue(session);
    vi.mocked(connectExtension).mockReturnValue(acknowledgment.promise);
    const router = renderAuth([loginPath]);

    expect(await screen.findByText("Connecting your extension…")).toBeInTheDocument();
    await act(async () => router.navigate("/privacy"));
    await act(async () => acknowledgment.resolve());

    expect(router.state.location.pathname).toBe("/privacy");
  });

  it("returns an ordinary sign-in to the original protected URL", async () => {
    const router = renderAuth(["/library?status=in_progress"]);

    expect(screen.getByRole("status")).toHaveTextContent("A little walk while we get ready…");
    const email = await screen.findByLabelText("Email address");
    fireEvent.change(email, { target: { value: session.user.email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Library", level: 1 })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/library");
    expect(router.state.location.search).toBe("?status=in_progress");
    expect(connectExtension).not.toHaveBeenCalled();
  });
});
