import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import PasswordResetPage, {
  ResetPasswordRequestPage,
} from "../src/pages/PasswordResetPage";
import { clearAccessToken, setAccessToken } from "../src/auth/tokenStore";

const { completePasswordReset, requestPasswordReset } = vi.hoisted(() => ({
  completePasswordReset: vi.fn(),
  requestPasswordReset: vi.fn(),
}));

vi.mock("../src/service/auth.service", () => ({
  completePasswordReset,
  requestPasswordReset,
}));

function LocationState() {
  const location = useLocation();
  return <output>{JSON.stringify(location.state)}</output>;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  clearAccessToken();
});

describe("password reset pages", () => {
  it("carries the sign-in email into the reset request and shows the generic confirmation", async () => {
    requestPasswordReset.mockResolvedValue({ message: "Check your email." });
    render(
      <MemoryRouter initialEntries={[{ pathname: "/reset-password", state: { email: "reader@example.com" } }]}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordRequestPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("reader@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() => expect(requestPasswordReset).toHaveBeenCalledWith("reader@example.com"));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Check your email");
  });

  it("shows Try again later when the email limit is reached", async () => {
    requestPasswordReset.mockRejectedValue(new Error("Try again later."));
    render(
      <MemoryRouter initialEntries={["/reset-password"]}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordRequestPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "reader@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Try again later.");
  });

  it("shows the expired screen when a used or expired token is rejected", async () => {
    completePasswordReset.mockRejectedValue(new Error("Reset link is invalid or expired"));
    render(
      <MemoryRouter initialEntries={["/reset-password/confirm?token=reset-token"]}>
        <Routes>
          <Route path="/reset-password/confirm" element={<PasswordResetPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-password" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));

    await waitFor(() => expect(completePasswordReset).toHaveBeenCalledWith("reset-token", "new-password"));
    expect(await screen.findByRole("heading", { name: "Reset link expired" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Send a new link" }).getAttribute("href")).toBe("/reset-password");
  });

  it("returns to sign-in after updating the password without creating a session", async () => {
    completePasswordReset.mockResolvedValue({ email: "reader@example.com" });
    setAccessToken("old-access-token");
    render(
      <MemoryRouter initialEntries={["/reset-password/confirm?token=reset-token"]}>
        <Routes>
          <Route path="/reset-password/confirm" element={<PasswordResetPage />} />
          <Route path="/login" element={<LocationState />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-password" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText('{"email":"reader@example.com","passwordReset":true}')).toBeTruthy();
    expect(localStorage.getItem("quiescent_access_token")).toBeNull();
  });
});
