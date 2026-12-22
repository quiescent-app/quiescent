import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { ForgotPasswordPage, ResetPasswordPage } from "../src/pages/PasswordRecovery";
import { accessToken, setAccessToken } from "../src/auth/tokenStore";

const token = "a".repeat(43);
function renderRecovery(url: string) {
  const router = createMemoryRouter([
    { path: "/forgot-password", element: <ForgotPasswordPage /> },
    { path: "/reset-password", element: <ResetPasswordPage /> },
    { path: "/login", element: <p>Login</p> },
  ], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(() => {
  cleanup();
  setAccessToken(null);
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("requests a link, supports resending and retains extension sign-in context", async () => {
  const fetch = vi.fn().mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  renderRecovery("/forgot-password?extensionId=abc");
  const email = "reader@example.com";
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: email } });
  fireEvent.click(screen.getByText("Send reset link"));
  expect(await screen.findByText("Check your email")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/auth\/forgot-password$/),
    expect.objectContaining({ body: JSON.stringify({ email }) }));
  expect(screen.getByText("Back to sign in").getAttribute("href")).toBe("/login?extensionId=abc");
  fireEvent.click(screen.getByText("Resend reset link"));
  expect(await screen.findByText("Resend reset link")).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(2);
});

function fill(password: string, confirmation: string) {
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: confirmation } });
  fireEvent.click(screen.getByText("Update password"));
}

it("removes the fragment, checks matching passwords and returns to sign in without a session", async () => {
  setAccessToken("old");
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  const router = renderRecovery("/reset-password#token=" + token);
  const password = "new-password";
  fill(password, "mismatch");
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
  expect(router.state.location.hash).toBe("");
  fill(password, password);
  expect(await screen.findByText("Password updated")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/auth\/reset-password$/),
    expect.objectContaining({ method: "POST", body: JSON.stringify({ token, password }) }));
  expect(accessToken).toBeNull();
  expect(screen.getByText("Sign in").getAttribute("href")).toBe("/login");
});

it("offers a fresh link when a token expires", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 400 })));
  renderRecovery("/reset-password#token=" + token);
  fill("replacement", "replacement");
  expect((await screen.findByText("Request a new link")).getAttribute("href")).toBe("/forgot-password");
});
