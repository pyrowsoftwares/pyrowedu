import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarPlus, Bus, Users, Route, IndianRupee } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { VanFeeRecord } from "@/types/database";
import { formatINR, formatDateIST } from "@/lib/utils";
import { PageHeader, LoadingSkeleton, StatCard, EmptyState, StatusBadge } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function VanFeesPage() {
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "accountant", "transport_manager"]);

  const now = new Date();
  const [genOpen, setGenOpen] = useState(false);
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [statusFilter, setStatusFilter] = useState("all");
  const [routeFilter, setRouteFilter] = useState("all");

  const { data: routes } = useQuery({
    queryKey: ["transport-routes-mini"],
    queryFn: async () => {
      const { data } = await supabase.from("transport_routes").select("id, route_name").eq("is_active", true);
      return data ?? [];
    },
  });

  const { data: activeTransportCount } = useQuery({
    queryKey: ["transport-active-count"],
    queryFn: async () => {
      const { count } = await supabase
        .from("transport_assignments")
        .select("id", { count: "exact", head: true })
        .eq("status", "active");
      return count ?? 0;
    },
  });

  const { data: vanFees, isLoading } = useQuery({
    queryKey: ["van-fees", statusFilter, routeFilter],
    queryFn: async () => {
      let q = supabase
        .from("van_fee_records")
        .select("*, students(id, admission_number, first_name, last_name, classes(name)), transport_routes(route_name)")
        .order("billing_year", { ascending: false })
        .order("billing_month", { ascending: false });
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      if (routeFilter !== "all") q = q.eq("route_id", routeFilter);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as VanFeeRecord[];
    },
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("rpc_generate_monthly_van_fees", {
        p_month: parseInt(month, 10),
        p_year: parseInt(year, 10),
      });
      if (error) throw error;
      return data as { generated: number; skipped_duplicates: number; period: string };
    },
    onSuccess: (res) => {
      toast.success(
        `Generated ${res.generated} van fee(s) for ${res.period}. Skipped ${res.skipped_duplicates} duplicate(s).`
      );
      setGenOpen(false);
      qc.invalidateQueries({ queryKey: ["van-fees"] });
    },
    onError: () => toast.error("Unable to generate van fees. Please try again."),
  });

  const collected = (vanFees ?? []).reduce((s, r) => s + Number(r.paid_amount), 0);
  const pending = (vanFees ?? []).reduce((s, r) => s + Number(r.balance_amount), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Van Fees"
        description="Track month-wise transport fees separately from school fees."
        actions={
          canManage && (
            <Button onClick={() => setGenOpen(true)}>
              <CalendarPlus className="h-4 w-4" />
              Generate Monthly Van Fees
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Students Using Transport" value={activeTransportCount ?? 0} icon={<Users className="h-5 w-5" />} />
        <StatCard title="Monthly Van Fee Collection" value={formatINR(collected)} icon={<IndianRupee className="h-5 w-5" />} trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10" />
        <StatCard title="Pending Van Fees" value={formatINR(pending)} icon={<Bus className="h-5 w-5" />} trendColor="text-amber-600 dark:text-amber-400 bg-amber-500/10" />
        <StatCard title="Active Routes" value={(routes ?? []).length} icon={<Route className="h-5 w-5" />} />
      </div>

      <Card>
        <CardContent className="p-4 flex flex-wrap gap-3 justify-end">
          <Select value={routeFilter} onValueChange={setRouteFilter}>
            <SelectTrigger className="w-48"><SelectValue placeholder="All Routes" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Routes</SelectItem>
              {(routes ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.route_name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-44"><SelectValue placeholder="Payment Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="partial">Partially Paid</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSkeleton rows={6} />
          ) : (vanFees ?? []).length === 0 ? (
            <EmptyState title="No van fees generated" description="Assign students to routes and generate monthly van fees." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Route</TableHead>
                  <TableHead>Billing Period</TableHead>
                  <TableHead className="text-right">Monthly Fee</TableHead>
                  <TableHead className="text-right">Paid Amount</TableHead>
                  <TableHead className="text-right">Pending Amount</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(vanFees ?? []).map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-medium">
                      {v.students?.first_name} {v.students?.last_name}
                      <div className="text-xs text-muted-foreground font-mono">{v.students?.admission_number}</div>
                    </TableCell>
                    <TableCell>{v.transport_routes?.route_name || "-"}</TableCell>
                    <TableCell>{v.billing_period_label}</TableCell>
                    <TableCell className="text-right">{formatINR(v.net_amount)}</TableCell>
                    <TableCell className="text-right text-emerald-600 dark:text-emerald-400">{formatINR(v.paid_amount)}</TableCell>
                    <TableCell className="text-right font-semibold">{formatINR(v.balance_amount)}</TableCell>
                    <TableCell>{formatDateIST(v.due_date)}</TableCell>
                    <TableCell><StatusBadge status={v.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={genOpen} onOpenChange={setGenOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Generate Monthly Van Fees</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            Generates van fee records for all active student transport assignments. Duplicate records for the same student and month are automatically prevented.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Month</Label>
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MONTHS.map((m, idx) => (
                    <SelectItem key={m} value={String(idx + 1)}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Year</Label>
              <Select value={year} onValueChange={setYear}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="2025">2025</SelectItem>
                  <SelectItem value="2026">2026</SelectItem>
                  <SelectItem value="2027">2027</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGenOpen(false)}>Cancel</Button>
            <Button onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending}>
              {generateMutation.isPending ? "Generating..." : "Generate Fees"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
