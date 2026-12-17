import { FolderDialogs } from "@/library/FolderDialogs";
import { useCallback, useRef, type CSSProperties } from "react";
import { Link, Outlet } from "react-router-dom";
import { cn } from "cn";

import { LibraryProvider } from "@/library/LibraryProvider";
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
  const { logout, user } = useAuth();
  const { theme, toggleTheme } = usePublicTheme();
  const dark = theme === "dark";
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
      style={{ "--sidebar-width": "12.5rem" } as CSSProperties}
    >
      <header className="workspace-header">
        <SidebarTrigger className="size-9 text-library-foreground md:hidden" />
        <Link to="/library" className="workspace-wordmark">
          <QuiescentLogo dark={dark} className="size-7 rounded-md" />
          <span>Quiescent</span>
        </Link>
        <div className="ml-auto"><ThemeToggle dark={dark} onToggle={toggleTheme} /></div>
      </header>
      <LibraryProvider key={user?.id}>
        <FolderDialogs>
          <AppSidebar dark={dark} onLogout={handleLogout} />
          <SidebarInset className="min-w-0 bg-library-background">
            <Outlet context={registerLogoutGuard} />
          </SidebarInset>
        </FolderDialogs>
      </LibraryProvider>
    </SidebarProvider>
  );
}
