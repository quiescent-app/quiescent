import { NavLink, useLocation } from "react-router-dom";
import { BookOpen, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "cn";
import { useMostRecentRead } from "@/hooks/useMostRecentRead";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

import { mainNavigation, bottomNavigation } from "./navigation";

export function AppSidebar({ dark, onLogout }: { dark: boolean; onLogout: () => void }) {
  const { state, toggleSidebar, isMobile, setOpenMobile } = useSidebar();

  const { pathname } = useLocation();
  const mostRecentRead = useMostRecentRead();
  const workspaceNavigation = mostRecentRead ? [
    ...mainNavigation,
    { label: "Most recent read", path: `/library/read/${encodeURIComponent(mostRecentRead)}`, icon: BookOpen },
  ] : mainNavigation;

  const collapsed = state === "collapsed";

  const renderNavigation = (items: typeof mainNavigation) => (
    <SidebarMenu>
      {items.map((item) => (
        <SidebarMenuItem key={item.path}>
          <SidebarMenuButton
            render={
              <NavLink
                aria-label={item.label}
                to={item.path}
                onClick={() => {
                  if (isMobile) setOpenMobile(false);
                }}
              />
            }
            isActive={pathname === item.path || pathname.startsWith(`${item.path}/`)}
            tooltip={item.label}
            className="h-10 rounded-lg px-3 text-sm"
          >
            {item.icon && <item.icon className="size-4" />}
            <span>{collapsed && !isMobile && !item.icon ? item.label[0] : item.label}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );

  return (
    <Sidebar collapsible="icon" className={cn("q-theme workspace-sidebar border-sidebar-border", dark && "dark")}>
      <SidebarContent>
        <SidebarGroup className="px-3 pt-5 group-data-[collapsible=icon]:px-2">
          <SidebarGroupLabel className="font-bold tracking-widest uppercase">Workspace</SidebarGroupLabel>
          {renderNavigation(workspaceNavigation)}
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="gap-2 px-3 pb-4 group-data-[collapsible=icon]:px-2">
        {/* Bottom navigation */}
        {renderNavigation(bottomNavigation)}

        {/* Log out */}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Log out"
              className="h-10 rounded-lg px-3 text-sm"
              onClick={() => {
                if (isMobile) setOpenMobile(false);
                onLogout();
              }}
            >
              <LogOut />
              <span>Log out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {/* Collapse / Expand */}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={toggleSidebar}
              tooltip={collapsed ? "Expand" : "Collapse"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="h-10 rounded-lg px-3 text-sm"
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              <span>{collapsed ? "Expand" : "Collapse"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
