import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Plus,
  Bell,
  GraduationCap,
  Users,
  IndianRupee,
  Receipt,
  Bus,
  LogOut,
  Settings,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_LABELS } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import { GlobalSearchModal } from "./GlobalSearchModal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const ROUTE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/students": "Students",
  "/staff": "Staff Directory",
  "/classes": "Classes & Sections",
  "/fees": "School Fees",
  "/van-fees": "Van Fees",
  "/transport": "Vehicles & Routes",
  "/billing": "Billing & Invoices",
  "/payments": "Payments & Receipts",
  "/attendance/students": "Student Attendance",
  "/attendance/staff": "Staff Attendance",
  "/exams": "Examinations",
  "/parents": "Parents & Guardians",
  "/parent-portal": "Parent Portal",
  "/reports": "Reports & Analytics",
  "/notifications": "Notifications",
  "/settings": "School Settings",
  "/users-roles": "User Management",
};

export function AppNavbar({
  collapsed,
  onToggleCollapse,
  onOpenMobile,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobile: () => void;
}) {
  const { profile, school, roles, hasRole, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const pageTitle = ROUTE_TITLES[location.pathname] || "PyrowEdu Pro";
  const initials = (profile?.full_name || "PE")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const primaryRole = roles[0] ? ROLE_LABELS[roles[0]] : "User";

  return (
    <>
      <header className="h-16 bg-card/95 backdrop-blur border-b border-border px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30 shrink-0 no-print">
        {/* Left: Toggles + Breadcrumb */}
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={onOpenMobile}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex text-muted-foreground hover:text-foreground"
            onClick={onToggleCollapse}
            aria-label="Toggle sidebar"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>

          <div className="hidden sm:flex items-center gap-2 text-sm min-w-0">
            <span className="text-muted-foreground truncate">PyrowEdu Pro</span>
            <span className="text-muted-foreground">/</span>
            <span className="font-semibold text-foreground truncate">{pageTitle}</span>
          </div>
        </div>

        {/* Center: Global Search */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex-1 max-w-md flex items-center justify-between gap-2 h-9 px-3 rounded-xl border border-border bg-muted/40 hover:bg-muted/70 text-xs text-muted-foreground transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Search students, staff, invoices...</span>
          </span>
          <kbd className="hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-card border border-border text-[10px] font-medium text-muted-foreground">
            Ctrl K
          </kbd>
        </button>

        {/* Right: Quick Add, Notifications, Theme, School, User */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="hidden sm:inline-flex gap-1.5">
                <Plus className="h-4 w-4" />
                <span>Quick Add</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {hasRole(["school_admin", "principal", "receptionist"]) && (
                <DropdownMenuItem onClick={() => navigate("/students")}>
                  <GraduationCap className="h-4 w-4 text-primary" />
                  <span>Add Student</span>
                </DropdownMenuItem>
              )}
              {hasRole(["school_admin", "principal"]) && (
                <DropdownMenuItem onClick={() => navigate("/staff")}>
                  <Users className="h-4 w-4 text-primary" />
                  <span>Add Staff</span>
                </DropdownMenuItem>
              )}
              {hasRole(["school_admin", "accountant"]) && (
                <>
                  <DropdownMenuItem onClick={() => navigate("/fees")}>
                    <IndianRupee className="h-4 w-4 text-primary" />
                    <span>Collect Fees</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate("/billing")}>
                    <Receipt className="h-4 w-4 text-primary" />
                    <span>Generate Invoice</span>
                  </DropdownMenuItem>
                </>
              )}
              {hasRole(["school_admin", "transport_manager"]) && (
                <DropdownMenuItem onClick={() => navigate("/transport")}>
                  <Bus className="h-4 w-4 text-primary" />
                  <span>Add Vehicle</span>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate("/notifications")}
            title="Notifications"
            className="text-muted-foreground hover:text-foreground"
          >
            <Bell className="h-4 w-4" />
          </Button>

          <ThemeToggle />

          {school?.code && (
            <Badge variant="outline" className="hidden xl:inline-flex font-mono text-[11px]">
              {school.code}
            </Badge>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-muted transition-colors">
                <Avatar className="h-8 w-8">
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
                <div className="hidden md:block text-left">
                  <p className="text-xs font-semibold text-foreground leading-none">
                    {profile?.full_name || "Account"}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{primaryRole}</p>
                </div>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <div className="px-2.5 py-1.5 text-xs text-muted-foreground">
                Signed in as{" "}
                <span className="font-medium text-foreground block truncate">
                  {profile?.email}
                </span>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("/settings")}>
                <Settings className="h-4 w-4" />
                <span>School Settings</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={async () => {
                  await signOut();
                  navigate("/login");
                }}
              >
                <LogOut className="h-4 w-4" />
                <span>Logout</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <GlobalSearchModal open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
