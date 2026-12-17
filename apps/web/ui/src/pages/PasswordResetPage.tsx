import { useState, type SubmitEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import { notifyAuthLost } from "@/auth/authEvents";
import { clearAccessToken } from "@/auth/tokenStore";
import AuthPageLayout from "@/components/custom/AuthPageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { completePasswordReset, requestPasswordReset } from "@/service/auth.service";

function emailFromState(state: unknown): string {
  if (!state || typeof state !== "object" || !("email" in state)) return "";
  return typeof state.email === "string" ? state.email : "";
}

export function ResetPasswordRequestPage() {
  const location = useLocation();
  const [email, setEmail] = useState(emailFromState(location.state));
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Try again later.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPageLayout
      mode="recovery"
      title={sent ? "Check your email" : "Reset your password"}
      description={sent
        ? "If an account exists for that email, we'll send a link to set a new password."
        : "Enter the email you signed up with. We'll send you a link to set a new password."}
    >
      {sent ? (
        <p className="signin-status-success" role="status">Check your email for a password reset link.</p>
      ) : (
        <form className="signin-form" onSubmit={handleSubmit}>
          <div className="auth-field">
            <label htmlFor="reset-email">Email</label>
            <Input
              autoComplete="email"
              id="reset-email"
              name="email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <Button className="signin-action signin-submit" disabled={submitting} type="submit">
            {submitting ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
      <p className="auth-switch">
        <Link state={{ email }} to="/login">Back to sign in</Link>
      </p>
    </AuthPageLayout>
  );
}

export function ResetPasswordExpiredPage() {
  return (
    <AuthPageLayout
      mode="recovery"
      title="Reset link expired"
      description="Reset links work once and expire after 30 minutes. Send yourself a new one."
    >
      <div className="signin-form">
        <Button asChild className="signin-action signin-submit">
          <Link to="/reset-password">Send a new link</Link>
        </Button>
        <p className="auth-switch"><Link to="/login">Back to sign in</Link></p>
      </div>
    </AuthPageLayout>
  );
}

export default function PasswordResetPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !token) return;
    if (password !== confirmation) {
      setError("Passwords don't match.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const result = await completePasswordReset(token, password);
      clearAccessToken();
      notifyAuthLost();
      navigate("/login", {
        replace: true,
        state: { email: result.email, passwordReset: true },
      });
    } catch (submitError) {
      if (submitError instanceof Error && submitError.message === "Reset link is invalid or expired") {
        setExpired(true);
      } else {
        setError(submitError instanceof Error ? submitError.message : "Password reset failed. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!token || expired) return <ResetPasswordExpiredPage />;

  return (
    <AuthPageLayout
      mode="recovery"
      title="Set a new password"
    >
      <form className="signin-form" onSubmit={handleSubmit}>
        <div className="auth-field">
          <label htmlFor="new-password">New password</label>
          <Input
            autoComplete="new-password"
            id="new-password"
            minLength={8}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </div>
        <div className="auth-field">
          <label htmlFor="confirm-new-password">Confirm new password</label>
          <Input
            autoComplete="new-password"
            id="confirm-new-password"
            minLength={8}
            onChange={(event) => setConfirmation(event.target.value)}
            required
            type="password"
            value={confirmation}
          />
        </div>
        <p className="auth-hint">At least 8 characters.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <Button className="signin-action signin-submit" disabled={submitting} type="submit">
          {submitting ? "Saving…" : "Save new password"}
        </Button>
      </form>
    </AuthPageLayout>
  );
}
