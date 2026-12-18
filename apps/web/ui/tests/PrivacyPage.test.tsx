import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextType } from "../src/auth/AuthContext";
import PrivacyPage from "../src/pages/PrivacyPage";

function ShowLocation() {
  const { pathname, search } = useLocation();
  return <p>{pathname + search}</p>;
}

function renderPrivacy(path: string, status: AuthContextType["status"] = "unauthenticated") {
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
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/signup" element={<ShowLocation />} />
          <Route path="/library" element={<ShowLocation />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

// MemoryRouter leaves window.history alone, so set its length to choose the button's path
function mockHistoryLength(length: number) {
  vi.spyOn(window.history, "length", "get").mockReturnValue(length);
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("PrivacyPage", () => {
  it("closes the tab the sign-up consent link opened", () => {
    mockHistoryLength(1);
    const close = vi.spyOn(window, "close").mockImplementation(() => {});
    renderPrivacy("/privacy");
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(close).toHaveBeenCalledOnce();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("returns a signed-out reader to sign-up with the extension ID it was opened with", () => {
    mockHistoryLength(2);
    renderPrivacy(`/privacy?extensionId=${"a".repeat(32)}`);
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(screen.getByText(`/signup?extensionId=${"a".repeat(32)}`)).toBeTruthy();
  });

  it("returns a signed-in reader to the library", () => {
    mockHistoryLength(2);
    renderPrivacy("/privacy", "authenticated");
    fireEvent.click(screen.getByRole("button", { name: "Back to library" }));
    expect(screen.getByText("/library")).toBeTruthy();
  });
});
