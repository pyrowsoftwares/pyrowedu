import React from "react";
import { NavLink } from "react-router-dom";
import { IndianRupee, Bus, Receipt, CreditCard, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";

const FINANCE_LINKS = [
  {
    to: "/fees",
    label: "School Fees",
    icon: IndianRupee,
    roles: ["school_admin", "principal", "accountant", "receptionist"] as const,
  },
  {
    to: "/van-fees",
    label: "Van Fees",
    icon: Bus,
    roles: ["school_admin", "principal", "transport_manager", "accountant"] as const,
  },
  {
    to: "/billing",
    label: "Billing & Invoices",
    icon: Receipt,
    roles: ["school_admin", "principal", "accountant", "receptionist"] as const,
  },
  {
    to: "/payments",
    label: "Payments & Receipts",
    icon: CreditCard,
    roles: ["school_admin", "principal", "accountant", "receptionist"] as const,
  },
];

export function FinanceNav() {
  const { hasRole } = useAuth();

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-1.5 no-print">
      <div className="flex flex-wrap items-center gap-1">
        {FINANCE_LINKS.filter((l) => hasRole([...l.roles])).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )
              }
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </div>
      {hasRole(["school_admin", "principal"]) && (
        <NavLink
          to="/settings"
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <Settings className="h-3.5 w-3.5" />
          <span>Finance Settings</span>
        </NavLink>
      )}
    </div>
  );
}
