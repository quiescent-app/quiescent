import { Eye, EyeOff } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { Link, useLocation } from "react-router-dom";

import { useAuth } from "@/auth/useAuth";
import AuthPageLayout from "@/components/custom/AuthPageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordForgotPasswordClicked } from "@/service/auth.service";

export default function LoginPage() {
  const { login } = useAuth();
  const location = useLocation();
  const routeState = location.state as { email?: unknown; passwordReset?: unknown } | null;
  const initialEmail = typeof routeState?.email === "string" ? routeState.email : "";
  const passwordReset = routeState?.passwordReset === true;
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await login({ email, password });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Sign in failed. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPageLayout
      mode="login"
      title="Welcome to Quiescent."
      description="Sign in or create an account to save articles and continue reading."
    >
      <form className="signin-form" onSubmit={handleSubmit}>
        <label htmlFor="login-email">Email address</label>
        <Input
          autoComplete="email"
          id="login-email"
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          required
          type="email"
          value={email}
        />


        <div className="auth-field">
          <div className="signin-password-label">
            <label htmlFor="login-password">Password</label>
            <Link
              onClick={() => {
                void recordForgotPasswordClicked().catch(() => {
                  console.warn("Could not record forgot-password event.");
                });
              }}
              state={{ email }}
              to="/reset-password"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              autoComplete="current-password"
              className="pr-11!"
              id="login-password"
              name="password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type={showPassword ? "text" : "password"}
              value={password}
            />
            <button
              aria-controls="login-password"
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-r-lg text-(--q-text) hover:text-(--q-ink)"
              onClick={() => setShowPassword((shown) => !shown)}
              type="button"
            >
              {showPassword ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
            </button>
          </div>
        </div>

        {passwordReset && (
          <p className="signin-status-success" role="status">
            Password updated. Sign in with your new password.
          </p>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}

        <Button className="signin-action signin-submit" disabled={submitting} type="submit">
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="signin-hint">
        Quiescent keeps your email, the articles you save and where you stopped reading, plus how you use the app
        so we can improve it.
      </p>
    </AuthPageLayout>
  );
}
