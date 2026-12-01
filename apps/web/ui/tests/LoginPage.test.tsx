import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextType } from "../src/auth/AuthContext";
import LoginPage from "../src/pages/LoginPage";

vi.mock("../src/auth/connectExtension", () => ({ connectExtension: vi.fn().mockResolvedValue(undefined) }));

function renderLogin(path = "/login", status: AuthContextType["status"] = "unauthenticated") {
  const context: AuthContextType = {
    status,
    user: null,
    login: vi.fn().mockResolvedValue(undefined),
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
  return { ...view, login: context.login };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("LoginPage", () => {
  it("keeps sign-in disabled until the Privacy Policy is accepted", () => {
    renderLogin();
    const signIn = screen.getByRole<HTMLButtonElement>("button", { name: "Sign in" });
    expect(signIn.disabled).toBe(true);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(signIn.disabled).toBe(false);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(signIn.disabled).toBe(true);
  });

  it("uses email and password and shows an existing sign-in error", async () => {
    const { login } = renderLogin();
    vi.mocked(login).mockRejectedValueOnce(new Error("Invalid email or password"));
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "reader@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "reader-password" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: "reader@example.com", password: "reader-password" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Invalid email or password");
    expect(screen.queryByRole("button", { name: /google|send sign-in link/i })).toBeNull();
  });

  it("links to the Privacy Policy", () => {
    renderLogin();
    expect(screen.getByRole("link", { name: "Privacy Policy" }).getAttribute("href")).toBe("/privacy");
  });

  it("switches between light and dark mode and remembers the choice", () => {
    const { container } = renderLogin();
    const page = container.querySelector(".signin-page")!;
    expect(page.classList.contains("dark")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
    expect(page.classList.contains("dark")).toBe(true);
    expect(screen.getByRole("button", { name: "Switch to light mode" })).toBeTruthy();
    expect(localStorage.getItem("quiescent.appearance")).toBe("dark");

    fireEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
    expect(page.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("quiescent.appearance")).toBe("light");
  });

  it("opens in dark mode when that was the last choice", () => {
    localStorage.setItem("quiescent.appearance", "dark");
    const { container } = renderLogin();
    expect(container.querySelector(".signin-page")!.classList.contains("dark")).toBe(true);
  });

  it("shows the sign-in form to a signed-out user who came from the extension", () => {
    renderLogin(`/login?extensionId=${"a".repeat(32)}`);
    expect(screen.getByRole("heading", { name: "Welcome to Quiescent." })).toBeTruthy();
  });
});
