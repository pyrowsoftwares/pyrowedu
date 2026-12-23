import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, IndianRupee, CreditCard, CheckCircle2, Download, Search, Trash2, Tag } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  parseNonNegativeNumber,
  parsePositiveNumber,
  validateRequiredText,
} from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import type { FeeStructure, Receipt, StudentFeeAssignment, VanFeeRecord } from "@/types/database";
import { formatINR, formatDateIST, todayIST, downloadCSV } from "@/lib/utils";
import { invalidateAllFinanceData } from "@/lib/queryInvalidation";
import { downloadReceiptPDF } from "@/services/pdf";
import { PageHeader, LoadingSkeleton, StatCard, StatusBadge, EmptyState } from "@/components/common/PagePrimitives";
import { FeeTermLedger } from "@/pages/fees/FeeTermLedger";
import { StudentCombobox } from "@/components/common/StudentCombobox";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function SchoolFeesPage() {
  const { profile, school, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "accountant"]);

  const [structOpen, setStructOpen] = useState(false);
  const [structName, setStructName] = useState("");
  const [structClassId, setStructClassId] = useState("");
  const [structYearId, setStructYearId] = useState("");
  const [structFreq, setStructFreq] = useState<"monthly" | "quarterly" | "annual" | "one_time">("annual");
  const [structItems, setStructItems] = useState<Array<{ category_id: string; amount: string }>>([]);

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignMode, setAssignMode] = useState<"student" | "class">("student");
  const [assignStudentId, setAssignStudentId] = useState("");
  const [assignClassId, setAssignClassId] = useState("");
  const [assignStructureId, setAssignStructureId] = useState("");
  const [assignTitle, setAssignTitle] = useState("Tuition Fee");
  const [assignAmount, setAssignAmount] = useState("15000");
  const [assignDiscount, setAssignDiscount] = useState("0");
  const [assignLateFee, setAssignLateFee] = useState("0");
  const [assignDueDate, setAssignDueDate] = useState(todayIST());

  // Filters & Category/Discount management
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [classFilter, setClassFilter] = useState("all");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [discountName, setDiscountName] = useState("");
  const [discountType, setDiscountType] = useState<"fixed" | "percentage">("fixed");
  const [discountValue, setDiscountValue] = useState("");

  // 2-Step Unified Collect Payment Modal (School Fees + Van Fees -> Invoice -> Payment & Receipt)
  const [searchParams, setSearchParams] = useSearchParams();
  const [payOpen, setPayOpen] = useState(false);
  const [payStep, setPayStep] = useState(1);
  const [payStudentId, setPayStudentId] = useState("");
  const [selectedSchoolFeeIds, setSelectedSchoolFeeIds] = useState<string[]>([]);
  const [selectedVanFeeIds, setSelectedVanFeeIds] = useState<string[]>([]);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"cash" | "upi" | "bank_transfer" | "cheque" | "card">("upi");
  const [payRef, setPayRef] = useState("");
  const [idemKey, setIdemKey] = useState("");
  const [receiptData, setReceiptData] = useState<Receipt | null>(null);
  const [generatedInvoiceNumber, setGeneratedInvoiceNumber] = useState<string | null>(null);

  const { data: categories } = useQuery({
    queryKey: ["fee-categories"],
    queryFn: async () => {
      const { data } = await supabase.from("fee_categories").select("*").order("name");
      return data ?? [];
    },
  });

  const { data: classes } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data } = await supabase.from("classes").select("*").order("display_order");
      return data ?? [];
    },
  });

  const { data: years } = useQuery({
    queryKey: ["academic-years"],
    queryFn: async () => {
      const { data } = await supabase.from("academic_years").select("*").order("start_date", { ascending: false });
      return data ?? [];
    },
  });

  const { data: students } = useQuery({
    queryKey: ["students-mini-fees"],
    queryFn: async () => {
      const { data } = await supabase
        .from("students")
        .select("id, admission_number, first_name, last_name, academic_year_id, class_id, classes(name)")
        .eq("status", "active")
        .order("first_name");
      return (data ?? []) as unknown as Array<{
        id: string;
        admission_number: string;
        first_name: string;
        last_name: string;
        academic_year_id: string | null;
        class_id: string | null;
        classes: { name: string } | null;
      }>;
    },
  });

  const { data: discounts } = useQuery({
    queryKey: ["fee-discounts"],
    queryFn: async () => {
      const { data } = await supabase.from("fee_discounts").select("*").order("created_at", { ascending: false });
      return (data ?? []) as Array<{
        id: string;
        name: string;
        discount_type: "fixed" | "percentage";
        value: number;
        is_active: boolean;
      }>;
    },
  });

  const { data: structures } = useQuery({
    queryKey: ["fee-structures"],
    queryFn: async () => {
      const { data } = await supabase
        .from("fee_structures")
        .select("*, classes(name), academic_years(name), fee_structure_items(id, fee_category_id, amount, fee_categories(name))")
        .order("created_at", { ascending: false });
      return (data ?? []) as FeeStructure[];
    },
  });

  const { data: assignments, isLoading } = useQuery({
    queryKey: ["student-fee-assignments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_fee_assignments")
        .select("*, students(id, admission_number, first_name, last_name, classes(name), sections(name))")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as StudentFeeAssignment[];
    },
  });

  const createStructureMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const nameErr = validateRequiredText(structName, "Structure Name", 2, 100);
      if (nameErr) throw new Error(nameErr);
      if (!structClassId || !structYearId) throw new Error("Select both class and academic year.");
      const validItems = structItems
        .filter((i) => i.category_id && String(i.amount).trim() !== "")
        .map((i) => {
          const amt = parsePositiveNumber(i.amount);
          if (amt === null) throw new Error("Each fee item amount must be greater than 0.");
          return {
            category_id: i.category_id,
            amount: amt,
          };
        });
      if (validItems.length === 0) throw new Error("Add at least one fee category with an amount greater than 0.");
      const total = validItems.reduce((sum, i) => sum + i.amount, 0);
      const { data: fs, error } = await supabase
        .from("fee_structures")
        .insert({
          school_id: profile.school_id,
          name: structName.trim(),
          class_id: structClassId,
          academic_year_id: structYearId,
          frequency: structFreq,
          total_amount: total,
          created_by: user?.id,
        })
        .select()
        .single();
      if (error) throw error;

      const items = validItems.map((i) => ({
        school_id: profile.school_id!,
        fee_structure_id: fs.id,
        fee_category_id: i.category_id,
        amount: i.amount,
      }));
      const { error: itemErr } = await supabase.from("fee_structure_items").insert(items);
      if (itemErr) throw itemErr;
    },
    onSuccess: () => {
      toast.success("Class fee structure saved.");
      setStructOpen(false);
      setStructName("");
      setStructItems([]);
      qc.invalidateQueries({ queryKey: ["fee-structures"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to save fee structure."),
  });

  const assignFeeMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("School context missing");
      const titleErr = validateRequiredText(assignTitle, "Fee Title", 2, 120);
      if (titleErr) throw new Error(titleErr);
      const baseAmt = parsePositiveNumber(assignAmount);
      if (baseAmt === null) throw new Error("Fee amount must be greater than 0.");
      const discAmt = assignDiscount.trim() === "" ? 0 : parseNonNegativeNumber(assignDiscount);
      if (discAmt === null) throw new Error("Discount amount must be 0 or greater.");
      if (discAmt > baseAmt) throw new Error("Discount amount cannot exceed the base fee amount.");
      const lateAmt = assignLateFee.trim() === "" ? 0 : parseNonNegativeNumber(assignLateFee);
      if (lateAmt === null) throw new Error("Late fee amount must be 0 or greater.");

      if (assignMode === "student") {
        if (!assignStudentId) throw new Error("Select a student");
        const st = students?.find((s) => s.id === assignStudentId);
        const yearId = st?.academic_year_id || years?.[0]?.id;
        if (!yearId) throw new Error("No academic year found");

        const { error } = await supabase.from("student_fee_assignments").insert({
          school_id: profile.school_id,
          student_id: assignStudentId,
          academic_year_id: yearId,
          fee_structure_id: assignStructureId || null,
          title: assignTitle.trim(),
          frequency: "annual",
          base_amount: baseAmt,
          discount_amount: discAmt,
          late_fee_amount: lateAmt,
          due_date: assignDueDate || null,
          status: "pending",
          created_by: user?.id,
        });
        if (error) throw error;
        return 1;
      } else {
        if (!assignClassId) throw new Error("Select a class");
        const classStudents = (students ?? []).filter((s) => s.class_id === assignClassId);
        if (classStudents.length === 0) throw new Error("No active students found in selected class");
        const fallbackYearId = years?.[0]?.id;
        const rows = classStudents.map((st) => ({
          school_id: profile.school_id!,
          student_id: st.id,
          academic_year_id: st.academic_year_id || fallbackYearId!,
          fee_structure_id: assignStructureId || null,
          title: assignTitle.trim(),
          frequency: "annual" as const,
          base_amount: baseAmt,
          discount_amount: discAmt,
          late_fee_amount: lateAmt,
          due_date: assignDueDate || null,
          status: "pending" as const,
          created_by: user?.id,
        }));
        const { error } = await supabase.from("student_fee_assignments").insert(rows);
        if (error) throw error;
        return rows.length;
      }
    },
    onSuccess: (count) => {
      toast.success(count > 1 ? `Fee assigned to ${count} students.` : "Fee assigned to student.");
      setAssignOpen(false);
      invalidateAllFinanceData(qc);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to assign fee."),
  });

  const deleteAssignmentMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("student_fee_assignments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Fee assignment deleted.");
      invalidateAllFinanceData(qc);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to delete fee assignment."),
  });

  const deleteStructureMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("fee_structures").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Fee structure deleted.");
      qc.invalidateQueries({ queryKey: ["fee-structures"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to delete fee structure."),
  });

  const createCategoryMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !newCategoryName.trim()) throw new Error("Enter category name");
      const { error } = await supabase.from("fee_categories").insert({
        school_id: profile.school_id,
        name: newCategoryName.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Fee category added.");
      setNewCategoryName("");
      qc.invalidateQueries({ queryKey: ["fee-categories"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to add category."),
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("fee_categories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Fee category removed.");
      qc.invalidateQueries({ queryKey: ["fee-categories"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Category is in use or cannot be deleted."),
  });

  const createDiscountMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const nameErr = validateRequiredText(discountName, "Discount Name", 2, 100);
      if (nameErr) throw new Error(nameErr);
      const val = parsePositiveNumber(discountValue);
      if (val === null) throw new Error("Discount value must be greater than 0.");
      if (discountType === "percentage" && val > 100) {
        throw new Error("Percentage discount cannot exceed 100%.");
      }
      const { error } = await supabase.from("fee_discounts").insert({
        school_id: profile.school_id,
        name: discountName.trim(),
        discount_type: discountType,
        value: val,
        is_active: true,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Discount rule created.");
      setDiscountName("");
      setDiscountValue("");
      qc.invalidateQueries({ queryKey: ["fee-discounts"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to create discount."),
  });

  const deleteDiscountMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("fee_discounts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Discount removed.");
      qc.invalidateQueries({ queryKey: ["fee-discounts"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to delete discount."),
  });

  const { data: studentPendingVanFees = [] } = useQuery({
    queryKey: ["collect-van-fees", payStudentId],
    enabled: !!payStudentId && payOpen,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("van_fee_records")
        .select("*, transport_routes(route_name)")
        .eq("student_id", payStudentId)
        .gt("balance_amount", 0)
        .order("billing_year", { ascending: true })
        .order("billing_month", { ascending: true });
      if (error) throw error;
      return (data ?? []) as VanFeeRecord[];
    },
  });

  const collectPaymentMutation = useMutation({
    mutationFn: async () => {
      const amt = parsePositiveNumber(payAmount);
      if (!payStudentId) throw new Error("Select a student");
      if (selectedSchoolFeeIds.length === 0 && selectedVanFeeIds.length === 0) {
        throw new Error("Select at least one School Fee or Van Fee");
      }
      if (amt === null) {
        throw new Error("Enter a valid payment amount greater than 0.");
      }
      if (selectedTotalBalance > 0 && amt > selectedTotalBalance) {
        throw new Error(`Payment amount cannot exceed the total selected balance (${formatINR(selectedTotalBalance)}).`);
      }

      // 1. Generate Invoice in Billing & Invoices for all selected School & Van fees
      const { data: invRes, error: invErr } = await supabase.rpc("rpc_generate_invoice", {
        p_student_id: payStudentId,
        p_school_fee_ids: selectedSchoolFeeIds,
        p_van_fee_ids: selectedVanFeeIds,
        p_due_date: todayIST(),
        p_notes: null,
      });
      if (invErr) throw invErr;

      const rawInv = invRes as { id?: string; invoice_number?: string; invoice?: { id: string; invoice_number: string } } | null;
      const invoiceObj = rawInv?.invoice ?? (rawInv?.id ? { id: rawInv.id, invoice_number: rawInv.invoice_number ?? "" } : null);
      if (!invoiceObj?.id) throw new Error("Failed to generate invoice");

      // 2. Record Payment (full or partial) against that Invoice -> creates Receipt in Payments & Receipts
      const { data: payRes, error: payErr } = await supabase.rpc("rpc_record_payment", {
        p_student_id: payStudentId,
        p_invoice_id: invoiceObj.id,
        p_amount: amt,
        p_payment_method: payMethod,
        p_reference_number: payRef || null,
        p_idempotency_key: idemKey,
      });
      if (payErr) throw payErr;

      return {
        receipt: (payRes as { receipt: Receipt }).receipt,
        invoiceNumber: invoiceObj.invoice_number,
      };
    },
    onSuccess: (res) => {
      toast.success("Payment recorded and invoice updated.");
      setReceiptData(res.receipt);
      setGeneratedInvoiceNumber(res.invoiceNumber);
      setPayStep(2);
      invalidateAllFinanceData(qc);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Payment failed"),
  });

  const totalFees = (assignments ?? []).reduce((s, a) => s + Number(a.net_amount), 0);
  const totalCollected = (assignments ?? []).reduce((s, a) => s + Number(a.paid_amount), 0);
  const totalPending = (assignments ?? []).reduce((s, a) => s + Number(a.balance_amount), 0);
  const overdueAmount = (assignments ?? [])
    .filter((a) => a.status === "overdue" || (a.due_date && a.due_date < todayIST() && Number(a.balance_amount) > 0))
    .reduce((s, a) => s + Number(a.balance_amount), 0);

  const studentOutstanding = (assignments ?? []).filter(
    (a) => a.student_id === payStudentId && Number(a.balance_amount) > 0
  );
  const selectedStudentObj = students?.find((s) => s.id === payStudentId);

  const selectedTotalBalance = useMemo(() => {
    const schoolSum = studentOutstanding
      .filter((f) => selectedSchoolFeeIds.includes(f.id))
      .reduce((s, f) => s + Number(f.balance_amount), 0);
    const vanSum = studentPendingVanFees
      .filter((v) => selectedVanFeeIds.includes(v.id))
      .reduce((s, v) => s + Number(v.balance_amount), 0);
    return schoolSum + vanSum;
  }, [studentOutstanding, studentPendingVanFees, selectedSchoolFeeIds, selectedVanFeeIds]);

  const recomputePayAmount = (nextSchoolIds: string[], nextVanIds: string[]) => {
    const sSum = studentOutstanding
      .filter((f) => nextSchoolIds.includes(f.id))
      .reduce((s, f) => s + Number(f.balance_amount), 0);
    const vSum = studentPendingVanFees
      .filter((v) => nextVanIds.includes(v.id))
      .reduce((s, v) => s + Number(v.balance_amount), 0);
    const total = sSum + vSum;
    setPayAmount(total > 0 ? String(total) : "");
  };

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const today = todayIST();
    return (assignments ?? []).filter((a) => {
      if (statusFilter === "overdue") {
        if (a.status !== "overdue" && (!a.due_date || a.due_date >= today || Number(a.balance_amount) <= 0)) {
          return false;
        }
      } else if (statusFilter !== "all" && a.status !== statusFilter) {
        return false;
      }
      if (classFilter !== "all" && a.students?.classes?.name !== classFilter) {
        return false;
      }
      if (!q) return true;
      const name = `${a.students?.first_name ?? ""} ${a.students?.last_name ?? ""}`.toLowerCase();
      const adm = (a.students?.admission_number ?? "").toLowerCase();
      return (
        name.includes(q) ||
        adm.includes(q) ||
        a.title.toLowerCase().includes(q)
      );
    });
  }, [assignments, search, statusFilter, classFilter]);

  const handleExportCSV = () => {
    downloadCSV(
      `school_fees_${todayIST()}.csv`,
      filteredAssignments.map((a) => ({
        Student: `${a.students?.first_name ?? ""} ${a.students?.last_name ?? ""}`.trim(),
        AdmissionNo: a.students?.admission_number ?? "",
        Class: a.students?.classes?.name ?? "",
        FeeTitle: a.title,
        NetAmount: a.net_amount,
        PaidAmount: a.paid_amount,
        BalanceAmount: a.balance_amount,
        DueDate: a.due_date ?? "",
        Status: a.status,
      }))
    );
  };

  const openCollectModal = (
    presetStudentId?: string,
    presetFeeId?: string,
    presetBalance?: number,
    presetVanFeeId?: string
  ) => {
    setPayStudentId(presetStudentId || "");
    setSelectedSchoolFeeIds(presetFeeId ? [presetFeeId] : []);
    setSelectedVanFeeIds(presetVanFeeId ? [presetVanFeeId] : []);
    setPayAmount(presetBalance ? String(presetBalance) : "");
    setPayRef("");
    setReceiptData(null);
    setGeneratedInvoiceNumber(null);
    setIdemKey(crypto.randomUUID());
    setPayStep(1);
    setPayOpen(true);
  };

  useEffect(() => {
    const cStudent = searchParams.get("collectStudentId");
    const cVanFee = searchParams.get("collectVanFeeId");
    const cBal = searchParams.get("collectBalance");
    if (cStudent) {
      openCollectModal(
        cStudent,
        undefined,
        cBal ? parseFloat(cBal) : undefined,
        cVanFee || undefined
      );
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="School Fees"
        description="Manage class-wise fee structures, student fee assignments, discounts, and fee collections."
        actions={
          <>
            <Button variant="outline" onClick={handleExportCSV}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {canManage && (
              <>
                <Button variant="outline" onClick={() => {
                  setStructYearId(years?.[0]?.id || "");
                  setStructItems([{ category_id: categories?.[0]?.id || "", amount: "15000" }]);
                  setStructOpen(true);
                }}>
                  <Plus className="h-4 w-4" />
                  New Fee Structure
                </Button>
                <Button variant="outline" onClick={() => setAssignOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Assign Fee
                </Button>
                <Button onClick={() => openCollectModal()}>
                  <CreditCard className="h-4 w-4" />
                  Collect Fees
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <StatCard title="Total Fees" value={formatINR(totalFees)} icon={<IndianRupee className="h-4 w-4" />} />
        <StatCard title="Collected Amount" value={formatINR(totalCollected)} icon={<IndianRupee className="h-4 w-4" />} trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10" />
        <StatCard title="Pending Amount" value={formatINR(totalPending)} icon={<IndianRupee className="h-4 w-4" />} trendColor="text-amber-600 dark:text-amber-400 bg-amber-500/10" />
        <StatCard title="Overdue Amount" value={formatINR(overdueAmount)} icon={<IndianRupee className="h-4 w-4" />} trendColor="text-red-600 dark:text-red-400 bg-red-500/10" />
      </div>

      <Tabs defaultValue="ledger" className="space-y-2.5">
        <TabsList>
          <TabsTrigger value="ledger">Fee Ledger (Class-wise)</TabsTrigger>
          <TabsTrigger value="assignments">Student Fees</TabsTrigger>
          <TabsTrigger value="structures">Class Fee Structures</TabsTrigger>
          <TabsTrigger value="categories">Fee Categories</TabsTrigger>
          <TabsTrigger value="discounts">Discounts & Concessions</TabsTrigger>
        </TabsList>

        <TabsContent value="ledger" className="space-y-2.5 mt-2">
          <FeeTermLedger
            canManage={canManage}
            onAddStudentFee={() => setAssignOpen(true)}
          />
        </TabsContent>

        <TabsContent value="assignments" className="space-y-2.5 mt-2">
          <Card>
            <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
                <Input
                  placeholder="Search by student name, admission #, or fee title..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={classFilter} onValueChange={setClassFilter}>
                <SelectTrigger className="w-full sm:w-44">
                  <SelectValue placeholder="All Classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Classes</SelectItem>
                  {(classes ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-44">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="partial">Partial</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="overdue">Overdue</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              {isLoading ? (
                <LoadingSkeleton rows={6} />
              ) : filteredAssignments.length === 0 ? (
                <EmptyState title="No fees found" description="Try adjusting your filters or assign school fees to students." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead>Fee Type</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Status</TableHead>
                      {canManage && <TableHead className="text-right">Actions</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAssignments.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="font-medium">
                          {a.students?.first_name} {a.students?.last_name}
                          <div className="text-xs text-muted-foreground font-mono">{a.students?.admission_number}</div>
                        </TableCell>
                        <TableCell>{a.students?.classes?.name || "-"}</TableCell>
                        <TableCell>{a.title}</TableCell>
                        <TableCell className="text-right">{formatINR(a.net_amount)}</TableCell>
                        <TableCell className="text-right text-emerald-600 dark:text-emerald-400">{formatINR(a.paid_amount)}</TableCell>
                        <TableCell className="text-right font-semibold">{formatINR(a.balance_amount)}</TableCell>
                        <TableCell>{formatDateIST(a.due_date)}</TableCell>
                        <TableCell><StatusBadge status={a.status} /></TableCell>
                        {canManage && (
                          <TableCell className="text-right space-x-1">
                            {Number(a.balance_amount) > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openCollectModal(a.student_id, a.id, Number(a.balance_amount))}
                              >
                                Collect Fees
                              </Button>
                            )}
                            {Number(a.paid_amount) === 0 && (
                              <Button
                                size="icon"
                                variant="ghost"
                                title="Delete Fee Assignment"
                                onClick={() => deleteAssignmentMutation.mutate(a.id)}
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
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="structures">
          {(structures ?? []).length === 0 ? (
            <EmptyState
              title="No class fee structures yet"
              description="Click 'New Fee Structure' to define class-wise fee breakdowns."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(structures ?? []).map((st) => (
              <Card key={st.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-foreground">{st.name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {st.classes?.name} • {st.academic_years?.name} • <span className="capitalize">{st.frequency}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge className="text-sm">{formatINR(st.total_amount)}</Badge>
                      {canManage && (
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Delete Structure"
                          onClick={() => deleteStructureMutation.mutate(st.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1 border-t border-border pt-2 text-xs">
                    {(st.fee_structure_items ?? []).map((item) => (
                      <div key={item.id} className="flex justify-between text-muted-foreground">
                        <span>{item.fee_categories?.name}</span>
                        <span className="font-medium text-foreground">{formatINR(item.amount)}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="categories">
          <Card>
            <CardContent className="p-5 space-y-4">
              {canManage && (
                <div className="flex gap-2 max-w-md">
                  <Input
                    placeholder="New fee category (e.g. Lab Fee, Sports Fee)"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                  />
                  <Button
                    onClick={() => createCategoryMutation.mutate()}
                    disabled={!newCategoryName.trim() || createCategoryMutation.isPending}
                  >
                    <Plus className="h-4 w-4" />
                    Add
                  </Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {(categories ?? []).map((c) => (
                  <Badge key={c.id} variant="outline" className="px-3 py-1.5 text-sm gap-2">
                    <span>{c.name}</span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => deleteCategoryMutation.mutate(c.id)}
                        className="text-muted-foreground hover:text-destructive"
                        title="Delete category"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="discounts">
          <Card>
            <CardContent className="p-5 space-y-4">
              {canManage && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <Input
                    placeholder="Discount name (e.g. Sibling 10%)"
                    value={discountName}
                    onChange={(e) => setDiscountName(e.target.value)}
                  />
                  <Select value={discountType} onValueChange={(v) => setDiscountType(v as "fixed" | "percentage")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="fixed">Fixed Amount (₹)</SelectItem>
                      <SelectItem value="percentage">Percentage (%)</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    placeholder={discountType === "percentage" ? "e.g. 10" : "e.g. 2000"}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                  />
                  <Button onClick={() => createDiscountMutation.mutate()} disabled={createDiscountMutation.isPending}>
                    <Tag className="h-4 w-4" />
                    Add Discount
                  </Button>
                </div>
              )}
              {(discounts ?? []).length === 0 ? (
                <EmptyState title="No discount rules" description="Create scholarship, sibling, or early-bird concession rules." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Value</TableHead>
                      <TableHead>Status</TableHead>
                      {canManage && <TableHead className="text-right">Action</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(discounts ?? []).map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="font-medium">{d.name}</TableCell>
                        <TableCell className="capitalize">{d.discount_type}</TableCell>
                        <TableCell>
                          {d.discount_type === "percentage" ? `${d.value}%` : formatINR(d.value)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={d.is_active ? "success" : "secondary"}>
                            {d.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                        {canManage && (
                          <TableCell className="text-right">
                            <Button size="icon" variant="ghost" onClick={() => deleteDiscountMutation.mutate(d.id)}>
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* 2-Step Unified Collect Fees Modal */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {payStep === 1 ? "Collect Fees (School & Van Fees)" : "Payment & Invoice Receipt"}
            </DialogTitle>
          </DialogHeader>

          {payStep === 1 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Student</Label>
                <StudentCombobox
                  students={students ?? []}
                  value={payStudentId}
                  onValueChange={(v) => {
                    setPayStudentId(v);
                    const out = (assignments ?? []).filter(
                      (a) => a.student_id === v && Number(a.balance_amount) > 0
                    );
                    if (out.length === 1) {
                      setSelectedSchoolFeeIds([out[0].id]);
                      setSelectedVanFeeIds([]);
                      setPayAmount(String(out[0].balance_amount));
                    } else {
                      setSelectedSchoolFeeIds([]);
                      setSelectedVanFeeIds([]);
                      setPayAmount("");
                    }
                  }}
                  placeholder="Search student by name, admission #, or class..."
                />
              </div>

              {payStudentId && (
                <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                  <div className="space-y-1.5">
                    <Label className="text-xs uppercase text-muted-foreground">Pending School Fees</Label>
                    {studentOutstanding.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-1">No pending school fees.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {studentOutstanding.map((f) => {
                          const checked = selectedSchoolFeeIds.includes(f.id);
                          return (
                            <label
                              key={f.id}
                              className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${
                                checked ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-muted/40"
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(c) => {
                                    const next = c
                                      ? [...selectedSchoolFeeIds, f.id]
                                      : selectedSchoolFeeIds.filter((x) => x !== f.id);
                                    setSelectedSchoolFeeIds(next);
                                    recomputePayAmount(next, selectedVanFeeIds);
                                  }}
                                />
                                <div>
                                  <p className="font-medium text-sm">{f.title}</p>
                                  <p className="text-xs text-muted-foreground">Due: {formatDateIST(f.due_date)}</p>
                                </div>
                              </span>
                              <span className="font-semibold text-sm">{formatINR(f.balance_amount)}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs uppercase text-muted-foreground">Pending Van / Transport Fees</Label>
                    {studentPendingVanFees.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-1">No pending van fees.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {studentPendingVanFees.map((v) => {
                          const checked = selectedVanFeeIds.includes(v.id);
                          return (
                            <label
                              key={v.id}
                              className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${
                                checked ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-muted/40"
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(c) => {
                                    const next = c
                                      ? [...selectedVanFeeIds, v.id]
                                      : selectedVanFeeIds.filter((x) => x !== v.id);
                                    setSelectedVanFeeIds(next);
                                    recomputePayAmount(selectedSchoolFeeIds, next);
                                  }}
                                />
                                <div>
                                  <p className="font-medium text-sm">
                                    Van Fee — {v.billing_period_label}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {v.transport_routes?.route_name || "Transport"} • Due: {formatDateIST(v.due_date)}
                                  </p>
                                </div>
                              </span>
                              <span className="font-semibold text-sm">{formatINR(v.balance_amount)}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(selectedSchoolFeeIds.length > 0 || selectedVanFeeIds.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label>Pay Amount (₹)</Label>
                      <span className="text-xs text-muted-foreground">
                        Selected: {formatINR(selectedTotalBalance)}
                      </span>
                    </div>
                    <Input
                      type="number"
                      step="0.01"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                    />
                    {parseFloat(payAmount || "0") > 0 && parseFloat(payAmount || "0") < selectedTotalBalance && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Partial payment: remaining {formatINR(selectedTotalBalance - parseFloat(payAmount || "0"))} will stay open in Billing &amp; Invoices.
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label>Payment Method</Label>
                    <Select value={payMethod} onValueChange={(v) => setPayMethod(v as typeof payMethod)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="upi">UPI</SelectItem>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                        <SelectItem value="cheque">Cheque</SelectItem>
                        <SelectItem value="card">Card</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>Reference Number (Optional)</Label>
                    <Input
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="UPI Ref / Cheque # / Transaction ID"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {payStep === 2 && receiptData && (
            <div className="text-center space-y-3 py-4">
              <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
              <h3 className="text-lg font-bold">Payment Recorded Successfully</h3>
              <div className="text-sm text-muted-foreground space-y-1">
                {generatedInvoiceNumber && (
                  <p>
                    Invoice #: <strong className="font-mono text-foreground">{generatedInvoiceNumber}</strong>
                  </p>
                )}
                <p>
                  Receipt #: <strong className="font-mono text-foreground">{receiptData.receipt_number}</strong>
                </p>
              </div>
              <Button
                variant="outline"
                onClick={() =>
                  downloadReceiptPDF(
                    {
                      ...receiptData,
                      students: selectedStudentObj
                        ? {
                            admission_number: selectedStudentObj.admission_number,
                            first_name: selectedStudentObj.first_name,
                            last_name: selectedStudentObj.last_name,
                          }
                        : undefined,
                      invoices: generatedInvoiceNumber ? { invoice_number: generatedInvoiceNumber } : null,
                    },
                    school
                  )
                }
              >
                <Download className="h-4 w-4" />
                Download Receipt
              </Button>
            </div>
          )}

          <DialogFooter>
            {payStep === 1 ? (
              <>
                <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
                <Button
                  disabled={
                    !payStudentId ||
                    (selectedSchoolFeeIds.length === 0 && selectedVanFeeIds.length === 0) ||
                    !payAmount ||
                    parseFloat(payAmount) <= 0 ||
                    collectPaymentMutation.isPending
                  }
                  onClick={() => collectPaymentMutation.mutate()}
                >
                  {collectPaymentMutation.isPending ? "Recording..." : "Confirm Payment"}
                </Button>
              </>
            ) : (
              <Button onClick={() => setPayOpen(false)}>Done</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New Structure Dialog */}
      <Dialog open={structOpen} onOpenChange={setStructOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Create Class Fee Structure</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Structure Name</Label><Input value={structName} onChange={(e) => setStructName(e.target.value)} placeholder="Annual Academic Fee 2026-27" /></div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Class</Label>
                <Select value={structClassId} onValueChange={setStructClassId}>
                  <SelectTrigger><SelectValue placeholder="Class" /></SelectTrigger>
                  <SelectContent>{(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Year</Label>
                <Select value={structYearId} onValueChange={setStructYearId}>
                  <SelectTrigger><SelectValue placeholder="Year" /></SelectTrigger>
                  <SelectContent>{(years ?? []).map((y) => <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Frequency</Label>
                <Select value={structFreq} onValueChange={(v) => setStructFreq(v as typeof structFreq)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="annual">Annual</SelectItem>
                    <SelectItem value="quarterly">Quarterly</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="one_time">One Time</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <Label>Fee Items</Label>
                <Button type="button" variant="outline" size="sm" onClick={() => setStructItems((p) => [...p, { category_id: categories?.[0]?.id || "", amount: "0" }])}>
                  Add Item
                </Button>
              </div>
              {structItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-2 gap-2">
                  <Select value={it.category_id} onValueChange={(v) => setStructItems((p) => p.map((x, i) => i === idx ? { ...x, category_id: v } : x))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{(categories ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input type="number" value={it.amount} onChange={(e) => setStructItems((p) => p.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))} />
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStructOpen(false)}>Cancel</Button>
            <Button onClick={() => createStructureMutation.mutate()}>Save Structure</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Student / Class Fee Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {assignMode === "student" ? "Assign Fee to Student" : "Bulk Assign Fee to Class"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-1">
              <Button
                type="button"
                size="sm"
                variant={assignMode === "student" ? "default" : "ghost"}
                onClick={() => setAssignMode("student")}
              >
                Single Student
              </Button>
              <Button
                type="button"
                size="sm"
                variant={assignMode === "class" ? "default" : "ghost"}
                onClick={() => setAssignMode("class")}
              >
                Entire Class
              </Button>
            </div>

            {assignMode === "student" ? (
              <div className="space-y-1">
                <Label>Student</Label>
                <StudentCombobox
                  students={students ?? []}
                  value={assignStudentId}
                  onValueChange={setAssignStudentId}
                  placeholder="Search student by name, admission #, or class..."
                />
              </div>
            ) : (
              <div className="space-y-1">
                <Label>Target Class</Label>
                <Select value={assignClassId} onValueChange={setAssignClassId}>
                  <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                  <SelectContent>
                    {(classes ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {(structures ?? []).length > 0 && (
              <div className="space-y-1">
                <Label>Load from Fee Structure (Optional)</Label>
                <Select
                  value={assignStructureId}
                  onValueChange={(v) => {
                    setAssignStructureId(v);
                    const st = (structures ?? []).find((s) => s.id === v);
                    if (st) {
                      setAssignTitle(st.name);
                      setAssignAmount(String(st.total_amount));
                    }
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Custom fee (or pick structure)" /></SelectTrigger>
                  <SelectContent>
                    {(structures ?? []).map((st) => (
                      <SelectItem key={st.id} value={st.id}>
                        {st.name} — {formatINR(st.total_amount)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1"><Label>Fee Title</Label><Input value={assignTitle} onChange={(e) => setAssignTitle(e.target.value)} /></div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1"><Label>Amount (₹)</Label><Input type="number" value={assignAmount} onChange={(e) => setAssignAmount(e.target.value)} /></div>
              <div className="space-y-1"><Label>Discount (₹)</Label><Input type="number" value={assignDiscount} onChange={(e) => setAssignDiscount(e.target.value)} /></div>
              <div className="space-y-1"><Label>Late Fee (₹)</Label><Input type="number" value={assignLateFee} onChange={(e) => setAssignLateFee(e.target.value)} /></div>
            </div>
            {(discounts ?? []).filter((d) => d.is_active).length > 0 && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Quick Apply Discount Rule</Label>
                <Select
                  onValueChange={(id) => {
                    const rule = (discounts ?? []).find((d) => d.id === id);
                    if (!rule) return;
                    const base = parseFloat(assignAmount) || 0;
                    const disc = rule.discount_type === "percentage" ? (base * rule.value) / 100 : rule.value;
                    setAssignDiscount(String(Math.round(disc)));
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Apply saved discount..." /></SelectTrigger>
                  <SelectContent>
                    {(discounts ?? []).filter((d) => d.is_active).map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name} ({d.discount_type === "percentage" ? `${d.value}%` : formatINR(d.value)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1"><Label>Due Date</Label><Input type="date" value={assignDueDate} onChange={(e) => setAssignDueDate(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button onClick={() => assignFeeMutation.mutate()} disabled={assignFeeMutation.isPending}>
              {assignMode === "class" ? "Assign to Class" : "Assign Fee"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
