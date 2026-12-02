import { useCallback, useRef, type CSSProperties } from "react";
import { Link, Outlet, useMatch } from "react-router-dom";
import { cn } from "cn";

import { useAuth } from "@/auth/useAuth";
import { QuiescentLogo } from "@/components/custom/QuiescentLogo";
import { ThemeToggle } from "@/components/custom/ThemeToggle";
import { usePublicTheme } from "@/components/public/use-public-theme";
import { AppSidebar } from "./sidebar/AppSidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

type LogoutGuard = () => boolean | Promise<boolean>;
export type RegisterLogoutGuard = (guard: LogoutGuard) => () => void;

export default function AppLayout() {
  const { logout } = useAuth();
  const { theme, toggleTheme } = usePublicTheme();
  const dark = theme === "dark";
  const reading = Boolean(useMatch("/library/read/:articleId"));
  const logoutGuard = useRef<LogoutGuard | null>(null);
  const loggingOut = useRef(false);
  const registerLogoutGuard = useCallback<RegisterLogoutGuard>((guard) => {
    logoutGuard.current = guard;
    return () => {
      if (logoutGuard.current === guard) logoutGuard.current = null;
    };
  }, []);

  async function handleLogout() {
    // 1. Prevent multiple simultaneous logout attempts
    // 2. If the logout guard returns false, prevent the logout.
    if (loggingOut.current) return;
    loggingOut.current = true;
    try {
      const allowed = logoutGuard.current?.() ?? true;
      if (typeof allowed === "boolean" ? !allowed : !(await allowed)) return;
      await logout();
    } finally {
      loggingOut.current = false;
    }
  }

  return (
    <SidebarProvider
      className={cn("q-theme workspace", dark && "dark")}
      forceCollapsed={reading}
      style={{ "--sidebar-width": "12.5rem" } as CSSProperties}
    >
      <header className="workspace-header">
        <svg aria-hidden="true" className="absolute" width="0" height="0">
          <filter id="workspace-logo-mint" colorInterpolationFilters="sRGB">
            <feComponentTransfer>
              <feFuncR type="linear" slope="1.0114" intercept="-0.0012" />
              <feFuncG type="linear" slope="1.0395" intercept="-0.0068" />
              <feFuncB type="linear" slope="1.3182" intercept="-0.0923" />
            </feComponentTransfer>
          </filter>
        </svg>
        <SidebarTrigger className="size-9 text-library-foreground md:hidden" />
        <Link to="/library" className="workspace-wordmark">
          <QuiescentLogo dark={dark} className="workspace-logo size-7 rounded-md" />
          <span>Quiescent</span>
        </Link>
        <div className="ml-auto"><ThemeToggle dark={dark} onToggle={toggleTheme} /></div>
      </header>
      <AppSidebar dark={dark} onLogout={handleLogout} reading={reading} />

      <SidebarInset className="min-w-0 bg-library-background">
        <Outlet context={registerLogoutGuard} />
      </SidebarInset>
    </SidebarProvider>
  );
}
