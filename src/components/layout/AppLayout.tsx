import React, { useState } from "react";
import { Outlet } from "react-router-dom";
import { AppSidebar } from "./AppSidebar";
import { AppNavbar } from "./AppNavbar";
import { PyrowBadge } from "@/components/common/PyrowBadge";

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="h-screen overflow-hidden flex bg-background text-foreground">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <AppSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto">
        <AppNavbar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onOpenMobile={() => setMobileOpen(true)}
        />

        <main className="flex-1 p-3 lg:px-4 lg:py-3 w-full">
          <Outlet />
        </main>

        <footer className="px-4 py-2 border-t border-border text-[11px] text-muted-foreground flex flex-wrap items-center justify-between gap-2 no-print">
          <span>© {new Date().getFullYear()} PyrowEdu Pro — Smart School Management, Simplified.</span>
          <PyrowBadge prefix="Powered by" suffix="" size={15} />
        </footer>
      </div>
    </div>
  );
}
