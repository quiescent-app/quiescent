import { useEffect, useState, type SubmitEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { notifyAuthLost } from "@/auth/authEvents";
import AuthPageLayout from "@/components/custom/AuthPageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthApiError, requestPasswordReset, resetPassword } from "@/service/auth.service";

export function ForgotPasswordPage() {
  const location = useLocation();
  const [email, setEmail] = useState<string>(location.state?.email ?? "");
  const [requests, setRequests] = useState(0);
  const sent = requests > 0;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await requestPasswordReset(email.trim());
      setRequests(count => count + 1);
    } catch (cause) {
      setError(cause instanceof AuthApiError ? cause.message : "Couldn’t request a link. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthPageLayout mode="recovery"
      title={sent ? "Check your email" : "Forgot your password?"}
      description={sent
        ? "If there’s an account for that address, you’ll receive a link that works for 15 minutes."
        : "Enter the email you use for Quiescent and we’ll send you a reset link."}
    >
      <form className="signin-form" onSubmit={submit}>
        {sent ? (
          <p className="auth-hint wrap-anywhere" role="status">
            {requests > 1 && "New link requested. "}Check the spam folder for {email} too. Only the newest link will work.
          </p>
        ) : (
          <>
            <label htmlFor="recovery-email">Email address</label>
            <Input id="recovery-email" autoComplete="email" type="email" required maxLength={254}
              placeholder="you@example.com" value={email} disabled={pending}
              onChange={event => setEmail(event.target.value)} />
          </>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <Button className="signin-action signin-submit" disabled={pending} type="submit">
          {pending ? "Sending…" : sent ? "Resend reset link" : "Send reset link"}
        </Button>
        {sent && <button type="button" className="recovery-link cursor-pointer py-2" disabled={pending}
          onClick={() => { setRequests(0); setError(""); }}>Use another email</button>}
      </form>
      <Link className="recovery-link recovery-return" to={{ pathname: "/login", search: location.search }}
        state={location.state}>Back to sign in</Link>
    </AuthPageLayout>
  );
}

export function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token") ?? "");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState(!/^[A-Za-z0-9_-]{43}$/.test(token));

  useEffect(() => {
    if (location.hash) navigate("/reset-password", { replace: true });
  }, [location.hash, navigate]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    const password = String(values.get("password"));
    if (password !== values.get("confirmation")) {
      setError("The passwords don’t match. Enter them again.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await resetPassword(token, password);
      notifyAuthLost();
      setDone(true);
    } catch (cause) {
      if (cause instanceof AuthApiError && cause.status === 400) setInvalid(true);
      else setError("Couldn’t update your password. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (done || invalid) {
    return (
      <AuthPageLayout mode="recovery" title={done ? "Password updated" : "This link is no longer valid"}
        description={done ? "Sign in with your new password to continue reading."
          : "Open the latest email or request a new reset link."}>
        <Link className="signin-action signin-submit inline-flex items-center justify-center"
          to={done ? "/login" : "/forgot-password"} replace>
          {done ? "Sign in" : "Request a new link"}
        </Link>
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout mode="recovery" title="Choose a new password" description="Use at least 8 characters.">
      <form className="signin-form" onSubmit={submit}>
        <label htmlFor="new-password">New password</label>
        <Input id="new-password" name="password" autoComplete="new-password" type="password" minLength={8} required />
        <label htmlFor="confirm-password">Confirm new password</label>
        <Input id="confirm-password" name="confirmation" autoComplete="new-password" type="password" minLength={8} required />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <Button className="signin-action signin-submit" type="submit" disabled={pending}>
          {pending ? "Updating…" : "Update password"}
        </Button>
      </form>
    </AuthPageLayout>
  );
}
