import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronLeft, ChevronRight, Inbox, Loader2 } from "lucide-react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-2">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground leading-tight">
          {title}
        </h1>
        {description && (
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>
      )}
    </div>
  );
}

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  trendColor = "text-primary bg-primary/10",
  onClick,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  trendColor?: string;
  onClick?: () => void;
}) {
  return (
    <Card
      onClick={onClick}
      className={
        onClick
          ? "cursor-pointer transition-all hover:border-primary/40 hover:shadow-md"
          : undefined
      }
    >
      <CardContent className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground truncate">
            {title}
          </p>
          <p className="text-lg sm:text-xl font-bold text-foreground tabular-nums leading-tight">
            {value}
          </p>
          {subtitle && (
            <p className="text-[11px] text-muted-foreground">{subtitle}</p>
          )}
        </div>
        <div className={`p-2 rounded-lg shrink-0 ${trendColor}`}>{icon}</div>
      </CardContent>
    </Card>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  const variant =
    s === "paid" || s === "active" || s === "present" || s === "approved" || s === "completed"
      ? "success"
      : s === "partial" || s === "partially_paid"
      ? "default"
      : s === "pending" || s === "late" || s === "on_leave" || s === "maintenance"
      ? "warning"
      : s === "overdue" || s === "absent" || s === "rejected" || s === "unpaid" || s === "cancelled"
      ? "destructive"
      : "secondary";

  const label = status.replace(/_/g, " ");
  return (
    <Badge variant={variant} className="capitalize">
      {label}
    </Badge>
  );
}

export function LoadingState({ message = "Loading records..." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2.5">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
      <span className="text-sm">{message}</span>
    </div>
  );
}

export function LoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="p-5 space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-10 w-full rounded-lg bg-muted animate-pulse"
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title = "No records found",
  description = "Try adjusting your filters or add a new record.",
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-8 px-4 text-center border border-dashed border-border rounded-2xl bg-card">
      <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mb-3 text-primary">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="text-xs text-muted-foreground mt-1 max-w-sm">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PaginationBar({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (next: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;

  return (
    <div className="flex items-center justify-between px-3 py-2 text-xs text-muted-foreground border-t border-border">
      <span>
        Showing {Math.min((page - 1) * pageSize + 1, total)}–
        {Math.min(page * pageSize, total)} of {total}
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="px-2 font-medium text-foreground">
          Page {page} of {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
