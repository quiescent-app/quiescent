import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "cn";

import { QuiescentLogo } from "@/components/custom/QuiescentLogo";
import { ThemeToggle } from "@/components/custom/ThemeToggle";
import { usePublicTheme } from "@/components/public/use-public-theme";
import { Progress } from "@/components/ui/progress";

interface AuthPrivacyConsentProps {
  agreed: boolean;
  onChange: (agreed: boolean) => void;
}

export function AuthPrivacyConsent({ agreed, onChange }: AuthPrivacyConsentProps) {
  // Pass ?extensionId and the return-to state through the Privacy page and back
  const { search, state } = useLocation();

  return (
    <>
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

      <div className="signin-agree">
        <input
          aria-describedby="auth-consent-hint"
          checked={agreed}
          id="auth-consent"
          onChange={(event) => onChange(event.target.checked)}
          type="checkbox"
        />
        <span>
          <label htmlFor="auth-consent">I've read and agree to the </label>
          <Link to={{ pathname: "/privacy", search }} state={state}>Privacy Policy</Link>
          <label htmlFor="auth-consent">.</label>
        </span>
      </div>
      <p className="signin-hint" id="auth-consent-hint">Please open the Privacy Policy before accepting.</p>
    </>
  );
}

interface AuthPageLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
}

export default function AuthPageLayout({ title, description, children }: AuthPageLayoutProps) {
  const { theme, toggleTheme } = usePublicTheme();
  const dark = theme === "dark";

  return (
    <div className={cn("q-theme signin-page", dark && "dark")}>
      <nav className="signin-nav" aria-label="Main">
        <Link aria-label="Quiescent home" className="signin-home" to="/">
          <QuiescentLogo className="signin-home-mark" dark={dark} />
          <span>Quiescent</span>
        </Link>
        <Link className="signin-back" to="/">Back to home</Link>
        <ThemeToggle dark={dark} onToggle={toggleTheme} />
      </nav>

      <main className="signin-shell">
        <aside className="signin-intro" aria-label="About Quiescent">
          <div className="signin-intro-content">
            <h2 className="signin-intro-title">Read deeply in a noisy world.</h2>
            <p className="signin-intro-text">
              Save what’s worth reading, highlight what stays with you, and pick up where you left off.
            </p>

{/* Illustration of the reader, not real content */}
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

        <section className="signin-panel" aria-labelledby="auth-title">
          <div className="signin-card">
            <h1 id="auth-title">{title}</h1>
            <p className="signin-lead">{description}</p>
            {children}
          </div>
        </section>
      </main>
    </div>
  );
}
