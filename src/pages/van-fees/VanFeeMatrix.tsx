import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bus,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Printer,
  Search,
  Users,
  CalendarDays,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { TransportAssignment, VanFeeRecord } from "@/types/database";
import { formatINR } from "@/lib/utils";
import { VAN_ACADEMIC_MONTHS, formatStudentFullName } from "@/lib/feeLedgerUtils";
import { exportVanFeesWorkbook } from "@/services/feeExcelExport";
import { downloadVanFeeStatementPDF, printVanFeeStatementPDF } from "@/services/pdf";
import { LoadingSkeleton, StatCard, EmptyState, PaginationBar } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface EditVanCellState {
  assignment: TransportAssignment;
  month: number;
  year: number;
  monthLabel: string;
  existingRecord?: VanFeeRecord;
}

export function VanFeeMatrix({ canManage }: { canManage: boolean }) {
  const { profile, school } = useAuth();
  const qc = useQueryClient();

  const [startYear, setStartYear] = useState(2026);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [editCell, setEditCell] = useState<EditVanCellState | null>(null);
  const [editPaidAmount, setEditPaidAmount] = useState("");

  const { data: transportAssignments, isLoading: loadingTA } = useQuery({
    queryKey: ["transport-assignments-matrix"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transport_assignments")
        .select(
          "*, students(id, admission_number, first_name, last_name, classes(name)), transport_routes(id, route_name)"
        )
        .eq("status", "active")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as TransportAssignment[];
    },
  });

  const { data: vanFees, isLoading: loadingVF } = useQuery({
    queryKey: ["van-fees-matrix", startYear],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("van_fee_records")
        .select("*")
        .in("billing_year", [startYear, startYear + 1]);
      if (error) throw error;
      return (data ?? []) as VanFeeRecord[];
    },
  });

  const recordMap = useMemo(() => {
    const map = new Map<string, VanFeeRecord>();
    for (const vf of vanFees ?? []) {
      map.set(`${vf.student_id}-${vf.billing_year}-${vf.billing_month}`, vf);
    }
    return map;
  }, [vanFees]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return transportAssignments ?? [];
    return (transportAssignments ?? []).filter((ta) => {
      const name = (ta.sibling_group_label || formatStudentFullName(ta.students)).toLowerCase();
      const cls = (ta.sibling_classes_label || ta.students?.classes?.name || "").toLowerCase();
      const adm = (ta.students?.admission_number || "").toLowerCase();
      return name.includes(q) || cls.includes(q) || adm.includes(q);
    });
  }, [transportAssignments, search]);

  useEffect(() => {
    setPage(1);
  }, [search, startYear]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, page]);
  const startIdx = (page - 1) * pageSize;

  const summary = useMemo(() => {
    let monthlyExpected = 0;
    let totalCollected = 0;
    let paidCells = 0;
    const monthTotals = new Map<number, number>();

    for (const m of VAN_ACADEMIC_MONTHS) monthTotals.set(m.month, 0);

    for (const ta of filteredRows) {
      monthlyExpected += Number(ta.monthly_fee || 0);
      for (const m of VAN_ACADEMIC_MONTHS) {
        const y = startYear + m.yearOffset;
        const rec = recordMap.get(`${ta.student_id}-${y}-${m.month}`);
        const paid = Number(rec?.paid_amount || 0);
        if (paid > 0) {
          totalCollected += paid;
          paidCells++;
          monthTotals.set(m.month, (monthTotals.get(m.month) ?? 0) + paid);
        }
      }
    }
    return { monthlyExpected, totalCollected, paidCells, monthTotals };
  }, [filteredRows, recordMap, startYear]);

  const openEditor = (
    ta: TransportAssignment,
    month: number,
    monthLabel: string,
    yearOffset: number
  ) => {
    if (!canManage) return;
    const year = startYear + yearOffset;
    const existing = recordMap.get(`${ta.student_id}-${year}-${month}`);
    setEditCell({
      assignment: ta,
      month,
      year,
      monthLabel: `${monthLabel} ${year}`,
      existingRecord: existing,
    });
    const currentPaid = Number(existing?.paid_amount || 0);
    setEditPaidAmount(currentPaid > 0 ? String(currentPaid) : String(ta.monthly_fee || 0));
  };

  const saveCellMutation = useMutation({
    mutationFn: async () => {
      if (!editCell || !profile?.school_id) throw new Error("Missing context");
      const paid = editPaidAmount.trim() === "" ? 0 : Number(editPaidAmount);
      if (!Number.isFinite(paid) || paid < 0) throw new Error("Amount must be 0 or greater.");

      const ta = editCell.assignment;
      const base = Number(ta.monthly_fee || 0);

      if (paid === 0 && editCell.existingRecord) {
        const { error } = await supabase
          .from("van_fee_records")
          .delete()
          .eq("id", editCell.existingRecord.id);
        if (error) throw error;
        return;
      }

      if (paid === 0 && !editCell.existingRecord) return;

      const status: VanFeeRecord["status"] = paid >= base ? "paid" : "partial";
      const dueDate = `${editCell.year}-${String(editCell.month).padStart(2, "0")}-10`;

      const { error } = await supabase.from("van_fee_records").upsert(
        {
          id: editCell.existingRecord?.id,
          school_id: profile.school_id,
          student_id: ta.student_id,
          transport_assignment_id: ta.id,
          route_id: ta.route_id,
          billing_month: editCell.month,
          billing_year: editCell.year,
          billing_period_label: editCell.monthLabel,
          frequency: "monthly",
          base_amount: base,
          discount_amount: 0,
          late_fee_amount: 0,
          paid_amount: paid,
          due_date: dueDate,
          status,
        },
        { onConflict: "school_id,student_id,billing_month,billing_year" }
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Van fee updated.");
      setEditCell(null);
      qc.invalidateQueries({ queryKey: ["van-fees-matrix"] });
      qc.invalidateQueries({ queryKey: ["van-fees"] });
      qc.invalidateQueries({ queryKey: ["van-export-bundle"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save van fee."),
  });

  const handleExport = () => {
    exportVanFeesWorkbook(transportAssignments ?? [], vanFees ?? [], startYear);
    toast.success(`Downloaded VAN_FEE_${startYear}-${String(startYear + 1).slice(2)}.xlsx`);
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <StatCard
          title="Van Students / Groups"
          value={filteredRows.length}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          title="Monthly Expected"
          value={formatINR(summary.monthlyExpected)}
          icon={<Bus className="h-4 w-4" />}
        />
        <StatCard
          title={`Collected (${startYear}-${String(startYear + 1).slice(2)})`}
          value={formatINR(summary.totalCollected)}
          icon={<IndianRupee className="h-4 w-4" />}
          trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
        />
        <StatCard
          title="Months Paid (Entries)"
          value={summary.paidCells}
          icon={<CalendarDays className="h-4 w-4" />}
          trendColor="text-sky-600 dark:text-sky-400 bg-sky-500/10"
        />
      </div>

      <Card>
        <CardContent className="p-2.5 flex flex-wrap gap-2.5 items-center justify-between">
          <div className="flex flex-wrap gap-3 items-center flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
              <Input
                placeholder="Search student, sibling group, or class..."
                className="pl-9 h-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={String(startYear)} onValueChange={(v) => setStartYear(parseInt(v, 10))}>
              <SelectTrigger className="w-40 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2025">AY 2025-26</SelectItem>
                <SelectItem value="2026">AY 2026-27</SelectItem>
                <SelectItem value="2027">AY 2027-28</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            {canManage && (
              <span className="hidden md:inline text-xs text-muted-foreground mr-1">
                Click any month cell to record/edit
              </span>
            )}
            <Button variant="outline" size="sm" onClick={handleExport}>
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Export Excel (.xlsx)
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {loadingTA || loadingVF ? (
            <LoadingSkeleton rows={8} />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              title="No van fee assignments found"
              description="Assign students to transport routes to track monthly van fees here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="bg-muted/70 border-b border-border text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <th className="sticky left-0 z-20 bg-muted/95 px-2.5 py-2.5 text-center border-r border-border w-12">
                      S.No
                    </th>
                    <th className="sticky left-12 z-20 bg-muted/95 px-3 py-2.5 text-left border-r border-border min-w-[210px]">
                      Student / Sibling Group
                    </th>
                    <th className="px-2.5 py-2.5 text-center border-r border-border whitespace-nowrap">
                      Class
                    </th>
                    <th className="px-2.5 py-2.5 text-right border-r border-border whitespace-nowrap">
                      Monthly Amt
                    </th>
                    {VAN_ACADEMIC_MONTHS.map((m) => (
                      <th
                        key={m.short}
                        className="px-2 py-2.5 text-center border-r border-border/60 whitespace-nowrap min-w-[66px]"
                      >
                        <div>{m.short}</div>
                        <div className="text-[9px] font-normal opacity-75">
                          {String(startYear + m.yearOffset).slice(2)}
                        </div>
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-right border-r border-border whitespace-nowrap bg-primary/5 text-foreground">
                      Total Paid
                    </th>
                    <th className="px-2 py-2.5 text-center whitespace-nowrap">
                      Print
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {paginatedRows.map((ta, idx) => {
                    const displayName = ta.sibling_group_label || formatStudentFullName(ta.students);
                    const displayClass = ta.sibling_classes_label || ta.students?.classes?.name || "-";
                    const isSibling = displayName.includes("/") || displayClass.includes("/");
                    let rowTotal = 0;

                    return (
                      <tr key={ta.id} className="hover:bg-muted/35 transition-colors">
                        <td className="sticky left-0 z-10 bg-card px-2.5 py-1.5 text-center font-medium text-muted-foreground border-r border-border/60">
                          {startIdx + idx + 1}
                        </td>
                        <td className="sticky left-12 z-10 bg-card px-3 py-2 border-r border-border/60">
                          <div className="font-semibold text-foreground whitespace-nowrap">
                            {displayName}
                          </div>
                          {isSibling && (
                            <Badge
                              variant="secondary"
                              className="text-[9px] px-1.5 py-0 h-4 mt-0.5 bg-sky-500/15 text-sky-700 dark:text-sky-300 border-0"
                            >
                              Sibling Group
                            </Badge>
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-center border-r border-border/60 whitespace-nowrap">
                          <Badge variant="outline" className="text-[10px] font-semibold">
                            {displayClass}
                          </Badge>
                        </td>
                        <td className="px-2.5 py-2 text-right font-semibold text-foreground border-r border-border/60 whitespace-nowrap">
                          {formatINR(ta.monthly_fee)}
                        </td>

                        {VAN_ACADEMIC_MONTHS.map((m) => {
                          const y = startYear + m.yearOffset;
                          const rec = recordMap.get(`${ta.student_id}-${y}-${m.month}`);
                          const paid = Number(rec?.paid_amount || 0);
                          rowTotal += paid;
                          const isPartial = paid > 0 && paid < Number(ta.monthly_fee || 0);
                          return (
                            <td
                              key={m.short}
                              onClick={() => openEditor(ta, m.month, m.label, m.yearOffset)}
                              title={
                                canManage
                                  ? `Click to edit ${m.label} ${y} (Expected: ${formatINR(ta.monthly_fee)})`
                                  : undefined
                              }
                              className={`px-1.5 py-1.5 text-center border-r border-border/50 whitespace-nowrap transition-colors ${
                                canManage ? "cursor-pointer hover:bg-primary/10" : ""
                              }`}
                            >
                              {paid > 0 ? (
                                <span
                                  className={`inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                                    isPartial
                                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                      : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  }`}
                                >
                                  {paid}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/40">{canManage ? "+" : "—"}</span>
                              )}
                            </td>
                          );
                        })}

                        <td className="px-3 py-2 text-right font-bold text-foreground border-r border-border/60 whitespace-nowrap bg-muted/20">
                          {formatINR(rowTotal)}
                        </td>
                        <td className="px-2 py-1.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-primary hover:text-primary"
                              title="Print Van Fee Statement"
                              onClick={() => printVanFeeStatementPDF(ta, vanFees ?? [], startYear, school)}
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              title="Download Van Fee PDF"
                              onClick={() => downloadVanFeeStatementPDF(ta, vanFees ?? [], startYear, school)}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/80 border-t-2 border-border font-bold text-foreground">
                    <td className="sticky left-0 z-10 bg-muted/95 px-2.5 py-2.5 border-r border-border" />
                    <td className="sticky left-12 z-10 bg-muted/95 px-3 py-2.5 border-r border-border uppercase tracking-wide text-[11px]">
                      Monthly Total ({filteredRows.length})
                    </td>
                    <td className="px-2.5 py-2.5 border-r border-border" />
                    <td className="px-2.5 py-2.5 text-right border-r border-border whitespace-nowrap">
                      {formatINR(summary.monthlyExpected)}
                    </td>
                    {VAN_ACADEMIC_MONTHS.map((m) => (
                      <td
                        key={m.short}
                        className="px-1.5 py-2.5 text-center border-r border-border/50 text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                      >
                        {(summary.monthTotals.get(m.month) ?? 0) > 0
                          ? formatINR(summary.monthTotals.get(m.month) ?? 0)
                          : "—"}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-right border-r border-border whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                      {formatINR(summary.totalCollected)}
                    </td>
                    <td className="px-2 py-2.5" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={filteredRows.length}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>

      {/* Quick Van Fee Month Payment Dialog */}
      <Dialog open={!!editCell} onOpenChange={(open) => !open && setEditCell(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editCell?.monthLabel} —{" "}
              {editCell
                ? editCell.assignment.sibling_group_label ||
                  formatStudentFullName(editCell.assignment.students)
                : ""}
            </DialogTitle>
          </DialogHeader>
          {editCell && (
            <div className="space-y-4">
              <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs flex justify-between">
                <span>
                  Class:{" "}
                  <strong>
                    {editCell.assignment.sibling_classes_label ||
                      editCell.assignment.students?.classes?.name ||
                      "-"}
                  </strong>
                </span>
                <span>
                  Standard Rate: <strong>{formatINR(editCell.assignment.monthly_fee)}</strong>
                </span>
              </div>
              <div className="space-y-1.5">
                <Label>Amount Paid (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="Enter 0 to clear / mark unpaid"
                  value={editPaidAmount}
                  onChange={(e) => setEditPaidAmount(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  Enter a custom amount for partial payments or mid-year rate changes, or 0 to clear.
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditCell(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => saveCellMutation.mutate()}
              disabled={saveCellMutation.isPending}
            >
              {saveCellMutation.isPending ? "Saving..." : "Save Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
