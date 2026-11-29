import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import routes from "../src/App";
import { AuthContext, type AuthContextType } from "../src/auth/AuthContext";
import { connectExtension } from "../src/auth/connectExtension";

vi.mock("../src/auth/connectExtension", () => ({ connectExtension: vi.fn() }));

const extensionId = "a".repeat(32);
const credentials = { email: "reader@example.com", password: "password123" };

function renderAuth(path: string, status: AuthContextType["status"] = "unauthenticated") {
  const login = vi.fn().mockResolvedValue(undefined);
  const signUp = vi.fn().mockResolvedValue(undefined);
  const context: AuthContextType = {
    status,
    user: null,
    login,
    signUp,
    logout: vi.fn().mockResolvedValue(undefined),
    updateProfile: vi.fn().mockResolvedValue(undefined),
  };
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const renderSession = (currentStatus: AuthContextType["status"]) => (
    <AuthContext.Provider value={{ ...context, status: currentStatus }}>
      <RouterProvider router={router} />
    </AuthContext.Provider>
  );
  const { rerender } = render(renderSession(status));
  return { login, signUp, authenticate: () => rerender(renderSession("authenticated")) };
}

function fillCredentials() {
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: credentials.email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: credentials.password } });
}

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.mocked(connectExtension).mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("extension auth handoff", () => {
  it("preserves the extension ID between login and signup", () => {
    renderAuth(`/login?extensionId=${extensionId}`);
    expect(screen.getByRole("link", { name: "Create an account" }).getAttribute("href"))
      .toBe(`/signup?extensionId=${extensionId}`);
  });

  it("preserves the extension ID when visiting the privacy policy", () => {
    renderAuth(`/signup?extensionId=${extensionId}`);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", `/login?extensionId=${extensionId}`);
    fireEvent.click(screen.getByRole("link", { name: "Privacy Policy" }));
    const signIn = screen.getByRole("link", { name: "Sign in" });
    expect(signIn).toHaveAttribute("href", `/login?extensionId=${extensionId}`);
    fireEvent.click(signIn);
    expect(screen.getByRole("link", { name: "Create an account" }).getAttribute("href"))
      .toBe(`/signup?extensionId=${extensionId}`);
  });

  it.each(["login", "signup"])("connects after %s", async (page) => {
    const auth = renderAuth(`/${page}?extensionId=${extensionId}`);
    fillCredentials();
    if (page === "signup") {
      fireEvent.click(screen.getByRole("checkbox", { name: /agree to the privacy policy/i }));
    }
    fireEvent.click(screen.getByRole("button", { name: page === "login" ? "Sign in" : "Create account" }));
    await waitFor(() => expect(page === "login" ? auth.login : auth.signUp).toHaveBeenCalledExactlyOnceWith(credentials));

    auth.authenticate();
    await waitFor(() => expect(connectExtension).toHaveBeenCalledWith(extensionId));
    expect(await screen.findByText("Extension connected")).toBeTruthy();
  });

  it("connects an already signed in user", async () => {
    renderAuth(`/login?extensionId=${extensionId}`, "authenticated");
    await waitFor(() => expect(connectExtension).toHaveBeenCalledWith(extensionId));
  });
});

it("requires agreement before a sign-up can submit", async () => {
  const { signUp } = renderAuth("/signup");
  fillCredentials();
  const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Create account" });

  expect(submit).toBeDisabled();
  fireEvent.submit(submit.form!);
  expect(signUp).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("checkbox", { name: /agree to the privacy policy/i }));
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(() => expect(signUp).toHaveBeenCalledExactlyOnceWith(credentials));
});
