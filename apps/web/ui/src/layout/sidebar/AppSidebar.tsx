import { NavLink, useLocation } from "react-router-dom";
import { LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "cn";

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

export function AppSidebar({ dark, onLogout, reading }: { dark: boolean; onLogout: () => void; reading: boolean }) {
  const { state, toggleSidebar, isMobile, setOpenMobile } = useSidebar();

  const { pathname } = useLocation();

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
            <span className="group-data-[collapsible=icon]:sr-only">{item.label}</span>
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
          {renderNavigation(mainNavigation)}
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
              <span className="group-data-[collapsible=icon]:sr-only">Log out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {/* Collapse / Expand */}
        {(!reading || isMobile) && (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={toggleSidebar}
                tooltip={collapsed ? "Expand" : "Collapse"}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="h-10 rounded-lg px-3 text-sm"
              >
                {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
                <span className="group-data-[collapsible=icon]:sr-only">{collapsed ? "Expand" : "Collapse"}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
