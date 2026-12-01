import { useState, type SubmitEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "cn";

import { useAuth } from "@/auth/useAuth";
import ExtensionConnection from "@/auth/ExtensionConnection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { QuiescentLogo } from "@/components/custom/QuiescentLogo";
import { ThemeToggle } from "@/components/custom/ThemeToggle";
import { useAppearance } from "@/hooks/use-appearance";


export default function LoginPage() {
  const { login, status } = useAuth();
  const location = useLocation();
  const extensionId = new URLSearchParams(location.search).get("extensionId");
  const [agreed, setAgreed] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { dark, toggle } = useAppearance();

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agreed || submitting) return;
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

  if (status === "authenticated" && extensionId) {
    return <ExtensionConnection extensionId={extensionId} key={extensionId} />;
  }

  return (
    <div className={cn("q-theme signin-page", dark && "dark")}>
      <nav className="signin-nav" aria-label="Main">
        <Link aria-label="Quiescent home" className="signin-home" to="/">
          <QuiescentLogo className="signin-home-mark" dark={dark} />
          <span>Quiescent</span>
        </Link>
        <Link className="signin-back" to="/">Back to home</Link>
        <ThemeToggle dark={dark} onToggle={toggle} />
      </nav>

      <main className="signin-shell">
        <aside className="signin-intro" aria-label="About Quiescent">
          <div className="signin-intro-content">
            <h2 className="signin-intro-title">Read deeply in a noisy world.</h2>
            <p className="signin-intro-text">
              Save what’s worth reading, highlight what stays with you, and pick up where you left off.
            </p>

            <div className="signin-preview" aria-hidden="true">
              <div className="signin-preview-header">
                <span>Focused reader</span>
                <span>4 min read</span>
              </div>
              <div className="signin-preview-body">
                <h3>The pleasure of reading slowly</h3>
                <p>
                  Some ideas take time to settle. On a second pass, a sentence you barely noticed can change how
                  you understand the whole piece.
                </p>
                <p><mark>Give yourself time to stay with an idea.</mark></p>
              </div>
              <div className="signin-preview-footer">
                <span>Reading progress</span>
                <Progress className="signin-preview-progress" value={64} />
                <span className="signin-preview-percent">64%</span>
              </div>
              <div className="signin-preview-saved">✓ Saved to Read Later</div>
            </div>
          </div>
        </aside>

        <section className="signin-panel" aria-labelledby="login-title">
          <div className="signin-card">
            <h1 id="login-title">Welcome to Quiescent.</h1>
            <p className="signin-lead">Sign in to continue to your reading library.</p>

            <div className="signin-agree">
              <input
                aria-describedby="login-agree-hint"
                checked={agreed}
                id="login-agree"
                onChange={(event) => setAgreed(event.target.checked)}
                type="checkbox"
              />
              <span>
                <label htmlFor="login-agree">I've read and agree to the </label>
                <Link to="/privacy">Privacy Policy</Link>
                <label htmlFor="login-agree">.</label>
              </span>
            </div>
            <p className="signin-hint" id="login-agree-hint">Please open the Privacy Policy before accepting.</p>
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

              <label htmlFor="login-password">Password</label>
              <Input
                autoComplete="current-password"
                id="login-password"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
              {error && <p className="auth-error" role="alert">{error}</p>}
              <Button className="signin-action" disabled={!agreed || submitting} type="submit">
                {submitting ? "Signing in…" : "Sign in"}
              </Button>
            </form>
            <p className="auth-switch">
              New to Quiescent?{" "}
              <Link to={{ pathname: "/signup", search: location.search }} state={location.state}>Create an account</Link>
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
