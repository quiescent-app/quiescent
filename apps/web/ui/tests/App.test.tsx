import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  vi.mocked(login).mockResolvedValue(session);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("App routes", () => {
  it("shows the landing page to guests after restoring the session", async () => {
    renderApp("/");
    expect(screen.getByRole("status")).toHaveTextContent("Restoring your session");
    expect(await screen.findByRole("heading", { name: "Read deeply in a noisy world.", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    for (const link of screen.getAllByRole("link", { name: "Get started" })) {
      expect(link).toHaveAttribute("href", "/login");
    }
  });

  it("redirects signed-in visitors from home to Library", async () => {
    vi.mocked(refreshSession).mockResolvedValue(session);
    const router = renderApp("/");
    expect(await screen.findByRole("heading", { name: "Library", level: 1 })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/library");
  });

  it("returns to the protected URL after signing in without a checkbox", async () => {
    const router = renderApp("/library?source=bookmark#library-title");
    await screen.findByRole("heading", { name: "Welcome to Quiescent", level: 1 });
    expect(router.state.location.pathname).toBe("/signin");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: session.user.email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Library", level: 1 })).toBeInTheDocument();
    expect(router.state.location).toMatchObject({
      pathname: "/library",
      search: "?source=bookmark",
      hash: "#library-title",
    });
  });

  it("opens and closes the landing page policy dialog", async () => {
    renderApp("/");
    fireEvent.click(await screen.findByRole("button", { name: "Privacy Policy" }));
    expect(screen.getByRole("dialog", { name: "Privacy Policy" })).toHaveTextContent("We store a hash of your password.");
    fireEvent.click(screen.getByRole("button", { name: "Close", exact: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("leaves the standalone policy accessible when signed in", async () => {
    vi.mocked(refreshSession).mockResolvedValue(session);
    const router = renderApp("/privacy");
    expect(screen.getByRole("heading", { name: "Privacy Policy", level: 1 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Changes to this policy" }));
    await waitFor(() => expect(router.state.location.hash).toBe("#policy-changes"));
    expect(screen.getByText(/publish the updated policy with a new date/)).toBeInTheDocument();
  });
});
