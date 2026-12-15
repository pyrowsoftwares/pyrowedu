import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, IndianRupee, CreditCard, CheckCircle2, Download } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { FeeStructure, Receipt, StudentFeeAssignment } from "@/types/database";
import { formatINR, formatDateIST, todayIST } from "@/lib/utils";
import { downloadReceiptPDF } from "@/services/pdf";
import { PageHeader, LoadingSkeleton, StatCard, StatusBadge, EmptyState } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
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
  const [assignStudentId, setAssignStudentId] = useState("");
  const [assignTitle, setAssignTitle] = useState("Tuition Fee");
  const [assignAmount, setAssignAmount] = useState("15000");
  const [assignDiscount, setAssignDiscount] = useState("0");
  const [assignLateFee, setAssignLateFee] = useState("0");
  const [assignDueDate, setAssignDueDate] = useState(todayIST());

  // Step-by-step Collect Payment Modal
  const [payOpen, setPayOpen] = useState(false);
  const [payStep, setPayStep] = useState(1);
  const [payStudentId, setPayStudentId] = useState("");
  const [selectedFeeId, setSelectedFeeId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"cash" | "upi" | "bank_transfer" | "cheque" | "card">("upi");
  const [payRef, setPayRef] = useState("");
  const [idemKey, setIdemKey] = useState("");
  const [receiptData, setReceiptData] = useState<Receipt | null>(null);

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
    queryKey: ["students-mini"],
    queryFn: async () => {
      const { data } = await supabase
        .from("students")
        .select("id, admission_number, first_name, last_name, academic_year_id")
        .eq("status", "active")
        .order("first_name");
      return data ?? [];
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
      if (!profile?.school_id || !structName || !structClassId || !structYearId) {
        throw new Error("Fill all structure fields");
      }
      const total = structItems.reduce((sum, i) => sum + (parseFloat(i.amount) || 0), 0);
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

      const items = structItems
        .filter((i) => i.category_id && parseFloat(i.amount) > 0)
        .map((i) => ({
          school_id: profile.school_id!,
          fee_structure_id: fs.id,
          fee_category_id: i.category_id,
          amount: parseFloat(i.amount),
        }));
      if (items.length > 0) {
        const { error: itemErr } = await supabase.from("fee_structure_items").insert(items);
        if (itemErr) throw itemErr;
      }
    },
    onSuccess: () => {
      toast.success("Class fee structure saved.");
      setStructOpen(false);
      setStructName("");
      setStructItems([]);
      qc.invalidateQueries({ queryKey: ["fee-structures"] });
    },
    onError: () => toast.error("Unable to save fee structure."),
  });

  const assignFeeMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !assignStudentId) throw new Error("Select student");
      const st = students?.find((s) => s.id === assignStudentId);
      const yearId = st?.academic_year_id || years?.[0]?.id;
      if (!yearId) throw new Error("No academic year found");

      const { error } = await supabase.from("student_fee_assignments").insert({
        school_id: profile.school_id,
        student_id: assignStudentId,
        academic_year_id: yearId,
        title: assignTitle.trim(),
        frequency: "annual",
        base_amount: parseFloat(assignAmount) || 0,
        discount_amount: parseFloat(assignDiscount) || 0,
        late_fee_amount: parseFloat(assignLateFee) || 0,
        due_date: assignDueDate || null,
        status: "pending",
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Fee assigned to student.");
      setAssignOpen(false);
      qc.invalidateQueries({ queryKey: ["student-fee-assignments"] });
    },
    onError: () => toast.error("Unable to assign fee."),
  });

  const collectPaymentMutation = useMutation({
    mutationFn: async () => {
      const amt = parseFloat(payAmount);
      if (!payStudentId || !selectedFeeId || !amt || amt <= 0) {
        throw new Error("Enter valid payment details");
      }
      const { data, error } = await supabase.rpc("rpc_record_payment", {
        p_student_id: payStudentId,
        p_school_fee_id: selectedFeeId,
        p_amount: amt,
        p_payment_method: payMethod,
        p_reference_number: payRef || null,
        p_idempotency_key: idemKey,
      });
      if (error) throw error;
      return data as { receipt: Receipt };
    },
    onSuccess: (res) => {
      toast.success("Payment recorded successfully.");
      setReceiptData(res.receipt);
      setPayStep(6);
      qc.invalidateQueries({ queryKey: ["student-fee-assignments"] });
      qc.invalidateQueries({ queryKey: ["payments"] });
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
  const selectedFeeObj = studentOutstanding.find((f) => f.id === selectedFeeId);
  const selectedStudentObj = students?.find((s) => s.id === payStudentId);

  const openCollectModal = (presetStudentId?: string, presetFeeId?: string, presetBalance?: number) => {
    setPayStudentId(presetStudentId || "");
    setSelectedFeeId(presetFeeId || "");
    setPayAmount(presetBalance ? String(presetBalance) : "");
    setPayRef("");
    setReceiptData(null);
    setIdemKey(crypto.randomUUID());
    setPayStep(presetFeeId ? 3 : presetStudentId ? 2 : 1);
    setPayOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="School Fees"
        description="Manage class-wise fee structures, student fee assignments, and fee collections."
        actions={
          canManage && (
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
                Assign Student Fee
              </Button>
              <Button onClick={() => openCollectModal()}>
                <CreditCard className="h-4 w-4" />
                Collect Fees
              </Button>
            </>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Fees" value={formatINR(totalFees)} icon={<IndianRupee className="h-5 w-5" />} />
        <StatCard title="Collected Amount" value={formatINR(totalCollected)} icon={<IndianRupee className="h-5 w-5" />} trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10" />
        <StatCard title="Pending Amount" value={formatINR(totalPending)} icon={<IndianRupee className="h-5 w-5" />} trendColor="text-amber-600 dark:text-amber-400 bg-amber-500/10" />
        <StatCard title="Overdue Amount" value={formatINR(overdueAmount)} icon={<IndianRupee className="h-5 w-5" />} trendColor="text-red-600 dark:text-red-400 bg-red-500/10" />
      </div>

      <Tabs defaultValue="assignments">
        <TabsList>
          <TabsTrigger value="assignments">Student Fees</TabsTrigger>
          <TabsTrigger value="structures">Class Fee Structures</TabsTrigger>
          <TabsTrigger value="categories">Fee Categories</TabsTrigger>
        </TabsList>

        <TabsContent value="assignments">
          <Card>
            <CardContent className="p-0">
              {isLoading ? (
                <LoadingSkeleton rows={6} />
              ) : (assignments ?? []).length === 0 ? (
                <EmptyState title="No fees assigned" description="Assign school fees to students to begin tracking collections." />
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
                    {(assignments ?? []).map((a) => (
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
                          <TableCell className="text-right">
                            {Number(a.balance_amount) > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openCollectModal(a.student_id, a.id, Number(a.balance_amount))}
                              >
                                Collect Fees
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(structures ?? []).map((st) => (
              <Card key={st.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-semibold text-foreground">{st.name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {st.classes?.name} • {st.academic_years?.name} • <span className="capitalize">{st.frequency}</span>
                      </p>
                    </div>
                    <Badge className="text-sm">{formatINR(st.total_amount)}</Badge>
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
        </TabsContent>

        <TabsContent value="categories">
          <Card>
            <CardContent className="p-4 flex flex-wrap gap-2">
              {(categories ?? []).map((c) => (
                <Badge key={c.id} variant="outline" className="px-3 py-1.5 text-sm">
                  {c.name}
                </Badge>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Step-by-Step Collect Fees Modal */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Collect Fees (Step {payStep} of 6)</DialogTitle>
          </DialogHeader>

          {payStep === 1 && (
            <div className="space-y-3">
              <Label>Step 1: Select Student</Label>
              <Select value={payStudentId} onValueChange={(v) => { setPayStudentId(v); setSelectedFeeId(""); }}>
                <SelectTrigger><SelectValue placeholder="Choose student" /></SelectTrigger>
                <SelectContent>
                  {(students ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.admission_number})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {payStep === 2 && (
            <div className="space-y-3">
              <Label>Step 2: Select Outstanding Fee</Label>
              {studentOutstanding.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">No pending school fees for this student.</p>
              ) : (
                <div className="space-y-2">
                  {studentOutstanding.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => { setSelectedFeeId(f.id); setPayAmount(String(f.balance_amount)); }}
                      className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-colors ${
                        selectedFeeId === f.id ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div>
                        <p className="font-medium text-sm">{f.title}</p>
                        <p className="text-xs text-muted-foreground">Due: {formatDateIST(f.due_date)}</p>
                      </div>
                      <span className="font-semibold text-sm">{formatINR(f.balance_amount)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {payStep === 3 && (
            <div className="space-y-3">
              <Label>Step 3: Enter Payment Amount (₹)</Label>
              <p className="text-xs text-muted-foreground">
                Pending Balance: <strong>{formatINR(selectedFeeObj?.balance_amount)}</strong>
              </p>
              <Input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            </div>
          )}

          {payStep === 4 && (
            <div className="space-y-3">
              <Label>Step 4: Select Payment Method</Label>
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
              <div className="space-y-1">
                <Label>Reference Number (Optional)</Label>
                <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UPI Ref / Cheque #" />
              </div>
            </div>
          )}

          {payStep === 5 && (
            <Card>
              <CardContent className="p-4 space-y-2 text-sm">
                <p className="font-semibold">Step 5: Review & Confirm</p>
                <div className="flex justify-between"><span className="text-muted-foreground">Student</span><span>{selectedStudentObj?.first_name} {selectedStudentObj?.last_name}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Fee</span><span>{selectedFeeObj?.title}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Method</span><span className="uppercase">{payMethod}</span></div>
                <div className="flex justify-between font-bold text-base pt-2 border-t border-border"><span>Amount</span><span className="text-primary">{formatINR(payAmount)}</span></div>
              </CardContent>
            </Card>
          )}

          {payStep === 6 && receiptData && (
            <div className="text-center space-y-3 py-4">
              <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
              <h3 className="text-lg font-bold">Payment Recorded Successfully</h3>
              <p className="text-sm text-muted-foreground">
                Receipt #: <strong className="font-mono text-foreground">{receiptData.receipt_number}</strong>
              </p>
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
            {payStep < 6 ? (
              <>
                <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
                {payStep > 1 && (
                  <Button variant="outline" onClick={() => setPayStep((s) => s - 1)}>Back</Button>
                )}
                {payStep < 5 ? (
                  <Button
                    disabled={(payStep === 1 && !payStudentId) || (payStep === 2 && !selectedFeeId)}
                    onClick={() => setPayStep((s) => s + 1)}
                  >
                    Next
                  </Button>
                ) : (
                  <Button onClick={() => collectPaymentMutation.mutate()} disabled={collectPaymentMutation.isPending}>
                    {collectPaymentMutation.isPending ? "Recording..." : "Confirm Payment"}
                  </Button>
                )}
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

      {/* Assign Student Fee Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Assign Fee to Student</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Student</Label>
              <Select value={assignStudentId} onValueChange={setAssignStudentId}>
                <SelectTrigger><SelectValue placeholder="Select student" /></SelectTrigger>
                <SelectContent>
                  {(students ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.admission_number})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Fee Title</Label><Input value={assignTitle} onChange={(e) => setAssignTitle(e.target.value)} /></div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1"><Label>Amount (₹)</Label><Input type="number" value={assignAmount} onChange={(e) => setAssignAmount(e.target.value)} /></div>
              <div className="space-y-1"><Label>Discount (₹)</Label><Input type="number" value={assignDiscount} onChange={(e) => setAssignDiscount(e.target.value)} /></div>
              <div className="space-y-1"><Label>Late Fee (₹)</Label><Input type="number" value={assignLateFee} onChange={(e) => setAssignLateFee(e.target.value)} /></div>
            </div>
            <div className="space-y-1"><Label>Due Date</Label><Input type="date" value={assignDueDate} onChange={(e) => setAssignDueDate(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button onClick={() => assignFeeMutation.mutate()}>Assign Fee</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
