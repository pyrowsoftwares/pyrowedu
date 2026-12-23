import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Plus,
  Printer,
  Search,
  Sparkles,
  Users,
  AlertCircle,
  Clock,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type {
  FeeInstallment,
  StudentFeeAssignment,
  TransportAssignment,
  VanFeeRecord,
} from "@/types/database";
import { formatINR, todayIST } from "@/lib/utils";
import {
  TERM_SLOTS,
  computeRawBalance,
  formatShortDateDot,
  formatStudentFullName,
  getInstallmentByNumber,
} from "@/lib/feeLedgerUtils";
import { exportSchoolFeesWorkbook } from "@/services/feeExcelExport";
import { downloadLedgerInvoicePDF, printLedgerInvoicePDF } from "@/services/pdf";
import { invalidateAllFinanceData } from "@/lib/queryInvalidation";
import { LoadingSkeleton, StatCard, EmptyState } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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

interface EditCellState {
  assignment: StudentFeeAssignment;
  slotNumber: number;
  slotTitle: string;
  slotDueDate: string;
  existingInstallment?: FeeInstallment;
}

export function FeeTermLedger({
  canManage,
  onAddStudentFee,
}: {
  canManage: boolean;
  onAddStudentFee?: () => void;
}) {
  const { profile, school } = useAuth();
  const qc = useQueryClient();

  const [selectedClass, setSelectedClass] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Quick Term Payment Modal
  const [editState, setEditState] = useState<EditCellState | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState(todayIST());
  const [editTotalAmount, setEditTotalAmount] = useState("");
  const [editOldBalance, setEditOldBalance] = useState("");
  const [editTag, setEditTag] = useState<string>("none");
  const [editNotes, setEditNotes] = useState("");
  const [editClosedDate, setEditClosedDate] = useState("");
  const [editMarkClosed, setEditMarkClosed] = useState(false);

  const { data: classes } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data } = await supabase
        .from("classes")
        .select("id, name, code, display_order")
        .order("display_order");
      return (data ?? []) as Array<{
        id: string;
        name: string;
        code: string;
        display_order: number;
      }>;
    },
  });

  const { data: assignments, isLoading } = useQuery({
    queryKey: ["fee-ledger-assignments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_fee_assignments")
        .select(
          `*,
           students(id, admission_number, first_name, last_name, roll_number, class_id, classes(id, name, display_order), sections(name)),
           fee_installments(id, school_id, student_fee_assignment_id, installment_number, title, due_date, amount, paid_amount, paid_date, status)`
        )
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as StudentFeeAssignment[];
    },
  });

  const { data: vanExportData } = useQuery({
    queryKey: ["van-export-bundle"],
    queryFn: async () => {
      const [{ data: ta }, { data: vf }] = await Promise.all([
        supabase
          .from("transport_assignments")
          .select("*, students(id, admission_number, first_name, last_name, classes(name))")
          .eq("status", "active")
          .order("created_at", { ascending: true }),
        supabase
          .from("van_fee_records")
          .select("*, students(id, admission_number, first_name, last_name, classes(name))"),
      ]);
      return {
        transportAssignments: (ta ?? []) as unknown as TransportAssignment[],
        vanFees: (vf ?? []) as unknown as VanFeeRecord[],
        startYear: 2026,
      };
    },
  });

  const classCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of assignments ?? []) {
      const name = a.students?.classes?.name || "Unassigned";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  }, [assignments]);

  const orderedClasses = useMemo(() => {
    const list = [...(classes ?? [])].sort((a, b) => a.display_order - b.display_order);
    return list.filter((c) => (classCounts.get(c.name) ?? 0) > 0 || list.length <= 12);
  }, [classes, classCounts]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (assignments ?? []).filter((a) => {
      const className = a.students?.classes?.name || "Unassigned";
      if (selectedClass !== "ALL" && className !== selectedClass) return false;

      if (q) {
        const name = formatStudentFullName(a.students).toLowerCase();
        const adm = (a.students?.admission_number ?? "").toLowerCase();
        const notes = (a.ledger_notes ?? "").toLowerCase();
        if (!name.includes(q) && !adm.includes(q) && !notes.includes(q)) return false;
      }

      const { rawBalance, totalPaid, isAdvance, isSettled } = computeRawBalance(a);
      if (statusFilter === "pending" && !(rawBalance > 0 && totalPaid === 0)) return false;
      if (statusFilter === "partial" && !(rawBalance > 0 && totalPaid > 0)) return false;
      if (statusFilter === "closed" && !(a.fee_tag === "account_closed" || isSettled)) return false;
      if (statusFilter === "advance" && !isAdvance) return false;
      if (statusFilter === "scholarship" && a.fee_tag !== "scholarship") return false;
      if (statusFilter === "old_balance" && !(Number(a.old_balance_amount || 0) > 0)) return false;
      return true;
    });

    return list.sort((a, b) => {
      if (selectedClass === "ALL") {
        const oa = a.students?.classes?.display_order ?? 99;
        const ob = b.students?.classes?.display_order ?? 99;
        if (oa !== ob) return oa - ob;
      }
      const ra = parseInt(a.students?.roll_number || "9999", 10);
      const rb = parseInt(b.students?.roll_number || "9999", 10);
      if (ra !== rb) return ra - rb;
      return formatStudentFullName(a.students).localeCompare(formatStudentFullName(b.students));
    });
  }, [assignments, selectedClass, search, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [selectedClass, search, statusFilter, pageSize]);

  const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    if (pageSize === 0) return filteredRows;
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);
  const startIdx = pageSize === 0 ? 0 : (safePage - 1) * pageSize;

  const totals = useMemo(() => {
    let totalDue = 0;
    let totalInitial = 0;
    let totalT1 = 0;
    let totalT2 = 0;
    let totalT3 = 0;
    let totalPaid = 0;
    let totalBalance = 0;
    let closedCount = 0;
    let advanceCount = 0;
    let oldBalTotal = 0;

    for (const a of filteredRows) {
      const { netAmount, totalPaid: rowPaid, rawBalance, isAdvance } = computeRawBalance(a);
      totalDue += netAmount;
      totalInitial += Number(getInstallmentByNumber(a.fee_installments, 1)?.paid_amount || 0);
      totalT1 += Number(getInstallmentByNumber(a.fee_installments, 2)?.paid_amount || 0);
      totalT2 += Number(getInstallmentByNumber(a.fee_installments, 3)?.paid_amount || 0);
      totalT3 += Number(getInstallmentByNumber(a.fee_installments, 4)?.paid_amount || 0);
      totalPaid += rowPaid;
      totalBalance += rawBalance;
      oldBalTotal += Number(a.old_balance_amount || 0);
      if (a.fee_tag === "account_closed" || rawBalance <= 0) closedCount++;
      if (isAdvance) advanceCount++;
    }

    return {
      totalDue,
      totalInitial,
      totalT1,
      totalT2,
      totalT3,
      totalPaid,
      totalBalance,
      closedCount,
      advanceCount,
      oldBalTotal,
    };
  }, [filteredRows]);

  const openTermEditor = (assignment: StudentFeeAssignment, slotNumber: number) => {
    if (!canManage) return;
    const slot = TERM_SLOTS.find((s) => s.number === slotNumber) ?? TERM_SLOTS[0];
    const existing = getInstallmentByNumber(assignment.fee_installments, slot.number);
    setEditState({
      assignment,
      slotNumber: slot.number,
      slotTitle: slot.key,
      slotDueDate: slot.dueDate,
      existingInstallment: existing,
    });
    const currentPaid = Number(existing?.paid_amount || 0);
    setEditAmount(currentPaid > 0 ? String(currentPaid) : "");
    setEditDate(existing?.paid_date || todayIST());
    setEditTotalAmount(String(assignment.base_amount || 0));
    setEditOldBalance(String(assignment.old_balance_amount || 0));
    setEditTag(assignment.fee_tag || "none");
    setEditNotes(assignment.ledger_notes || "");
    setEditClosedDate(assignment.account_closed_date || "");
    setEditMarkClosed(assignment.fee_tag === "account_closed");
  };

  const saveTermMutation = useMutation({
    mutationFn: async () => {
      if (!editState || !profile?.school_id) throw new Error("Missing context");
      const a = editState.assignment;
      const amt = editAmount.trim() === "" ? 0 : Number(editAmount);
      if (!Number.isFinite(amt) || amt < 0) throw new Error("Payment amount must be 0 or greater.");

      const newBaseAmount = editTotalAmount.trim() === "" ? Number(a.base_amount) : Number(editTotalAmount);
      if (!Number.isFinite(newBaseAmount) || newBaseAmount < 0) {
        throw new Error("Total amount must be 0 or greater.");
      }

      const newOldBal = editOldBalance.trim() === "" ? 0 : Number(editOldBalance);
      if (!Number.isFinite(newOldBal) || newOldBal < 0) {
        throw new Error("Old balance must be 0 or greater.");
      }

      // 1. Upsert the clicked term slot in fee_installments
      const { error: instErr } = await supabase.from("fee_installments").upsert(
        {
          id: editState.existingInstallment?.id,
          school_id: profile.school_id,
          student_fee_assignment_id: a.id,
          installment_number: editState.slotNumber,
          title: editState.slotTitle,
          due_date: editState.existingInstallment?.due_date || editState.slotDueDate,
          amount: amt,
          paid_amount: amt,
          paid_date: amt > 0 ? editDate || null : null,
          status: amt > 0 ? "paid" : "pending",
        },
        { onConflict: "student_fee_assignment_id,installment_number" }
      );
      if (instErr) throw instErr;

      // 2. Recompute total paid across all 4 slots
      const otherSlotsPaid = (a.fee_installments ?? [])
        .filter((i) => i.installment_number !== editState.slotNumber)
        .reduce((sum, i) => sum + Number(i.paid_amount || 0), 0);
      const newPaidTotal = otherSlotsPaid + amt;
      const netAmount = Math.max(
        0,
        newBaseAmount - Number(a.discount_amount || 0) + Number(a.late_fee_amount || 0)
      );
      const rawBalance = netAmount - newPaidTotal;

      const resolvedTag = editMarkClosed
        ? "account_closed"
        : editTag === "none"
        ? null
        : editTag;

      const newStatus: StudentFeeAssignment["status"] =
        rawBalance <= 0 && (netAmount > 0 || resolvedTag === "account_closed")
          ? "paid"
          : newPaidTotal > 0
          ? "partial"
          : "pending";

      const { error: assignErr } = await supabase
        .from("student_fee_assignments")
        .update({
          base_amount: newBaseAmount,
          paid_amount: newPaidTotal,
          status: newStatus,
          old_balance_amount: newOldBal,
          fee_tag: resolvedTag,
          account_closed_date: resolvedTag === "account_closed" ? editClosedDate || todayIST() : null,
          ledger_notes: editNotes.trim() || null,
        })
        .eq("id", a.id);
      if (assignErr) throw assignErr;
    },
    onSuccess: () => {
      toast.success("Fee ledger updated.");
      setEditState(null);
      qc.invalidateQueries({ queryKey: ["fee-ledger-assignments"] });
      invalidateAllFinanceData(qc);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save fee entry."),
  });

  const handleExportWorkbook = () => {
    exportSchoolFeesWorkbook(assignments ?? [], "2026-27", vanExportData);
    toast.success("Downloaded FEES_2026-27.xlsx (class sheets + VAN FEE sheet).");
  };

  return (
    <div className="space-y-2.5">
      {/* Class Sheet Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setSelectedClass("ALL")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              selectedClass === "ALL"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            ALL
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                selectedClass === "ALL"
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {(assignments ?? []).length}
            </span>
          </button>
          {orderedClasses.map((cls) => {
            const count = classCounts.get(cls.name) ?? 0;
            const active = selectedClass === cls.name;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedClass(cls.name)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {cls.name}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportWorkbook}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Export Excel (.xlsx)
          </Button>
          {canManage && onAddStudentFee && (
            <Button size="sm" onClick={onAddStudentFee}>
              <Plus className="h-4 w-4" />
              Assign Fee
            </Button>
          )}
        </div>
      </div>

      {/* Live KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <StatCard
          title={selectedClass === "ALL" ? "Total Students" : `${selectedClass} Students`}
          value={filteredRows.length}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          title="Total Fee Expected"
          value={formatINR(totals.totalDue)}
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <StatCard
          title="Total Collected"
          value={formatINR(totals.totalPaid)}
          icon={<CheckCircle2 className="h-4 w-4" />}
          trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
        />
        <StatCard
          title="Total Balance"
          value={
            totals.totalBalance < 0
              ? `Advance ${formatINR(Math.abs(totals.totalBalance))}`
              : formatINR(totals.totalBalance)
          }
          icon={<Clock className="h-4 w-4" />}
          trendColor="text-amber-600 dark:text-amber-400 bg-amber-500/10"
        />
        <StatCard
          title="A/C Closed"
          value={totals.closedCount}
          icon={<Sparkles className="h-4 w-4" />}
          trendColor="text-sky-600 dark:text-sky-400 bg-sky-500/10"
        />
      </div>

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="p-2.5 flex flex-wrap gap-2.5 items-center justify-between">
          <div className="flex flex-wrap gap-3 items-center flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
              <Input
                placeholder="Search student name, admission #, or remark..."
                className="pl-9 h-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-48 h-9">
                <SelectValue placeholder="All Students" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Students</SelectItem>
                <SelectItem value="pending">Pending (No Payment)</SelectItem>
                <SelectItem value="partial">Partial Balance Due</SelectItem>
                <SelectItem value="closed">A/C Closed / Settled</SelectItem>
                <SelectItem value="advance">Overpaid / Advance</SelectItem>
                <SelectItem value="scholarship">Scholarship</SelectItem>
                <SelectItem value="old_balance">Has Old Balance</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {totals.advanceCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2.5 py-1 text-sky-700 dark:text-sky-300 font-medium">
                <AlertCircle className="h-3.5 w-3.5" />
                {totals.advanceCount} Advance credit
              </span>
            )}
            {totals.oldBalTotal > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-amber-700 dark:text-amber-300 font-medium">
                Old Bal: {formatINR(totals.oldBalTotal)}
              </span>
            )}
            {canManage && <span className="hidden md:inline">Click any term cell to record/edit</span>}
          </div>
        </CardContent>
      </Card>

      {/* Excel-Style Grouped Term Ledger Table */}
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSkeleton rows={8} />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              title="No student fee records match"
              description="Try selecting another class tab or clearing your search filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="bg-muted/70 border-b border-border text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <th className="px-2 py-2.5 text-center border-r border-border w-9">
                      #
                    </th>
                    <th className="px-2.5 py-2.5 text-left border-r border-border min-w-[155px]">
                      Student
                    </th>
                    {selectedClass === "ALL" && (
                      <th className="px-1.5 py-2.5 text-center border-r border-border whitespace-nowrap">
                        Class
                      </th>
                    )}
                    <th className="px-2 py-2.5 text-right border-r border-border whitespace-nowrap">
                      Total
                    </th>
                    {TERM_SLOTS.map((slot) => (
                      <th
                        key={slot.key}
                        className="px-2 py-2 text-right border-r border-border bg-primary/5 text-foreground whitespace-nowrap"
                      >
                        <div>{slot.label}</div>
                        <div className="text-[9px] font-normal text-muted-foreground normal-case">
                          Amt / Date
                        </div>
                      </th>
                    ))}
                    <th className="px-2 py-2.5 text-right border-r border-border whitespace-nowrap">
                      Paid
                    </th>
                    <th className="px-2 py-2.5 text-right border-r border-border whitespace-nowrap">
                      Balance
                    </th>
                    <th className="px-2 py-2.5 text-left border-r border-border whitespace-nowrap">
                      Status
                    </th>
                    <th className="px-1.5 py-2.5 text-center whitespace-nowrap">
                      Invoice
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {paginatedRows.map((row, idx) => {
                    const { netAmount, totalPaid, rawBalance, isAdvance, isSettled } =
                      computeRawBalance(row);
                    const isClosed = row.fee_tag === "account_closed";
                    const isScholar = row.fee_tag === "scholarship";
                    const oldBal = Number(row.old_balance_amount || 0);

                    return (
                      <tr
                        key={row.id}
                        className={`transition-colors hover:bg-muted/35 ${
                          isClosed ? "bg-emerald-500/[0.03]" : ""
                        }`}
                      >
                        <td className="px-2 py-1.5 text-center font-medium text-muted-foreground border-r border-border/60">
                          {startIdx + idx + 1}
                        </td>
                        <td className="px-2.5 py-1.5 border-r border-border/60">
                          <div className="font-semibold text-foreground leading-tight truncate max-w-[180px]" title={formatStudentFullName(row.students)}>
                            {formatStudentFullName(row.students)}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 mt-0.5">
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {row.students?.admission_number}
                            </span>
                            {isScholar && (
                              <Badge
                                variant="secondary"
                                className="text-[9px] px-1 py-0 h-3.5 bg-violet-500/15 text-violet-700 dark:text-violet-300 border-0"
                              >
                                Scholar
                              </Badge>
                            )}
                            {oldBal > 0 && (
                              <Badge
                                variant="secondary"
                                className="text-[9px] px-1 py-0 h-3.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border-0"
                              >
                                Old {formatINR(oldBal)}
                              </Badge>
                            )}
                          </div>
                        </td>
                        {selectedClass === "ALL" && (
                          <td className="px-1.5 py-1.5 text-center border-r border-border/60 whitespace-nowrap">
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-semibold">
                              {row.students?.classes?.name || "-"}
                            </Badge>
                          </td>
                        )}
                        <td className="px-2 py-1.5 text-right font-semibold text-foreground border-r border-border/60 whitespace-nowrap">
                          {formatINR(netAmount)}
                        </td>

                        {TERM_SLOTS.map((slot) => {
                          const inst = getInstallmentByNumber(row.fee_installments, slot.number);
                          const paidAmt = Number(inst?.paid_amount || 0);
                          const paidDate = formatShortDateDot(inst?.paid_date);
                          return (
                            <td
                              key={slot.key}
                              onClick={() => openTermEditor(row, slot.number)}
                              title={
                                canManage
                                  ? `Click to record or edit ${slot.key} for ${formatStudentFullName(
                                      row.students
                                    )}`
                                  : undefined
                              }
                              className={`px-2 py-1.5 text-right border-r border-border/60 whitespace-nowrap transition-colors ${
                                canManage ? "cursor-pointer hover:bg-primary/10" : ""
                              }`}
                            >
                              {paidAmt > 0 ? (
                                <div className="leading-tight">
                                  <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    {formatINR(paidAmt)}
                                  </div>
                                  <div className="text-[9.5px] text-muted-foreground">
                                    {paidDate || "—"}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-muted-foreground/40 text-xs">
                                  {canManage ? "+" : "—"}
                                </span>
                              )}
                            </td>
                          );
                        })}

                        <td className="px-2 py-1.5 text-right font-bold text-foreground border-r border-border/60 whitespace-nowrap bg-muted/20">
                          {formatINR(totalPaid)}
                        </td>
                        <td
                          className={`px-2 py-1.5 text-right font-bold border-r border-border/60 whitespace-nowrap ${
                            isAdvance
                              ? "text-sky-600 dark:text-sky-400 bg-sky-500/[0.06]"
                              : isSettled
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {isAdvance ? (
                            <span>Adv {formatINR(Math.abs(rawBalance))}</span>
                          ) : (
                            formatINR(rawBalance)
                          )}
                        </td>
                        <td className="px-2 py-1.5 border-r border-border/60 whitespace-nowrap">
                          {isClosed ? (
                            <div className="flex flex-col gap-0.5 leading-tight">
                              <Badge className="w-fit text-[9.5px] px-1.5 py-0 h-4 bg-emerald-600 hover:bg-emerald-600 text-white">
                                A/C Closed
                              </Badge>
                              {row.account_closed_date && (
                                <span className="text-[9.5px] text-muted-foreground">
                                  {formatShortDateDot(row.account_closed_date)}
                                </span>
                              )}
                            </div>
                          ) : isAdvance ? (
                            <Badge className="w-fit text-[9.5px] px-1.5 py-0 h-4 bg-sky-600 hover:bg-sky-600 text-white">
                              Advance
                            </Badge>
                          ) : row.ledger_notes && !isScholar ? (
                            <span className="text-[10.5px] text-muted-foreground">
                              {row.ledger_notes}
                            </span>
                          ) : rawBalance > 0 && totalPaid === 0 ? (
                            <span className="text-[10.5px] text-rose-600 dark:text-rose-400 font-medium">
                              Unpaid
                            </span>
                          ) : rawBalance > 0 ? (
                            <span className="text-[10.5px] text-amber-600 dark:text-amber-400 font-medium">
                              Due
                            </span>
                          ) : (
                            <span className="text-[10.5px] text-emerald-600 dark:text-emerald-400 font-medium">
                              Settled
                            </span>
                          )}
                        </td>
                        <td className="px-1.5 py-1.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-primary hover:text-primary"
                              title="Print Fee Invoice / Receipt"
                              onClick={() => printLedgerInvoicePDF(row, school, "2026-27")}
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              title="Download Fee Invoice PDF"
                              onClick={() => downloadLedgerInvoicePDF(row, school, "2026-27")}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {/* Totals Footer Row */}
                <tfoot>
                  <tr className="bg-muted/80 border-t-2 border-border font-bold text-foreground">
                    <td className="px-2 py-2.5 border-r border-border" />
                    <td className="px-2.5 py-2.5 border-r border-border uppercase tracking-wide text-[10.5px]">
                      Total ({filteredRows.length})
                    </td>
                    {selectedClass === "ALL" && (
                      <td className="px-1.5 py-2.5 border-r border-border" />
                    )}
                    <td className="px-2 py-2.5 text-right border-r border-border whitespace-nowrap">
                      {formatINR(totals.totalDue)}
                    </td>
                    <td className="px-2 py-2.5 text-right border-r border-border text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatINR(totals.totalInitial)}
                    </td>
                    <td className="px-2 py-2.5 text-right border-r border-border text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatINR(totals.totalT1)}
                    </td>
                    <td className="px-2 py-2.5 text-right border-r border-border text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatINR(totals.totalT2)}
                    </td>
                    <td className="px-2 py-2.5 text-right border-r border-border text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatINR(totals.totalT3)}
                    </td>
                    <td className="px-2 py-2.5 text-right border-r border-border whitespace-nowrap">
                      {formatINR(totals.totalPaid)}
                    </td>
                    <td className="px-2 py-2.5 text-right border-r border-border whitespace-nowrap text-amber-700 dark:text-amber-400">
                      {totals.totalBalance < 0
                        ? `Adv ${formatINR(Math.abs(totals.totalBalance))}`
                        : formatINR(totals.totalBalance)}
                    </td>
                    <td className="px-2 py-2.5 text-[10.5px] text-muted-foreground border-r border-border whitespace-nowrap">
                      {totals.closedCount} Closed
                    </td>
                    <td className="px-1.5 py-2.5" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {filteredRows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span>
                  Showing{" "}
                  <strong className="text-foreground">
                    {startIdx + 1}–{Math.min(startIdx + paginatedRows.length, filteredRows.length)}
                  </strong>{" "}
                  of <strong className="text-foreground">{filteredRows.length}</strong> students
                </span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(v) => setPageSize(parseInt(v, 10))}
                >
                  <SelectTrigger className="h-7 w-[92px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">10 / page</SelectItem>
                    <SelectItem value="20">20 / page</SelectItem>
                    <SelectItem value="50">50 / page</SelectItem>
                    <SelectItem value="0">Show All</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <span className="px-2 font-medium text-foreground">
                  Page {safePage} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick Term Payment Editor Modal */}
      <Dialog open={!!editState} onOpenChange={(open) => !open && setEditState(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Edit {editState?.slotTitle} —{" "}
              {editState ? formatStudentFullName(editState.assignment.students) : ""}
            </DialogTitle>
          </DialogHeader>

          {editState && (
            <div className="space-y-4">
              <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs flex justify-between">
                <span className="text-muted-foreground">
                  Class:{" "}
                  <strong className="text-foreground">
                    {editState.assignment.students?.classes?.name || "-"}
                  </strong>
                </span>
                <span className="text-muted-foreground">
                  Adm #:{" "}
                  <strong className="text-foreground font-mono">
                    {editState.assignment.students?.admission_number}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{editState.slotTitle} Amount (₹)</Label>
                  <Input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Payment Date</Label>
                  <Input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-border pt-3">
                <div className="space-y-1.5">
                  <Label>Total Annual Fee (₹)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={editTotalAmount}
                    onChange={(e) => setEditTotalAmount(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Old Balance (₹)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={editOldBalance}
                    onChange={(e) => setEditOldBalance(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Category Tag</Label>
                  <Select
                    value={editTag}
                    onValueChange={(v) => {
                      setEditTag(v);
                      if (v === "account_closed") setEditMarkClosed(true);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Regular</SelectItem>
                      <SelectItem value="scholarship">Scholarship</SelectItem>
                      <SelectItem value="account_closed">A/C Closed</SelectItem>
                      <SelectItem value="concession">Concession</SelectItem>
                      <SelectItem value="rte">RTE</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Remarks</Label>
                  <Input
                    placeholder="Optional note..."
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium">Mark Account Closed (A/C)</p>
                  <p className="text-xs text-muted-foreground">
                    Flags this student&apos;s fee account as settled/closed.
                  </p>
                </div>
                <Switch checked={editMarkClosed} onCheckedChange={setEditMarkClosed} />
              </div>

              {editMarkClosed && (
                <div className="space-y-1.5">
                  <Label>Closure Date</Label>
                  <Input
                    type="date"
                    value={editClosedDate}
                    onChange={(e) => setEditClosedDate(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            {editState && (
              <div className="inline-flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => printLedgerInvoicePDF(editState.assignment, school, "2026-27")}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Invoice
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => downloadLedgerInvoicePDF(editState.assignment, school, "2026-27")}
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </Button>
              </div>
            )}
            <div className="inline-flex items-center gap-2">
              <Button variant="outline" onClick={() => setEditState(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => saveTermMutation.mutate()}
                disabled={saveTermMutation.isPending}
              >
                {saveTermMutation.isPending ? "Saving..." : "Save Entry"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
