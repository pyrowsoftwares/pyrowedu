import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, RotateCcw } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { Payment } from "@/types/database";
import { formatINR, formatDateTimeIST } from "@/lib/utils";
import { downloadReceiptPDF } from "@/services/pdf";
import { PageHeader, LoadingState, EmptyState } from "@/components/common/PagePrimitives";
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
      const amt = parseFloat(refundAmount);
      if (!amt || amt <= 0 || !refundReason.trim()) {
        throw new Error("Enter valid refund amount and reason");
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Receipts"
        description="Immutable payment history, receipt PDF downloads, and controlled refund processing."
      />

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingState />
          ) : (payments ?? []).length === 0 ? (
            <EmptyState title="No payments recorded" description="Collect payments against invoices from the Billing & Invoices module." />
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
                {(payments ?? []).map((p) => {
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
