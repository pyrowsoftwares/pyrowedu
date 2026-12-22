import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, RotateCcw, Search, CreditCard, CheckCircle2, IndianRupee } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { parsePositiveNumber } from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import type { Payment } from "@/types/database";
import { formatINR, formatDateTimeIST, todayIST, downloadCSV } from "@/lib/utils";
import { downloadReceiptPDF } from "@/services/pdf";
import { PageHeader, LoadingState, EmptyState, StatCard } from "@/components/common/PagePrimitives";
import { FinanceNav } from "@/components/common/FinanceNav";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export function PaymentsPage() {
  const { school, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "accountant"]);

  const [refundPayment, setRefundPayment] = useState<Payment | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: payments, isLoading } = useQuery({
    queryKey: ["payments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("*, students(id, admission_number, first_name, last_name), invoices(invoice_number), receipts(*)")
        .order("payment_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Payment[];
    },
  });

  const refundMutation = useMutation({
    mutationFn: async () => {
      if (!refundPayment) throw new Error("No payment selected");
      const amt = parsePositiveNumber(refundAmount);
      if (amt === null) {
        throw new Error("Enter a refund amount greater than 0.");
      }
      if (amt > Number(refundPayment.amount)) {
        throw new Error(`Refund amount cannot exceed the original payment amount (${formatINR(Number(refundPayment.amount))}).`);
      }
      if (!refundReason.trim() || refundReason.trim().length < 3) {
        throw new Error("Enter a refund reason (at least 3 characters).");
      }
      const { error } = await supabase.rpc("rpc_process_refund", {
        p_payment_id: refundPayment.id,
        p_amount: amt,
        p_reason: refundReason.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Refund processed");
      setRefundPayment(null);
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["invoices"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Refund failed"),
  });

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (payments ?? []).filter((p) => {
      if (methodFilter !== "all" && p.payment_method !== methodFilter) return false;
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      const recNo = (p.receipts?.[0]?.receipt_number ?? "").toLowerCase();
      const invNo = (p.invoices?.invoice_number ?? "").toLowerCase();
      const name = `${p.students?.first_name ?? ""} ${p.students?.last_name ?? ""}`.toLowerCase();
      const adm = (p.students?.admission_number ?? "").toLowerCase();
      return recNo.includes(q) || invNo.includes(q) || name.includes(q) || adm.includes(q);
    });
  }, [payments, search, methodFilter, statusFilter]);

  const totalCollected = (payments ?? []).reduce((acc, p) => acc + Number(p.amount), 0);
  const completedCount = (payments ?? []).filter((p) => p.status === "completed").length;
  const refundedCount = (payments ?? []).filter((p) => p.status !== "completed").length;

  const handleExportCSV = () => {
    downloadCSV(
      `payments_${todayIST()}.csv`,
      filteredPayments.map((p) => ({
        ReceiptNumber: p.receipts?.[0]?.receipt_number ?? "",
        DateTime: p.payment_date,
        Student: `${p.students?.first_name ?? ""} ${p.students?.last_name ?? ""}`.trim(),
        AdmissionNo: p.students?.admission_number ?? "",
        InvoiceNumber: p.invoices?.invoice_number ?? "Direct",
        Method: p.payment_method,
        Amount: p.amount,
        Status: p.status,
      }))
    );
  };

  return (
    <div className="space-y-6">
      <FinanceNav />
      <PageHeader
        title="Payments & Receipts"
        description="Immutable payment history, receipt PDF downloads, and controlled refund processing."
        actions={
          <Button variant="outline" onClick={handleExportCSV}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Collected" value={formatINR(totalCollected)} icon={<IndianRupee className="h-5 w-5" />} trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10" />
        <StatCard title="Completed Payments" value={completedCount} icon={<CheckCircle2 className="h-5 w-5" />} />
        <StatCard title="Refunded / Partial" value={refundedCount} icon={<CreditCard className="h-5 w-5" />} trendColor="text-amber-600 dark:text-amber-400 bg-amber-500/10" />
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
            <Input
              placeholder="Search by receipt #, invoice #, student name, or admission #..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={methodFilter} onValueChange={setMethodFilter}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="Method" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Methods</SelectItem>
              <SelectItem value="cash">Cash</SelectItem>
              <SelectItem value="upi">UPI</SelectItem>
              <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
              <SelectItem value="cheque">Cheque</SelectItem>
              <SelectItem value="card">Card</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="partially_refunded">Partially Refunded</SelectItem>
              <SelectItem value="refunded">Refunded</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingState />
          ) : filteredPayments.length === 0 ? (
            <EmptyState title="No payments found" description="Try adjusting your filters or collect payments against invoices." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt #</TableHead>
                  <TableHead>Date & Time (IST)</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPayments.map((p) => {
                  const rec = p.receipts?.[0];
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs font-semibold text-emerald-700">
                        {rec?.receipt_number || "-"}
                      </TableCell>
                      <TableCell className="text-xs">{formatDateTimeIST(p.payment_date)}</TableCell>
                      <TableCell className="font-medium">
                        {p.students?.first_name} {p.students?.last_name}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{p.invoices?.invoice_number || "Direct"}</TableCell>
                      <TableCell className="uppercase text-xs">{p.payment_method}</TableCell>
                      <TableCell className="font-semibold">{formatINR(p.amount)}</TableCell>
                      <TableCell>
                        <Badge variant={p.status === "completed" ? "success" : "warning"}>{p.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-1">
                        {rec && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Download Receipt PDF"
                            onClick={() =>
                              downloadReceiptPDF(
                                {
                                  ...(rec as unknown as Parameters<typeof downloadReceiptPDF>[0]),
                                  students: p.students,
                                  invoices: p.invoices,
                                },
                                school
                              )
                            }
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        )}
                        {canManage && p.status === "completed" && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Process Refund"
                            onClick={() => {
                              setRefundPayment(p);
                              setRefundAmount(String(p.amount));
                              setRefundReason("");
                            }}
                          >
                            <RotateCcw className="h-4 w-4 text-amber-600" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!refundPayment} onOpenChange={(o) => !o && setRefundPayment(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Process Payment Refund</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Refund Amount (₹)</Label><Input type="number" step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} /></div>
            <div className="space-y-1"><Label>Reason *</Label><Input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="e.g., Duplicate payment / Withdrawal" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefundPayment(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => refundMutation.mutate()} disabled={refundMutation.isPending}>
              {refundMutation.isPending ? "Processing..." : "Confirm Refund"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
