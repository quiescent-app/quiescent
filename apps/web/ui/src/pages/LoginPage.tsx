import { useState, type SubmitEvent } from "react";
import { Link, useLocation } from "react-router-dom";

import ExtensionConnection from "@/auth/ExtensionConnection";
import { useAuth } from "@/auth/useAuth";
import AuthPageLayout from "@/components/custom/AuthPageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const { login, status } = useAuth();
  const location = useLocation();
  const extensionId = new URLSearchParams(location.search).get("extensionId");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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


  if (status === "authenticated" && extensionId) {
    return <ExtensionConnection extensionId={extensionId} key={extensionId} />;
  }

  return (
    <AuthPageLayout
      title="Welcome to Quiescent."
      description="Sign in or create an account to save articles and continue reading."
    >
      <details className="signin-details">
        <summary>How Quiescent uses your data</summary>
        <div className="signin-collects">
          <p>Quiescent collects:</p>
          <ul>
            <li>Your name, email and profile photo</li>
            <li>The text, title and link of articles you save</li>
            <li>Where you stopped reading</li>
            <li>How you use Quiescent, to improve it</li>
          </ul>
          <p>The extension only reads a page when you click the Q. We never sell your data.</p>
        </div>
      </details>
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
        </div>

        {error && <p className="auth-error" role="alert">{error}</p>}

        <Button className="signin-action signin-submit" disabled={submitting} type="submit">
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <p className="auth-switch">
        New to Quiescent?{" "}
        <Link to={{ pathname: "/signup", search: location.search }} state={location.state}>Create an account</Link>
      </p>
    </AuthPageLayout>
  );
}
