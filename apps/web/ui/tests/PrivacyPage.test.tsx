import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextType } from "../src/auth/AuthContext";
import PrivacyPage from "../src/pages/PrivacyPage";

function ShowLocation() {
  const { pathname, search } = useLocation();
  return <p>{pathname + search}</p>;
}

function renderPrivacy(path: string) {
  const context: AuthContextType = {
    status: "unauthenticated",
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
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/login" element={<ShowLocation />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("PrivacyPage", () => {
  it("returns to sign-in with the extension ID it was opened with", () => {
    renderPrivacy(`/privacy?extensionId=${"a".repeat(32)}`);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText(`/login?extensionId=${"a".repeat(32)}`)).toBeTruthy();
  });
});
