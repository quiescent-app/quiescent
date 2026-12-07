import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import routes from "../src/App";
import AuthProvider from "../src/auth/AuthProvider";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { refreshSession } from "../src/service/auth.service";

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

vi.mock("../src/auth/authEvents", () => ({
  subscribeToAuthLoss: vi.fn(() => () => undefined),
}));

vi.mock("../src/auth/tokenStore", () => ({
  clearAccessToken: vi.fn(),
}));

vi.mock("../src/service/auth.service", () => ({
  refreshSession: vi.fn().mockResolvedValue(null),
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
});
