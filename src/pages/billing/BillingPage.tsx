import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Download, Printer, CreditCard, Receipt, Eye, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { parsePositiveNumber } from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import type { Invoice, StudentFeeAssignment, VanFeeRecord } from "@/types/database";
import { formatINR, formatDateIST, formatDateTimeIST, todayIST, downloadCSV } from "@/lib/utils";
import { downloadInvoicePDF, printInvoicePDF, downloadReceiptPDF } from "@/services/pdf";
import { PyrowLogo } from "@/components/common/PyrowLogo";
import { PageHeader, LoadingSkeleton, EmptyState, StatCard, StatusBadge } from "@/components/common/PagePrimitives";
import { FinanceNav } from "@/components/common/FinanceNav";
import { StudentCombobox } from "@/components/common/StudentCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function BillingPage() {
  const { school, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "accountant"]);

  const [genOpen, setGenOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [selectedSchoolFees, setSelectedSchoolFees] = useState<string[]>([]);
  const [selectedVanFees, setSelectedVanFees] = useState<string[]>([]);
  const [notes, setNotes] = useState("");

  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"cash" | "upi" | "bank_transfer" | "cheque" | "card">("upi");
  const [payRef, setPayRef] = useState("");
  const [idemKey, setIdemKey] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: invoices, isLoading } = useQuery({
    queryKey: ["invoices"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*, students(id, admission_number, first_name, last_name, classes(name), sections(name)), invoice_items(*)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Invoice[];
    },
  });

  const { data: students } = useQuery({
    queryKey: ["students-mini"],
    queryFn: async () => {
      const { data } = await supabase
        .from("students")
        .select("id, admission_number, first_name, last_name, classes(name)")
        .eq("status", "active")
        .order("first_name");
      return (data ?? []) as unknown as Array<{
        id: string;
        admission_number: string;
        first_name: string;
        last_name: string;
        classes: { name: string } | null;
      }>;
    },
  });

  const {
    data: invoicePayments = [],
    isLoading: paymentsLoading,
    isError: paymentsError,
  } = useQuery({
    queryKey: ["invoice-payments", viewInvoice?.id],
    enabled: !!viewInvoice?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select(
          "id, amount, payment_method, reference_number, payment_date, status, receipts(*), payment_allocations(id, allocated_amount, student_fee_assignments(title), van_fee_records(billing_period_label))"
        )
        .eq("invoice_id", viewInvoice!.id)
        .order("payment_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Array<{
        id: string;
        amount: number;
        payment_method: string;
        reference_number: string | null;
        payment_date: string;
        status: string;
        receipts: Array<{
          id: string;
          receipt_number: string;
          receipt_date: string;
          amount: number;
          payment_method: string;
        }>;
        payment_allocations: Array<{
          id: string;
          allocated_amount: number;
          student_fee_assignments: { title: string } | null;
          van_fee_records: { billing_period_label: string } | null;
        }>;
      }>;
    },
  });

  const { data: pendingSchoolFees } = useQuery({
    queryKey: ["pending-school-fees", studentId],
    enabled: !!studentId && genOpen,
    queryFn: async () => {
      const { data } = await supabase
        .from("student_fee_assignments")
        .select("*")
        .eq("student_id", studentId)
        .gt("balance_amount", 0);
      return (data ?? []) as StudentFeeAssignment[];
    },
  });

  const { data: pendingVanFees } = useQuery({
    queryKey: ["pending-van-fees", studentId],
    enabled: !!studentId && genOpen,
    queryFn: async () => {
      const { data } = await supabase
        .from("van_fee_records")
        .select("*, transport_routes(route_name)")
        .eq("student_id", studentId)
        .gt("balance_amount", 0);
      return (data ?? []) as VanFeeRecord[];
    },
  });

  const generateInvoiceMutation = useMutation({
    mutationFn: async () => {
      if (!studentId) throw new Error("Select a student");
      if (selectedSchoolFees.length === 0 && selectedVanFees.length === 0) {
        throw new Error("Select at least one school fee or van fee item");
      }
      const { data, error } = await supabase.rpc("rpc_generate_invoice", {
        p_student_id: studentId,
        p_school_fee_ids: selectedSchoolFees,
        p_van_fee_ids: selectedVanFees,
        p_notes: notes || null,
      });
      if (error) throw error;
      return data as Invoice;
    },
    onSuccess: (inv) => {
      toast.success(`Invoice ${inv.invoice_number} generated successfully.`);
      setGenOpen(false);
      setSelectedSchoolFees([]);
      setSelectedVanFees([]);
      setNotes("");
      qc.invalidateQueries({ queryKey: ["invoices"] });
    },
    onError: () => toast.error("Unable to generate invoice. Please try again."),
  });

  const recordPaymentMutation = useMutation({
    mutationFn: async () => {
      if (!payInvoice) throw new Error("No invoice selected");
      const amt = parsePositiveNumber(payAmount);
      if (amt === null) throw new Error("Enter a payment amount greater than 0.");
      if (amt > Number(payInvoice.balance_amount)) {
        throw new Error(`Payment amount cannot exceed the invoice balance (${formatINR(Number(payInvoice.balance_amount))}).`);
      }
      const { data, error } = await supabase.rpc("rpc_record_payment", {
        p_student_id: payInvoice.student_id,
        p_invoice_id: payInvoice.id,
        p_amount: amt,
        p_payment_method: payMethod,
        p_reference_number: payRef.trim() || null,
        p_idempotency_key: idemKey,
      });
      if (error) throw error;
      return data as { receipt: { receipt_number: string } };
    },
    onSuccess: (res) => {
      toast.success(`Payment recorded! Receipt ${res.receipt?.receipt_number}`);
      setPayInvoice(null);
      setViewInvoice(null);
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["student-fee-assignments"] });
      qc.invalidateQueries({ queryKey: ["van-fees"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Payment failed"),
  });

  const today = todayIST();
  const isInvoiceOverdue = (i: Invoice) =>
    Boolean(i.due_date && i.due_date < today && Number(i.balance_amount) > 0 && (i.status === "unpaid" || i.status === "partial"));

  const totalInvoices = (invoices ?? []).length;
  const paidCount = (invoices ?? []).filter((i) => i.status === "paid").length;
  const overdueCount = (invoices ?? []).filter(isInvoiceOverdue).length;
  const pendingCount = (invoices ?? []).filter(
    (i) => (i.status === "unpaid" || i.status === "partial") && !isInvoiceOverdue(i)
  ).length;

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (invoices ?? []).filter((inv) => {
      if (statusFilter === "overdue") {
        if (!isInvoiceOverdue(inv)) return false;
      } else if (statusFilter === "pending_not_due") {
        if ((inv.status !== "unpaid" && inv.status !== "partial") || isInvoiceOverdue(inv)) return false;
      } else if (statusFilter !== "all" && inv.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const name = `${inv.students?.first_name ?? ""} ${inv.students?.last_name ?? ""}`.toLowerCase();
      const adm = (inv.students?.admission_number ?? "").toLowerCase();
      return (
        inv.invoice_number.toLowerCase().includes(q) ||
        name.includes(q) ||
        adm.includes(q)
      );
    });
  }, [invoices, search, statusFilter]);

  const handleExportCSV = () => {
    downloadCSV(
      `invoices_${todayIST()}.csv`,
      filteredInvoices.map((inv) => ({
        InvoiceNumber: inv.invoice_number,
        Student: `${inv.students?.first_name ?? ""} ${inv.students?.last_name ?? ""}`.trim(),
        AdmissionNo: inv.students?.admission_number ?? "",
        InvoiceDate: inv.invoice_date,
        DueDate: inv.due_date ?? "",
        Type: inv.invoice_type,
        Total: inv.total_amount,
        Paid: inv.paid_amount,
        Balance: inv.balance_amount,
        Status: inv.status,
      }))
    );
  };

  return (
    <div className="space-y-6">
      <FinanceNav />
      <PageHeader
        title="Billing & Invoices"
        description="Generate School Fee, Van Fee, or Combined Invoices with PDF download and print."
        actions={
          <>
            <Button variant="outline" onClick={handleExportCSV} className="no-print">
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            <Button variant="outline" onClick={() => window.print()} className="no-print">
              <Printer className="h-4 w-4" />
              Print
            </Button>
            {canManage && (
              <Button onClick={() => { setStudentId(""); setSelectedSchoolFees([]); setSelectedVanFees([]); setGenOpen(true); }}>
                <Plus className="h-4 w-4" />
                Generate Invoice
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Invoices"
          value={totalInvoices}
          subtitle="All generated invoices"
          icon={<Receipt className="h-5 w-5" />}
          onClick={() => setStatusFilter("all")}
        />
        <StatCard
          title="Paid Invoices"
          value={paidCount}
          subtitle="Paid in full"
          icon={<Receipt className="h-5 w-5" />}
          trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
          onClick={() => setStatusFilter("paid")}
        />
        <StatCard
          title="Pending (Not Due)"
          value={pendingCount}
          subtitle="Unpaid/partial within due date"
          icon={<Receipt className="h-5 w-5" />}
          trendColor="text-amber-600 dark:text-amber-400 bg-amber-500/10"
          onClick={() => setStatusFilter("pending_not_due")}
        />
        <StatCard
          title="Overdue Invoices"
          value={overdueCount}
          subtitle="Past due date with balance"
          icon={<Receipt className="h-5 w-5" />}
          trendColor="text-red-600 dark:text-red-400 bg-red-500/10"
          onClick={() => setStatusFilter("overdue")}
        />
      </div>

      <Card className="no-print">
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
            <Input
              placeholder="Search by invoice #, student name, or admission #..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="pending_not_due">Pending (Not Due)</SelectItem>
              <SelectItem value="unpaid">Unpaid</SelectItem>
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
          ) : filteredInvoices.length === 0 ? (
            <EmptyState title="No invoices found" description="Try adjusting your filters or generate an invoice from pending fees." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Invoice Date</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right no-print">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInvoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-mono text-xs font-semibold text-primary">{inv.invoice_number}</TableCell>
                    <TableCell className="font-medium">
                      {inv.students?.first_name} {inv.students?.last_name}
                      <div className="text-xs text-muted-foreground font-mono">{inv.students?.admission_number}</div>
                    </TableCell>
                    <TableCell>{formatDateIST(inv.invoice_date)}</TableCell>
                    <TableCell>{formatDateIST(inv.due_date)}</TableCell>
                    <TableCell className="capitalize">{inv.invoice_type.replace("_", " ")}</TableCell>
                    <TableCell className="text-right">{formatINR(inv.total_amount)}</TableCell>
                    <TableCell className="text-right text-emerald-600 dark:text-emerald-400">{formatINR(inv.paid_amount)}</TableCell>
                    <TableCell className="text-right font-semibold">{formatINR(inv.balance_amount)}</TableCell>
                    <TableCell><StatusBadge status={inv.status} /></TableCell>
                    <TableCell className="text-right space-x-1 no-print">
                      <Button variant="ghost" size="icon" title="View Invoice" onClick={() => setViewInvoice(inv)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Print Invoice PDF" onClick={() => printInvoicePDF(inv, school)}>
                        <Printer className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Download PDF" onClick={() => downloadInvoicePDF(inv, school)}>
                        <Download className="h-4 w-4" />
                      </Button>
                      {canManage && inv.balance_amount > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPayInvoice(inv);
                            setPayAmount(String(inv.balance_amount));
                            setPayRef("");
                            setIdemKey(crypto.randomUUID());
                          }}
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Collect Fees
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Invoice Detail Modal */}
      <Dialog open={!!viewInvoice} onOpenChange={(o) => !o && setViewInvoice(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between pr-6">
              <span>Invoice {viewInvoice?.invoice_number}</span>
              {viewInvoice && <StatusBadge status={viewInvoice.status} />}
            </DialogTitle>
          </DialogHeader>
          {viewInvoice && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-muted/40 border border-border">
                <PyrowLogo size={36} subtitle={school?.name || "Pyrow School"} />
                <div className="text-right text-xs text-muted-foreground">
                  <p>Date: <strong className="text-foreground">{formatDateIST(viewInvoice.invoice_date)}</strong></p>
                  <p>Due: <strong className="text-foreground">{formatDateIST(viewInvoice.due_date)}</strong></p>
                </div>
              </div>

              <div className="text-sm grid grid-cols-2 gap-3 px-1">
                <div>
                  <p className="text-xs text-muted-foreground">Student</p>
                  <p className="font-semibold">{viewInvoice.students?.first_name} {viewInvoice.students?.last_name}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Admission #</p>
                  <p className="font-mono">{viewInvoice.students?.admission_number}</p>
                </div>
              </div>

              <Table>
                <TableHeader>
                  <TableRow><TableHead>Description</TableHead><TableHead className="text-right">Amount</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {(viewInvoice.invoice_items ?? []).map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.description}</TableCell>
                      <TableCell className="text-right font-medium">{formatINR(item.total_amount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex flex-col items-end space-y-1 text-sm border-t border-border pt-3">
                <div>Total: <strong>{formatINR(viewInvoice.total_amount)}</strong></div>
                <div className="text-emerald-600 dark:text-emerald-400">Paid: <strong>{formatINR(viewInvoice.paid_amount)}</strong></div>
                <div className="text-base font-bold text-primary">Balance Due: {formatINR(viewInvoice.balance_amount)}</div>
              </div>

              {Number(viewInvoice.paid_amount) > 0 && (
                <div className="space-y-2 border-t border-border pt-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Payments &amp; Paid Items
                  </h4>
                  {paymentsLoading ? (
                    <p className="text-xs text-muted-foreground">Loading payment details...</p>
                  ) : paymentsError ? (
                    <p className="text-xs text-destructive">Unable to load payment details.</p>
                  ) : invoicePayments.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No individual payment records linked to this invoice.</p>
                  ) : (
                    <div className="space-y-2">
                      {invoicePayments.map((p) => {
                        const rec = p.receipts?.[0];
                        return (
                          <div
                            key={p.id}
                            className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                                  {rec?.receipt_number || "Payment"}
                                </span>
                                <span className="text-muted-foreground">
                                  {formatDateTimeIST(p.payment_date)}
                                </span>
                                <span className="uppercase text-muted-foreground">
                                  • {p.payment_method.replace("_", " ")}
                                  {p.reference_number ? ` (${p.reference_number})` : ""}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-foreground">
                                  {formatINR(p.amount)}
                                </span>
                                {rec && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6"
                                    title="Download Receipt PDF"
                                    onClick={() =>
                                      downloadReceiptPDF(
                                        {
                                          ...(rec as unknown as Parameters<typeof downloadReceiptPDF>[0]),
                                          students: viewInvoice.students,
                                          invoices: { invoice_number: viewInvoice.invoice_number },
                                        },
                                        school
                                      )
                                    }
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </div>
                            {p.payment_allocations && p.payment_allocations.length > 0 && (
                              <div className="pl-2 border-l-2 border-emerald-500/40 space-y-0.5 text-muted-foreground">
                                {p.payment_allocations.map((al) => (
                                  <div key={al.id} className="flex justify-between">
                                    <span>
                                      Applied to:{" "}
                                      <strong className="text-foreground">
                                        {al.student_fee_assignments?.title ||
                                          (al.van_fee_records?.billing_period_label
                                            ? `Van Fee (${al.van_fee_records.billing_period_label})`
                                            : "Fee Item")}
                                      </strong>
                                    </span>
                                    <span>{formatINR(al.allocated_amount)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            {viewInvoice && (
              <>
                <Button variant="outline" onClick={() => printInvoicePDF(viewInvoice, school, invoicePayments)}>
                  <Printer className="h-4 w-4" />Print
                </Button>
                <Button variant="outline" onClick={() => downloadInvoicePDF(viewInvoice, school, invoicePayments)}>
                  <Download className="h-4 w-4" />Download PDF
                </Button>
              </>
            )}
            {canManage && viewInvoice && viewInvoice.balance_amount > 0 && (
              <Button onClick={() => {
                setPayInvoice(viewInvoice);
                setPayAmount(String(viewInvoice.balance_amount));
                setPayRef("");
                setIdemKey(crypto.randomUUID());
              }}>
                Record Payment
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Generate Invoice Dialog */}
      <Dialog open={genOpen} onOpenChange={setGenOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>Generate Fee Invoice</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>Select Student</Label>
              <StudentCombobox
                students={students ?? []}
                value={studentId}
                onValueChange={(v) => { setStudentId(v); setSelectedSchoolFees([]); setSelectedVanFees([]); }}
                placeholder="Search student by name or admission #..."
              />
            </div>

            {studentId && (
              <>
                <div className="space-y-2">
                  <Label className="text-xs uppercase text-muted-foreground">Pending School Fees</Label>
                  {(pendingSchoolFees ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No pending school fees</p>
                  ) : (
                    (pendingSchoolFees ?? []).map((f) => (
                      <label key={f.id} className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/40 cursor-pointer text-sm">
                        <span className="flex items-center gap-2">
                          <Checkbox
                            checked={selectedSchoolFees.includes(f.id)}
                            onCheckedChange={(c) =>
                              setSelectedSchoolFees((p) => c ? [...p, f.id] : p.filter((x) => x !== f.id))
                            }
                          />
                          {f.title}
                        </span>
                        <span className="font-semibold">{formatINR(f.balance_amount)}</span>
                      </label>
                    ))
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="text-xs uppercase text-muted-foreground">Pending Van Fees</Label>
                  {(pendingVanFees ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No pending van fees</p>
                  ) : (
                    (pendingVanFees ?? []).map((v) => (
                      <label key={v.id} className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/40 cursor-pointer text-sm">
                        <span className="flex items-center gap-2">
                          <Checkbox
                            checked={selectedVanFees.includes(v.id)}
                            onCheckedChange={(c) =>
                              setSelectedVanFees((p) => c ? [...p, v.id] : p.filter((x) => x !== v.id))
                            }
                          />
                          Van Fee ({v.billing_period_label}) — {v.transport_routes?.route_name}
                        </span>
                        <span className="font-semibold">{formatINR(v.balance_amount)}</span>
                      </label>
                    ))
                  )}
                </div>
              </>
            )}

            <div className="space-y-1"><Label>Notes</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional invoice notes" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGenOpen(false)}>Cancel</Button>
            <Button onClick={() => generateInvoiceMutation.mutate()} disabled={generateInvoiceMutation.isPending}>
              {generateInvoiceMutation.isPending ? "Generating..." : "Generate Invoice"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Payment Dialog */}
      <Dialog open={!!payInvoice} onOpenChange={(o) => !o && setPayInvoice(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Collect Fees — {payInvoice?.invoice_number}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Pending Balance: <strong className="text-foreground">{formatINR(payInvoice?.balance_amount)}</strong>
            </p>
            <div className="space-y-1"><Label>Amount (₹)</Label><Input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></div>
            <div className="space-y-1">
              <Label>Payment Method</Label>
              <Select value={payMethod} onValueChange={(v) => setPayMethod(v as typeof payMethod)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="upi">UPI</SelectItem>
                  <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                  <SelectItem value="cheque">Cheque</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Reference / Transaction ID</Label><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UPI Ref / Cheque #" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayInvoice(null)}>Cancel</Button>
            <Button onClick={() => recordPaymentMutation.mutate()} disabled={recordPaymentMutation.isPending}>
              {recordPaymentMutation.isPending ? "Processing..." : "Record Payment & Receipt"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
