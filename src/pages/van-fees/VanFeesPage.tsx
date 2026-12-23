import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarPlus, Bus, Users, Route, IndianRupee, Search, Trash2, CreditCard } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { VanFeeRecord } from "@/types/database";
import { formatINR, formatDateIST } from "@/lib/utils";
import { PageHeader, LoadingSkeleton, StatCard, EmptyState, StatusBadge, PaginationBar } from "@/components/common/PagePrimitives";
import { VanFeeMatrix } from "@/pages/van-fees/VanFeeMatrix";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  const navigate = useNavigate();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "accountant", "transport_manager"]);

  const now = new Date();
  const [genOpen, setGenOpen] = useState(false);
  const checkedPeriodsRef = useRef<Set<string>>(new Set());
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [filterMonth, setFilterMonth] = useState(String(now.getMonth() + 1));
  const [filterYear, setFilterYear] = useState(String(now.getFullYear()));
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [routeFilter, setRouteFilter] = useState("all");
  const [page, setPage] = useState(1);
  const pageSize = 10;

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
    queryKey: ["van-fees", statusFilter, routeFilter, filterMonth, filterYear],
    queryFn: async () => {
      if (canManage && filterMonth !== "all" && filterYear !== "all") {
        const key = `${filterYear}-${filterMonth}`;
        if (!checkedPeriodsRef.current.has(key)) {
          checkedPeriodsRef.current.add(key);
          await supabase.rpc("rpc_generate_monthly_van_fees", {
            p_month: parseInt(filterMonth, 10),
            p_year: parseInt(filterYear, 10),
          });
        }
      }

      let q = supabase
        .from("van_fee_records")
        .select("*, students(id, admission_number, first_name, last_name, classes(name)), transport_routes(route_name)")
        .order("billing_year", { ascending: false })
        .order("billing_month", { ascending: false });
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      if (routeFilter !== "all") q = q.eq("route_id", routeFilter);
      if (filterMonth !== "all") q = q.eq("billing_month", parseInt(filterMonth, 10));
      if (filterYear !== "all") q = q.eq("billing_year", parseInt(filterYear, 10));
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
      qc.invalidateQueries({ queryKey: ["pending-van-fees"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: () => toast.error("Unable to generate van fees. Please try again."),
  });

  const deleteVanFeeMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("van_fee_records").delete().eq("id", id).eq("paid_amount", 0);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Unpaid van fee record deleted.");
      qc.invalidateQueries({ queryKey: ["van-fees"] });
      qc.invalidateQueries({ queryKey: ["pending-van-fees"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to delete van fee record."),
  });

  const filteredVanFees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return vanFees ?? [];
    return (vanFees ?? []).filter((v) => {
      const name = `${v.students?.first_name ?? ""} ${v.students?.last_name ?? ""}`.toLowerCase();
      const adm = (v.students?.admission_number ?? "").toLowerCase();
      return name.includes(q) || adm.includes(q);
    });
  }, [vanFees, search]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, routeFilter, filterMonth, filterYear]);

  const paginatedVanFees = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredVanFees.slice(start, start + pageSize);
  }, [filteredVanFees, page]);

  const collected = filteredVanFees.reduce((s, r) => s + Number(r.paid_amount), 0);
  const pending = filteredVanFees
    .filter((r) => r.status !== "waived")
    .reduce((s, r) => s + Number(r.balance_amount), 0);
  const periodTitle =
    filterMonth === "all"
      ? filterYear === "all"
        ? "All Periods"
        : `Year ${filterYear}`
      : `${MONTHS[parseInt(filterMonth, 10) - 1]}${filterYear === "all" ? "" : ` ${filterYear}`}`;

  return (
    <div className="space-y-2.5">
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

      <Tabs defaultValue="matrix" className="space-y-2.5">
        <TabsList>
          <TabsTrigger value="matrix">Yearly Matrix (JUN–MAR)</TabsTrigger>
          <TabsTrigger value="monthly">Monthly List & Filters</TabsTrigger>
        </TabsList>

        <TabsContent value="matrix" className="mt-2">
          <VanFeeMatrix canManage={canManage} />
        </TabsContent>

        <TabsContent value="monthly" className="space-y-2.5 mt-2">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <StatCard title="Students Using Transport" value={activeTransportCount ?? 0} icon={<Users className="h-5 w-5" />} />
        <StatCard title={`${periodTitle} Collection`} value={formatINR(collected)} icon={<IndianRupee className="h-5 w-5" />} trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10" />
        <StatCard title={`${periodTitle} Pending`} value={formatINR(pending)} icon={<Bus className="h-5 w-5" />} trendColor="text-amber-600 dark:text-amber-400 bg-amber-500/10" />
        <StatCard title="Active Routes" value={(routes ?? []).length} icon={<Route className="h-5 w-5" />} />
      </div>

      <Card>
        <CardContent className="p-4 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
            <Input
              placeholder="Search student name or admission #..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={filterMonth} onValueChange={setFilterMonth}>
            <SelectTrigger className="w-40"><SelectValue placeholder="All Months" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Months</SelectItem>
              {MONTHS.map((m, idx) => (
                <SelectItem key={m} value={String(idx + 1)}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterYear} onValueChange={setFilterYear}>
            <SelectTrigger className="w-32"><SelectValue placeholder="Year" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Years</SelectItem>
              <SelectItem value="2025">2025</SelectItem>
              <SelectItem value="2026">2026</SelectItem>
              <SelectItem value="2027">2027</SelectItem>
            </SelectContent>
          </Select>
          <Select value={routeFilter} onValueChange={setRouteFilter}>
            <SelectTrigger className="w-44"><SelectValue placeholder="All Routes" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Routes</SelectItem>
              {(routes ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.route_name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40"><SelectValue placeholder="Payment Status" /></SelectTrigger>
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
          ) : filteredVanFees.length === 0 ? (
            <EmptyState title="No van fees found" description="Adjust month/year filters or generate monthly van fees." />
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
                  {canManage && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedVanFees.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-medium">
                      {v.students?.first_name} {v.students?.last_name}
                      <div className="text-xs text-muted-foreground font-mono">{v.students?.admission_number}</div>
                    </TableCell>
                    <TableCell>{v.transport_routes?.route_name || "-"}</TableCell>
                    <TableCell>{v.billing_period_label}</TableCell>
                    <TableCell className="text-right">
                      <div>{formatINR(v.net_amount)}</div>
                      {Number(v.late_fee_amount) > 0 && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400">
                          incl. {formatINR(v.late_fee_amount)} prev unpaid
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-emerald-600 dark:text-emerald-400">{formatINR(v.paid_amount)}</TableCell>
                    <TableCell className="text-right font-semibold">{formatINR(v.balance_amount)}</TableCell>
                    <TableCell>{formatDateIST(v.due_date)}</TableCell>
                    <TableCell>
                      <StatusBadge status={v.status === "pending" ? "not_paid" : v.status} />
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right space-x-1">
                        {Number(v.balance_amount) > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              navigate(
                                `/fees?collectStudentId=${v.student_id}&collectVanFeeId=${v.id}&collectBalance=${v.balance_amount}`
                              )
                            }
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Collect
                          </Button>
                        )}
                        {Number(v.paid_amount) === 0 && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Delete unpaid van fee record"
                            onClick={() => deleteVanFeeMutation.mutate(v.id)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={filteredVanFees.length}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>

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
