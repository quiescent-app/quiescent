import { Eye, EyeOff } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { Link, useLocation } from "react-router-dom";

import { useAuth } from "@/auth/useAuth";
import AuthPageLayout from "@/components/custom/AuthPageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const location = useLocation();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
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
    <AuthPageLayout mode="login" title="Welcome back to Quiescent.">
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
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label htmlFor="login-password">Password</label>
            <Link className="recovery-link" to={{ pathname: "/forgot-password", search: location.search }}
              state={{ ...location.state, email }}>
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

        {error && <p className="auth-error" role="alert">{error}</p>}

        <Button className="signin-action signin-submit" disabled={submitting} type="submit">
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="signin-switch">
        No account yet?{" "}
        <Link to={{ pathname: "/signup", search: location.search }} state={location.state}>
          Create an account
        </Link>
      </p>
      <p className="signin-hint">
        Quiescent keeps your email, the articles you save and where you stopped reading, plus how you use the app
        so we can improve it.{" "}
        <Link to="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>
      </p>
    </AuthPageLayout>
  );
}
