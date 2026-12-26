import React, { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload, FileText, Download, Loader2, User } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { Student } from "@/types/database";
import { formatDateIST, formatINR } from "@/lib/utils";
import { uploadPrivateFile, getSignedFileUrl } from "@/services/storage";
import { StatusBadge } from "@/components/common/PagePrimitives";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function StudentProfileModal({
  student,
  open,
  onOpenChange,
}: {
  student: Student | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { profile, user } = useAuth();
  const qc = useQueryClient();
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [docTitle, setDocTitle] = useState("");
  const [docType, setDocType] = useState("Birth Certificate");
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    if (student?.photo_path) {
      getSignedFileUrl("student-photos", student.photo_path).then((url) => {
        if (active) setPhotoUrl(url);
      });
    } else {
      setPhotoUrl(null);
    }
    return () => {
      active = false;
    };
  }, [student?.photo_path]);

  const { data: guardians } = useQuery({
    queryKey: ["student-guardians", student?.id],
    enabled: !!student?.id && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_guardians")
        .select("is_primary, guardians(*)")
        .eq("student_id", student!.id);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: attendance } = useQuery({
    queryKey: ["student-attendance-profile", student?.id],
    enabled: !!student?.id && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_attendance")
        .select("*")
        .eq("student_id", student!.id)
        .order("attendance_date", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: schoolFees } = useQuery({
    queryKey: ["student-school-fees-profile", student?.id],
    enabled: !!student?.id && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_fee_assignments")
        .select("*, fee_installments(id, installment_number, title, due_date, amount, paid_amount, paid_date, status)")
        .eq("student_id", student!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: vanFees } = useQuery({
    queryKey: ["student-van-fees-profile", student?.id],
    enabled: !!student?.id && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("van_fee_records")
        .select("*, transport_routes(route_name)")
        .eq("student_id", student!.id)
        .order("billing_year", { ascending: false })
        .order("billing_month", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: payments } = useQuery({
    queryKey: ["student-payments-profile", student?.id],
    enabled: !!student?.id && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("*, receipts(receipt_number)")
        .eq("student_id", student!.id)
        .order("payment_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: documents } = useQuery({
    queryKey: ["student-documents-profile", student?.id],
    enabled: !!student?.id && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_documents")
        .select("*")
        .eq("student_id", student!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const uploadDocMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!profile?.school_id || !student) throw new Error("Missing school/student");
      const path = await uploadPrivateFile(
        "student-documents",
        profile.school_id,
        file,
        `student-${student.id}`
      );
      const { error } = await supabase.from("student_documents").insert({
        school_id: profile.school_id,
        student_id: student.id,
        document_type: docType,
        title: docTitle.trim() || file.name,
        file_path: path,
        file_size: file.size,
        mime_type: file.type,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Document uploaded successfully.");
      setDocTitle("");
      qc.invalidateQueries({ queryKey: ["student-documents-profile", student?.id] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Upload failed"),
  });

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile?.school_id || !student) return;
    setUploading(true);
    try {
      const path = await uploadPrivateFile("student-photos", profile.school_id, file, "students");
      const { error } = await supabase
        .from("students")
        .update({ photo_path: path, updated_by: user?.id })
        .eq("id", student.id);
      if (error) throw error;
      const url = await getSignedFileUrl("student-photos", path);
      setPhotoUrl(url);
      toast.success("Student photo updated.");
      qc.invalidateQueries({ queryKey: ["students"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Photo upload failed");
    } finally {
      setUploading(false);
    }
  };

  if (!student) return null;

  const schoolFeePending = (schoolFees ?? []).reduce((s, f) => s + Number(f.balance_amount), 0);
  const vanFeePending = (vanFees ?? []).reduce((s, v) => s + Number(v.balance_amount), 0);

  // Build unified payment history combining formal receipts + school fee term installments + paid van fee records
  type UnifiedPaymentRow = {
    id: string;
    date: string | null;
    ref: string;
    category: string;
    method: string;
    amount: number;
    status: string;
  };

  const formalRows: UnifiedPaymentRow[] = (payments ?? []).map((p) => {
    const recs = p.receipts as Array<{ receipt_number: string }> | null;
    return {
      id: `pay-${p.id}`,
      date: p.payment_date,
      ref: recs?.[0]?.receipt_number || "-",
      category: "Billing Payment",
      method: String(p.payment_method || "-").replace("_", " ").toUpperCase(),
      amount: Number(p.amount || 0),
      status: p.status,
    };
  });

  const termRows: UnifiedPaymentRow[] = [];
  for (const fee of schoolFees ?? []) {
    const insts = (fee as unknown as {
      fee_installments?: Array<{
        id: string;
        installment_number: number;
        title: string;
        paid_amount: number;
        paid_date: string | null;
        status: string;
      }>;
    }).fee_installments ?? [];
    for (const inst of insts) {
      if (Number(inst.paid_amount || 0) > 0) {
        termRows.push({
          id: `term-${inst.id}`,
          date: inst.paid_date,
          ref: inst.title,
          category: "School Fee",
          method: "LEDGER",
          amount: Number(inst.paid_amount || 0),
          status: "paid",
        });
      }
    }
  }

  const vanPaidRows: UnifiedPaymentRow[] = (vanFees ?? [])
    .filter((v) => Number(v.paid_amount || 0) > 0)
    .map((v) => ({
      id: `van-${v.id}`,
      date: v.due_date,
      ref: v.billing_period_label,
      category: "Van Fee",
      method: "TRANSPORT",
      amount: Number(v.paid_amount || 0),
      status: v.status,
    }));

  const unifiedPayments: UnifiedPaymentRow[] = [
    ...formalRows,
    ...(formalRows.length === 0 ? termRows : []),
    ...(formalRows.length === 0 ? vanPaidRows : []),
  ].sort((a, b) => {
    const da = a.date ? new Date(a.date).getTime() : 0;
    const db = b.date ? new Date(b.date).getTime() : 0;
    return db - da;
  });

  const totalPaid =
    formalRows.length > 0
      ? formalRows.reduce((s, p) => s + p.amount, 0)
      : termRows.reduce((s, p) => s + p.amount, 0) + vanPaidRows.reduce((s, p) => s + p.amount, 0);
  const presentDays = (attendance ?? []).filter((a) => a.status === "present" || a.status === "late").length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-2xl bg-primary/10 border border-border overflow-hidden flex items-center justify-center shrink-0">
              {photoUrl ? (
                <img src={photoUrl} alt={student.first_name} className="h-full w-full object-cover" />
              ) : (
                <User className="h-7 w-7 text-primary" />
              )}
            </div>
            <div>
              <DialogTitle className="text-xl">
                {student.first_name} {student.last_name}
              </DialogTitle>
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-muted-foreground">
                <span>Adm #: <strong className="text-foreground font-mono">{student.admission_number}</strong></span>
                <span>•</span>
                <span>Class: <strong className="text-foreground">{student.classes?.name || "-"} {student.sections?.name || ""}</strong></span>
                <span>•</span>
                <StatusBadge status={student.status} />
              </div>
            </div>
          </div>
        </DialogHeader>

        <Tabs defaultValue="overview" className="mt-2">
          <TabsList className="w-full justify-start">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="personal">Personal Details</TabsTrigger>
            <TabsTrigger value="parent">Parent Details</TabsTrigger>
            <TabsTrigger value="attendance">Attendance</TabsTrigger>
            <TabsTrigger value="school_fees">School Fees</TabsTrigger>
            <TabsTrigger value="van_fees">Van Fees</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="payments">Payment History</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">School Fees Pending</p><p className="text-lg font-bold mt-1">{formatINR(schoolFeePending)}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Van Fees Pending</p><p className="text-lg font-bold mt-1">{formatINR(vanFeePending)}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total Paid</p><p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1">{formatINR(totalPaid)}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Recent Attendance</p><p className="text-lg font-bold mt-1">{presentDays} / {(attendance ?? []).length} days</p></CardContent></Card>
            </div>
            <Card>
              <CardContent className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Academic Year</p><p className="font-medium">{student.academic_years?.name || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Roll Number</p><p className="font-medium">{student.roll_number || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Guardian Contact</p><p className="font-medium">{student.guardian_contact || "-"}</p></div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="personal" className="space-y-4">
            <Card>
              <CardContent className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Date of Birth</p><p className="font-medium">{formatDateIST(student.date_of_birth)}</p></div>
                <div><p className="text-xs text-muted-foreground">Gender</p><p className="font-medium">{student.gender || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Blood Group</p><p className="font-medium">{student.blood_group || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Roll Number</p><p className="font-medium">{student.roll_number || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Admission Date</p><p className="font-medium">{formatDateIST(student.admission_date)}</p></div>
                <div><p className="text-xs text-muted-foreground">Transport Required</p><p className="font-medium">{student.transport_required ? "Yes" : "No"}</p></div>
                <div className="col-span-2 sm:col-span-3"><p className="text-xs text-muted-foreground">Address</p><p className="font-medium">{student.address || "-"}</p></div>
              </CardContent>
            </Card>
            <div className="flex items-center gap-3">
              <Label className="cursor-pointer inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card hover:bg-accent text-xs font-medium">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Upload / Change Photo
                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
              </Label>
            </div>
          </TabsContent>

          <TabsContent value="parent" className="space-y-3">
            <Card>
              <CardContent className="p-4 grid grid-cols-2 gap-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Father&apos;s Name</p><p className="font-medium">{student.father_name || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Mother&apos;s Name</p><p className="font-medium">{student.mother_name || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Guardian Contact</p><p className="font-medium">{student.guardian_contact || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Emergency Contact</p><p className="font-medium">{student.emergency_contact || "-"}</p></div>
              </CardContent>
            </Card>
            {(guardians ?? []).length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Name</TableHead><TableHead>Relation</TableHead><TableHead>Mobile</TableHead><TableHead>Email</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {(guardians ?? []).map((g, idx) => {
                    const guard = g.guardians as unknown as { full_name: string; relation: string; mobile: string; email: string } | null;
                    return (
                      <TableRow key={idx}>
                        <TableCell className="font-medium">{guard?.full_name}</TableCell>
                        <TableCell>{guard?.relation}</TableCell>
                        <TableCell>{guard?.mobile}</TableCell>
                        <TableCell>{guard?.email || "-"}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </TabsContent>

          <TabsContent value="attendance">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Status</TableHead><TableHead>Remarks</TableHead></TableRow></TableHeader>
              <TableBody>
                {(attendance ?? []).length === 0 ? (
                  <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-6">No attendance records yet</TableCell></TableRow>
                ) : (
                  (attendance ?? []).map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{formatDateIST(a.attendance_date)}</TableCell>
                      <TableCell><StatusBadge status={a.status} /></TableCell>
                      <TableCell>{a.remarks || "-"}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TabsContent>

          <TabsContent value="school_fees">
            <Table>
              <TableHeader><TableRow><TableHead>Fee Title</TableHead><TableHead className="text-right">Net</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Balance</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {(schoolFees ?? []).length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">No school fees assigned</TableCell></TableRow>
                ) : (
                  (schoolFees ?? []).map((f) => (
                    <TableRow key={f.id}>
                      <TableCell className="font-medium">{f.title}</TableCell>
                      <TableCell className="text-right">{formatINR(f.net_amount)}</TableCell>
                      <TableCell className="text-right">{formatINR(f.paid_amount)}</TableCell>
                      <TableCell className="text-right font-semibold">{formatINR(f.balance_amount)}</TableCell>
                      <TableCell><StatusBadge status={f.status} /></TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TabsContent>

          <TabsContent value="van_fees">
            <Table>
              <TableHeader><TableRow><TableHead>Period</TableHead><TableHead>Route</TableHead><TableHead className="text-right">Net</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Balance</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {(vanFees ?? []).length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-6">No van fee records</TableCell></TableRow>
                ) : (
                  (vanFees ?? []).map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-medium">{v.billing_period_label}</TableCell>
                      <TableCell>{(v.transport_routes as { route_name?: string } | null)?.route_name || "-"}</TableCell>
                      <TableCell className="text-right">{formatINR(v.net_amount)}</TableCell>
                      <TableCell className="text-right">{formatINR(v.paid_amount)}</TableCell>
                      <TableCell className="text-right font-semibold">{formatINR(v.balance_amount)}</TableCell>
                      <TableCell><StatusBadge status={v.status} /></TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TabsContent>

          <TabsContent value="documents" className="space-y-4">
            <div className="flex flex-wrap items-end gap-3 p-3 rounded-xl bg-muted/40 border border-border">
              <div className="space-y-1 flex-1 min-w-[160px]">
                <Label className="text-xs">Document Title</Label>
                <Input placeholder="e.g., Transfer Certificate" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
              </div>
              <div className="space-y-1 w-44">
                <Label className="text-xs">Type</Label>
                <Input value={docType} onChange={(e) => setDocType(e.target.value)} />
              </div>
              <Label className="cursor-pointer">
                <span className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary-hover">
                  <Upload className="h-3.5 w-3.5" />
                  Upload File
                </span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadDocMutation.mutate(file);
                  }}
                />
              </Label>
            </div>

            <div className="space-y-2">
              {(documents ?? []).map((doc) => (
                <div key={doc.id} className="flex items-center justify-between p-3 rounded-xl border border-border bg-card">
                  <div className="flex items-center gap-3">
                    <FileText className="h-4 w-4 text-primary" />
                    <div>
                      <p className="text-sm font-medium">{doc.title}</p>
                      <p className="text-xs text-muted-foreground">{doc.document_type} • {formatDateIST(doc.created_at)}</p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      const url = await getSignedFileUrl("student-documents", doc.file_path);
                      if (url) window.open(url, "_blank", "noopener,noreferrer");
                      else toast.error("Could not generate download link");
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="payments">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Ref / Term / Month</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unifiedPayments.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-6">No payments recorded</TableCell></TableRow>
                ) : (
                  unifiedPayments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>{p.date ? formatDateIST(p.date) : "-"}</TableCell>
                      <TableCell className="text-xs font-medium">{p.category}</TableCell>
                      <TableCell className="font-mono text-xs">{p.ref}</TableCell>
                      <TableCell className="uppercase text-xs text-muted-foreground">{p.method}</TableCell>
                      <TableCell className="text-right font-semibold text-emerald-700 dark:text-emerald-400">{formatINR(p.amount)}</TableCell>
                      <TableCell><StatusBadge status={p.status} /></TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
