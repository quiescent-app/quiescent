import { Bookmark } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "cn";

import { QuiescentLogo } from "@/components/custom/QuiescentLogo";
import { ThemeToggle } from "@/components/custom/ThemeToggle";
import { usePublicTheme } from "@/components/public/use-public-theme";

interface AuthPageLayoutProps {
  mode: "login" | "signup" | "recovery";
  title: string;
  description?: string;
  children: ReactNode;
}

export default function AuthPageLayout({ mode, title, description, children }: AuthPageLayoutProps) {
  const { theme, toggleTheme } = usePublicTheme();
  const location = useLocation();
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
            <h2 className="signin-intro-title">
              <mark>Read deeply</mark> in a noisy world.
            </h2>
            <p className="signin-intro-text">
              <strong><Bookmark aria-hidden="true" fill="currentColor" size="0.9em" />Save</strong>{" "}
              what’s worth reading.
            </p>
          </div>
        </aside>

        <section className="signin-panel" aria-labelledby="auth-title">
          <div className="signin-card">
            <h1 id="auth-title">{title}</h1>
            {description && <p className="signin-lead">{description}</p>}
            {/* Search and state carry the extension ID and post-login redirect across the switch */}
            {mode !== "recovery" && <nav className="signin-tabs" aria-label="Account">
              <Link
                aria-current={mode === "login" ? "page" : undefined}
                className="signin-tab"
                state={location.state}
                to={{ pathname: "/login", search: location.search }}
              >
                Sign in
              </Link>
              <Link
                aria-current={mode === "signup" ? "page" : undefined}
                className="signin-tab"
                state={location.state}
                to={{ pathname: "/signup", search: location.search }}
              >
                Create account
              </Link>
            </nav>}
            {children}
          </div>
        </section>
      </main>
    </div>
  );
}
