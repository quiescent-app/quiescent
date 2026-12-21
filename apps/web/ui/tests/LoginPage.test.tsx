import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextType } from "../src/auth/AuthContext";
import LoginPage from "../src/pages/LoginPage";

function renderLogin(path = "/login") {
  const login = vi.fn().mockResolvedValue(undefined);
  const context: AuthContextType = {
    status: "unauthenticated",
    user: null,
    login,
    signUp: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    updateProfile: vi.fn().mockResolvedValue(undefined),
  };
  const view = render(
    <AuthContext.Provider value={context}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  return { ...view, login };
}

function signInButton() {
  return screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement;
}

function fillCredentials() {
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "reader@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("LoginPage", () => {
  it("signs in with the email and password", async () => {
    const { login } = renderLogin();
    fillCredentials();
    fireEvent.click(signInButton());

    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: "reader@example.com", password: "password123" }));
  });

  it("shows why sign-in failed and lets the reader try again", async () => {
    const { login } = renderLogin();
    login.mockRejectedValueOnce(new Error("Invalid email or password"));
    fillCredentials();
    fireEvent.click(signInButton());

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid email or password");
    expect(signInButton().disabled).toBe(false);
  });

  it("switches between light and dark mode and remembers the choice", () => {
    const { container } = renderLogin();
    const page = container.querySelector(".signin-page")!;
    expect(page.classList.contains("dark")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
    expect(page.classList.contains("dark")).toBe(true);
    expect(screen.getByRole("button", { name: "Switch to light mode" })).toBeTruthy();
    expect(localStorage.getItem("quiescent-landing-theme")).toBe("dark");

    fireEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
    expect(page.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("quiescent-landing-theme")).toBe("light");
  });

  it("opens in dark mode when that was the last choice", () => {
    localStorage.setItem("quiescent-landing-theme", "dark");
    const { container } = renderLogin();
    expect(container.querySelector(".signin-page")!.classList.contains("dark")).toBe(true);
  });

  it("shows and hides the password with the eye button", () => {
    renderLogin();
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    fireEvent.change(password, { target: { value: "password123" } });
    expect(password.type).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password.type).toBe("text");
    expect(password.value).toBe("password123");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password.type).toBe("password");
  });

  it("keeps the extension handoff on both signup links and opens privacy separately", () => {
    renderLogin("/login?extensionId=reader");
    for (const name of ["Create account", "Create an account"]) {
      expect(screen.getByRole("link", { name }).getAttribute("href")).toBe("/signup?extensionId=reader");
    }
    const privacy = screen.getByRole("link", { name: "Privacy Policy" });
    expect(privacy.getAttribute("href")).toBe("/privacy");
    expect(privacy.getAttribute("target")).toBe("_blank");
  });

  it("marks Sign in as the current page and switches to account creation", () => {
    renderLogin();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("aria-current")).toBe("page");
    const createAccount = screen.getByRole("link", { name: "Create account" });
    expect(createAccount.getAttribute("aria-current")).toBeNull();
    expect(createAccount.getAttribute("href")).toBe("/signup");
  });
});
