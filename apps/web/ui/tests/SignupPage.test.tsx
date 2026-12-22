import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextType } from "../src/auth/AuthContext";
import SignupPage from "../src/pages/SignupPage";

function renderSignup(path = "/signup") {
  const signUp = vi.fn().mockResolvedValue(undefined);
  const context: AuthContextType = {
    status: "unauthenticated",
    user: null,
    login: vi.fn().mockResolvedValue(undefined),
    signUp,
    logout: vi.fn().mockResolvedValue(undefined),
    updateProfile: vi.fn().mockResolvedValue(undefined),
  };
  const view = render(
    <AuthContext.Provider value={context}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/library" element={<p>Library</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  return { ...view, signUp };
}

function createAccountButton() {
  return screen.getByRole("button", { name: "Create account" }) as HTMLButtonElement;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("SignupPage", () => {
  it("keeps account creation disabled until the Privacy Policy is accepted", () => {
    renderSignup();
    expect(createAccountButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(createAccountButton().disabled).toBe(false);
  });

  it("creates the account and opens the library", async () => {
    const { signUp } = renderSignup();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "reader@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(createAccountButton());

    await waitFor(() => expect(signUp).toHaveBeenCalledWith({ email: "reader@example.com", password: "password123" }));
    expect(await screen.findByText("Library")).toBeTruthy();
  });

  it("opens the Privacy Policy in a new tab so the form is kept", () => {
    renderSignup(`/signup?extensionId=${"a".repeat(32)}`);
    const link = screen.getByRole("link", { name: "Privacy Policy" });
    expect(link.getAttribute("href")).toBe("/privacy");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("keeps the extension ID on the way back to sign in", () => {
    renderSignup(`/signup?extensionId=${"a".repeat(32)}`);
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href"))
      .toBe(`/login?extensionId=${"a".repeat(32)}`);
  });

  it("marks Create account as the current page", () => {
    renderSignup();
    expect(screen.getByRole("link", { name: "Create account" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("aria-current")).toBeNull();
  });
});
