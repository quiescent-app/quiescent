import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  return render(
    <AuthContext.Provider value={context}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

function signInButtons() {
  return [
    screen.getByRole("button", { name: "Continue with Google" }),
    screen.getByRole("button", { name: "Send sign-in link" }),
  ] as HTMLButtonElement[];
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("LoginPage", () => {
  it("keeps sign-in disabled until the Privacy Policy is accepted", () => {
    renderLogin();
    expect(signInButtons().map((button) => button.disabled)).toEqual([true, true]);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(signInButtons().map((button) => button.disabled)).toEqual([false, false]);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(signInButtons().map((button) => button.disabled)).toEqual([true, true]);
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
