import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  GraduationCap,
  Users,
  BookOpen,
  IndianRupee,
  Bus,
  Receipt,
  CreditCard,
  CalendarCheck,
  ClipboardList,
  Award,
  UserCheck,
  BarChart3,
  Bell,
  Settings,
  ShieldCheck,
  History,
  LogOut,
  ChevronDown,
  ChevronRight,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_LABELS, type AppRoleName } from "@/types/database";
import { PyrowLogo } from "@/components/common/PyrowLogo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  roles?: AppRoleName[];
}

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "overview",
    title: "OVERVIEW",
    items: [
      { label: "Dashboard", to: "/dashboard", icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
    ],
  },
  {
    id: "school",
    title: "SCHOOL MANAGEMENT",
    items: [
      {
        label: "Students",
        to: "/students",
        icon: <GraduationCap className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "teacher", "accountant", "receptionist", "transport_manager"],
      },
      {
        label: "Staff",
        to: "/staff",
        icon: <Users className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "receptionist"],
      },
      {
        label: "Classes & Sections",
        to: "/classes",
        icon: <BookOpen className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "teacher", "receptionist"],
      },
      {
        label: "Student Attendance",
        to: "/attendance/students",
        icon: <CalendarCheck className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "teacher", "receptionist"],
      },
      {
        label: "Staff Attendance",
        to: "/attendance/staff",
        icon: <ClipboardList className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "receptionist"],
      },
      {
        label: "Examinations",
        to: "/exams",
        icon: <Award className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "teacher"],
      },
    ],
  },
  {
    id: "finance",
    title: "FINANCE",
    items: [
      {
        label: "School Fees",
        to: "/fees",
        icon: <IndianRupee className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "accountant", "receptionist"],
      },
      {
        label: "Van Fees",
        to: "/van-fees",
        icon: <Bus className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "transport_manager", "accountant"],
      },
      {
        label: "Billing & Invoices",
        to: "/billing",
        icon: <Receipt className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "accountant", "receptionist"],
      },
      {
        label: "Payments & Receipts",
        to: "/payments",
        icon: <CreditCard className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "accountant", "receptionist"],
      },
    ],
  },
  {
    id: "transport",
    title: "TRANSPORT",
    items: [
      {
        label: "Vehicles & Routes",
        to: "/transport",
        icon: <Bus className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "transport_manager", "accountant"],
      },
    ],
  },
  {
    id: "analytics",
    title: "ANALYTICS",
    items: [
      {
        label: "Reports & Analytics",
        to: "/reports",
        icon: <BarChart3 className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "accountant", "teacher", "transport_manager"],
      },
    ],
  },
  {
    id: "admin",
    title: "ADMINISTRATION",
    items: [
      {
        label: "Parents",
        to: "/parents",
        icon: <UserCheck className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "receptionist", "parent"],
      },
      {
        label: "Parent Portal",
        to: "/parent-portal",
        icon: <UserCheck className="h-4 w-4 shrink-0" />,
        roles: ["parent", "student", "school_admin"],
      },
      {
        label: "Notifications",
        to: "/notifications",
        icon: <Bell className="h-4 w-4 shrink-0" />,
      },
      {
        label: "User Management",
        to: "/users-roles",
        icon: <ShieldCheck className="h-4 w-4 shrink-0" />,
        roles: ["school_admin"],
      },
      {
        label: "Audit Logs",
        to: "/audit-logs",
        icon: <History className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal", "accountant"],
      },
      {
        label: "School Settings",
        to: "/settings",
        icon: <Settings className="h-4 w-4 shrink-0" />,
        roles: ["school_admin", "principal"],
      },
    ],
  },
];

export function AppSidebar({
  collapsed,
  mobileOpen,
  onCloseMobile,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { profile, school, roles, hasRole, signOut } = useAuth();
  const navigate = useNavigate();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    overview: true,
    school: true,
    finance: true,
    transport: true,
    analytics: true,
    admin: true,
  });

  const toggleGroup = (id: string) =>
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  const initials = (profile?.full_name || "PE")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const primaryRole = roles[0] ? ROLE_LABELS[roles[0]] : "User";

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-50 h-screen shrink-0 bg-sidebar text-sidebar-foreground border-r border-border flex flex-col transition-all duration-200 lg:static lg:translate-x-0 no-print ${
        mobileOpen ? "translate-x-0" : "-translate-x-full"
      } ${collapsed ? "lg:w-[76px]" : "w-[260px]"}`}
    >
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-border shrink-0">
        <PyrowLogo
          size={34}
          showWordmark={!collapsed}
          subtitle={school?.name || "Smart School CRM"}
        />
        <button
          className="lg:hidden text-muted-foreground hover:text-foreground p-1"
          onClick={onCloseMobile}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.roles || hasRole(item.roles)
          );
          if (visibleItems.length === 0) return null;
          const isOpen = openGroups[group.id] ?? true;

          return (
            <div key={group.id} className="space-y-1">
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold tracking-wider text-muted-foreground hover:text-foreground"
                >
                  <span>{group.title}</span>
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              )}

              {(isOpen || collapsed) && (
                <div className="space-y-0.5">
                  {visibleItems.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onCloseMobile}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                          collapsed ? "justify-center px-2" : ""
                        } ${
                          isActive
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                        }`
                      }
                    >
                      {item.icon}
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom User & Logout */}
      <div className="p-3 border-t border-border shrink-0">
        <div
          className={`flex items-center gap-2.5 p-2 rounded-xl bg-muted/50 ${
            collapsed ? "justify-center" : "justify-between"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar className="h-8 w-8 shrink-0">
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">
                  {profile?.full_name || "User"}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">{primaryRole}</p>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              onClick={async () => {
                await signOut();
                navigate("/login");
              }}
              title="Logout"
              className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
