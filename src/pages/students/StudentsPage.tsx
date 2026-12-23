import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Plus, Search, Download, Upload, Eye, Edit, Archive, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { isNotFutureDate, isValidIsoDate, isValidPhone } from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import type { Student } from "@/types/database";
import { exportToExcel, formatINR, todayIST } from "@/lib/utils";
import { invalidateAllFinanceData, invalidateAllStudentData } from "@/lib/queryInvalidation";
import { ensureCurrentMonthVanFee } from "@/lib/vanFeeHelper";
import {
  PageHeader,
  LoadingSkeleton,
  EmptyState,
  PaginationBar,
  StatusBadge,
} from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { StudentProfileModal } from "./StudentProfileModal";

const studentSchema = z.object({
  admission_number: z.string().trim().optional(),
  first_name: z.string().trim().min(1, "First name is required"),
  last_name: z.string().trim().optional(),
  date_of_birth: z.string().optional().refine((v) => !v || isNotFutureDate(v), "Date of birth cannot be in the future"),
  gender: z.enum(["Male", "Female", "Other"]).optional(),
  blood_group: z.string().trim().optional(),
  class_id: z.string().optional(),
  section_id: z.string().optional(),
  roll_number: z.string().trim().optional(),
  academic_year_id: z.string().optional(),
  admission_date: z.string().refine(isValidIsoDate, "Select a valid admission date"),
  father_name: z.string().trim().optional(),
  mother_name: z.string().trim().optional(),
  guardian_contact: z.string().trim().optional().refine((v) => !v || isValidPhone(v), "Enter a valid 10-digit guardian contact number"),
  emergency_contact: z.string().trim().optional().refine((v) => !v || isValidPhone(v), "Enter a valid 10-digit emergency contact number"),
  address: z.string().trim().optional(),
  transport_required: z.boolean().default(false),
  status: z.enum(["active", "inactive", "archived", "graduated", "transferred"]).default("active"),
});

type StudentForm = z.infer<typeof studentSchema>;

const STEPS = [
  "Personal Details",
  "Parent Details",
  "Academic Details",
  "Transport Details",
  "Review & Save",
];

export function StudentsPage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("active");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [formOpen, setFormOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState<Student | null>(null);
  const [viewing, setViewing] = useState<Student | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Student | null>(null);
  const [vanRouteId, setVanRouteId] = useState("");
  const [vanFreq, setVanFreq] = useState<"monthly" | "quarterly" | "annual">("monthly");
  const [selectedFeeStructureId, setSelectedFeeStructureId] = useState<string>("auto");
  const [selectedDiscountId, setSelectedDiscountId] = useState<string>("none");

  const canManage = hasRole(["school_admin", "principal", "receptionist"]);

  const { data: classes } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data } = await supabase.from("classes").select("*").order("display_order");
      return data ?? [];
    },
  });

  const { data: sections } = useQuery({
    queryKey: ["sections"],
    queryFn: async () => {
      const { data } = await supabase.from("sections").select("*").order("name");
      return data ?? [];
    },
  });

  const { data: academicYears } = useQuery({
    queryKey: ["academic-years"],
    queryFn: async () => {
      const { data } = await supabase.from("academic_years").select("*").order("start_date", { ascending: false });
      return data ?? [];
    },
  });

  const { data: transportRoutes } = useQuery({
    queryKey: ["transport-routes-active"],
    queryFn: async () => {
      const { data } = await supabase
        .from("transport_routes")
        .select("id, route_name, vehicle_id, monthly_fee")
        .eq("is_active", true)
        .order("route_name");
      return data ?? [];
    },
  });

  const { data: feeStructures } = useQuery({
    queryKey: ["fee-structures-student-form"],
    queryFn: async () => {
      const { data } = await supabase
        .from("fee_structures")
        .select("id, name, class_id, academic_year_id, frequency, total_amount, is_active, fee_structure_items(amount, fee_categories(name))")
        .eq("is_active", true)
        .order("total_amount", { ascending: false });
      return (data ?? []) as unknown as Array<{
        id: string;
        name: string;
        class_id: string;
        academic_year_id: string;
        frequency: "monthly" | "quarterly" | "annual" | "one_time";
        total_amount: number;
        is_active: boolean;
        fee_structure_items?: Array<{ amount: number; fee_categories?: { name: string } | null }>;
      }>;
    },
  });

  const { data: feeDiscounts } = useQuery({
    queryKey: ["fee-discounts-student-form"],
    queryFn: async () => {
      const { data } = await supabase
        .from("fee_discounts")
        .select("id, name, discount_type, value, is_active")
        .eq("is_active", true)
        .order("value", { ascending: true });
      return (data ?? []) as Array<{
        id: string;
        name: string;
        discount_type: "fixed" | "percentage";
        value: number;
        is_active: boolean;
      }>;
    },
  });

  const { data: studentsRes, isLoading } = useQuery({
    queryKey: ["students", search, classFilter, statusFilter, page],
    queryFn: async () => {
      let q = supabase
        .from("students")
        .select("*, classes(id, name), sections(id, name), academic_years(id, name)", { count: "exact" })
        .order("created_at", { ascending: false });

      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      if (classFilter !== "all") q = q.eq("class_id", classFilter);
      if (search.trim()) {
        q = q.or(
          `first_name.ilike.%${search.trim()}%,last_name.ilike.%${search.trim()}%,admission_number.ilike.%${search.trim()}%`
        );
      }

      const from = (page - 1) * pageSize;
      const { data, error, count } = await q.range(from, from + pageSize - 1);
      if (error) throw error;
      return { rows: (data ?? []) as Student[], count: count ?? 0 };
    },
  });

  const form = useForm<StudentForm>({
    resolver: zodResolver(studentSchema),
    defaultValues: { admission_date: todayIST(), gender: "Male", status: "active", transport_required: false },
  });

  const openCreate = () => {
    setEditing(null);
    setStep(0);
    setVanRouteId("");
    setVanFreq("monthly");
    setSelectedFeeStructureId("auto");
    setSelectedDiscountId("none");
    const currentYear = academicYears?.find((y) => y.is_current) ?? academicYears?.[0];
    form.reset({
      admission_number: "",
      first_name: "",
      last_name: "",
      date_of_birth: "",
      gender: "Male",
      blood_group: "",
      class_id: "",
      section_id: "",
      roll_number: "",
      academic_year_id: currentYear?.id ?? "",
      admission_date: todayIST(),
      father_name: "",
      mother_name: "",
      guardian_contact: "",
      emergency_contact: "",
      address: "",
      transport_required: false,
      status: "active",
    });
    setFormOpen(true);
  };

  const openEdit = async (s: Student) => {
    setEditing(s);
    setStep(0);
    setVanRouteId("");
    setVanFreq("monthly");
    setSelectedFeeStructureId("none");
    setSelectedDiscountId("none");
    if (s.transport_required) {
      const { data: ta } = await supabase
        .from("transport_assignments")
        .select("route_id, billing_frequency")
        .eq("student_id", s.id)
        .eq("status", "active")
        .maybeSingle();
      if (ta) {
        setVanRouteId(ta.route_id);
        setVanFreq(ta.billing_frequency as "monthly" | "quarterly" | "annual");
      }
    }
    form.reset({
      admission_number: s.admission_number,
      first_name: s.first_name,
      last_name: s.last_name,
      date_of_birth: s.date_of_birth ?? "",
      gender: s.gender ?? "Male",
      blood_group: s.blood_group ?? "",
      class_id: s.class_id ?? "",
      section_id: s.section_id ?? "",
      roll_number: s.roll_number ?? "",
      academic_year_id: s.academic_year_id ?? "",
      admission_date: s.admission_date,
      father_name: s.father_name ?? "",
      mother_name: s.mother_name ?? "",
      guardian_contact: s.guardian_contact ?? "",
      emergency_contact: s.emergency_contact ?? "",
      address: s.address ?? "",
      transport_required: s.transport_required,
      status: s.status,
    });
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (vals: StudentForm) => {
      if (!profile?.school_id) throw new Error("School missing");
      const defaultYearId =
        vals.academic_year_id ||
        academicYears?.find((y) => y.is_current)?.id ||
        academicYears?.[0]?.id ||
        null;
      const payload = {
        school_id: profile.school_id,
        admission_number: editing ? editing.admission_number : "",
        first_name: vals.first_name.trim(),
        last_name: vals.last_name?.trim() === "." ? "" : vals.last_name?.trim() || "",
        date_of_birth: vals.date_of_birth || null,
        gender: vals.gender || null,
        blood_group: vals.blood_group || null,
        class_id: vals.class_id || null,
        section_id: vals.section_id || null,
        roll_number: editing ? editing.roll_number || null : null,
        academic_year_id: defaultYearId,
        admission_date: vals.admission_date,
        father_name: vals.father_name || null,
        mother_name: vals.mother_name || null,
        guardian_contact: vals.guardian_contact || null,
        emergency_contact: vals.emergency_contact || null,
        address: vals.address || null,
        transport_required: vals.transport_required,
        status: vals.status,
        updated_by: user?.id,
      };

      let studentId = editing?.id;

      if (editing) {
        const { error } = await supabase.from("students").update(payload).eq("id", editing.id);
        if (error) throw error;
        if (payload.academic_year_id && payload.class_id) {
          await supabase.from("student_enrollments").upsert(
            {
              school_id: profile.school_id,
              student_id: editing.id,
              academic_year_id: payload.academic_year_id,
              class_id: payload.class_id,
              section_id: payload.section_id,
              roll_number: payload.roll_number,
              status: "enrolled",
              updated_by: user?.id,
            },
            { onConflict: "school_id,student_id,academic_year_id" }
          );

          // If student has no fee assignment yet, auto-assign matching class fee structure
          const { data: existingFee } = await supabase
            .from("student_fee_assignments")
            .select("id")
            .eq("school_id", profile.school_id)
            .eq("student_id", editing.id)
            .limit(1)
            .maybeSingle();

          if (!existingFee) {
            const { data: classStruct } = await supabase
              .from("fee_structures")
              .select("id, name, frequency, total_amount")
              .eq("school_id", profile.school_id)
              .eq("class_id", payload.class_id)
              .eq("academic_year_id", payload.academic_year_id)
              .limit(1)
              .maybeSingle();

            if (classStruct) {
              await supabase.from("student_fee_assignments").insert({
                school_id: profile.school_id,
                student_id: editing.id,
                academic_year_id: payload.academic_year_id,
                fee_structure_id: classStruct.id,
                title: classStruct.name,
                frequency: classStruct.frequency || "annual",
                base_amount: classStruct.total_amount,
                discount_amount: 0,
                late_fee_amount: 0,
                due_date: todayIST(),
                status: "pending",
                created_by: user?.id,
              });
            }
          }
        }
      } else {
        const { data: inserted, error } = await supabase
          .from("students")
          .insert({ ...payload, created_by: user?.id })
          .select()
          .single();
        if (error) throw error;
        studentId = inserted?.id;

        if (inserted && payload.academic_year_id && payload.class_id) {
          await supabase.from("student_enrollments").upsert(
            {
              school_id: profile.school_id,
              student_id: inserted.id,
              academic_year_id: payload.academic_year_id,
              class_id: payload.class_id,
              section_id: payload.section_id,
              roll_number: payload.roll_number,
              status: "enrolled",
              created_by: user?.id,
            },
            { onConflict: "school_id,student_id,academic_year_id" }
          );

          // Assign chosen Fee Structure (with optional Discount & 4 Term slots) to Student Fees
          const { data: existingFee } = await supabase
            .from("student_fee_assignments")
            .select("id")
            .eq("school_id", profile.school_id)
            .eq("student_id", inserted.id)
            .limit(1)
            .maybeSingle();

          if (!existingFee && selectedFeeStructureId !== "none") {
            const matching = (feeStructures ?? []).filter(
              (fs) => fs.class_id === payload.class_id && fs.academic_year_id === payload.academic_year_id
            );
            const chosenStruct =
              selectedFeeStructureId === "auto"
                ? matching[0]
                : (feeStructures ?? []).find((fs) => fs.id === selectedFeeStructureId) ?? matching[0];

            if (chosenStruct) {
              const baseAmt = Number(chosenStruct.total_amount || 0);
              const chosenDisc =
                selectedDiscountId !== "none"
                  ? (feeDiscounts ?? []).find((d) => d.id === selectedDiscountId)
                  : undefined;
              const discAmt = chosenDisc
                ? chosenDisc.discount_type === "percentage"
                  ? Math.round((baseAmt * Number(chosenDisc.value || 0)) / 100)
                  : Math.min(baseAmt, Number(chosenDisc.value || 0))
                : 0;
              const isFullWaiver = chosenDisc?.discount_type === "percentage" && Number(chosenDisc.value) >= 100;
              const netAmt = Math.max(0, baseAmt - discAmt);
              const feeTag = isFullWaiver
                ? "scholarship"
                : chosenDisc?.name.toLowerCase().includes("scholar")
                ? "scholarship"
                : discAmt > 0
                ? "concession"
                : null;

              const { data: createdAssign } = await supabase
                .from("student_fee_assignments")
                .insert({
                  school_id: profile.school_id,
                  student_id: inserted.id,
                  academic_year_id: payload.academic_year_id,
                  fee_structure_id: chosenStruct.id,
                  title: chosenStruct.name,
                  frequency: chosenStruct.frequency || "annual",
                  base_amount: baseAmt,
                  discount_amount: discAmt,
                  late_fee_amount: 0,
                  paid_amount: 0,
                  due_date: "2027-03-31",
                  status: netAmt === 0 ? "paid" : "pending",
                  fee_tag: feeTag,
                  ledger_notes: chosenDisc ? chosenDisc.name : null,
                  created_by: user?.id,
                })
                .select("id")
                .single();

              if (createdAssign) {
                const slots = [
                  { num: 1, title: "INITIAL", due: "2026-06-15" },
                  { num: 2, title: "TERM-I", due: "2026-08-31" },
                  { num: 3, title: "TERM-II", due: "2026-11-30" },
                  { num: 4, title: "TERM-III", due: "2027-02-28" },
                ];
                await supabase.from("fee_installments").insert(
                  slots.map((slot) => ({
                    school_id: profile.school_id!,
                    student_fee_assignment_id: createdAssign.id,
                    installment_number: slot.num,
                    title: slot.title,
                    due_date: slot.due,
                    amount: 0,
                    paid_amount: 0,
                    paid_date: null,
                    status: "pending",
                  }))
                );
              }
            }
          }
        }
        if (inserted && payload.father_name && payload.guardian_contact) {
          const { data: gData } = await supabase
            .from("guardians")
            .insert({
              school_id: profile.school_id,
              full_name: payload.father_name,
              relation: "Father",
              mobile: payload.guardian_contact,
              created_by: user?.id,
            })
            .select("id")
            .single();
          if (gData?.id) {
            await supabase.from("student_guardians").insert({
              school_id: profile.school_id,
              student_id: inserted.id,
              guardian_id: gData.id,
              is_primary: true,
            });
          }
        }
      }

      // Connect or disconnect Van / Transport Assignment
      if (studentId) {
        if (payload.transport_required && vanRouteId) {
          const route = (transportRoutes ?? []).find((r) => r.id === vanRouteId);
          if (route) {
            const { data: existingTa } = await supabase
              .from("transport_assignments")
              .select("id")
              .eq("student_id", studentId)
              .eq("status", "active")
              .maybeSingle();

            let taId = existingTa?.id;
            if (existingTa) {
              await supabase
                .from("transport_assignments")
                .update({
                  route_id: route.id,
                  vehicle_id: route.vehicle_id || null,
                  billing_frequency: vanFreq,
                  monthly_fee: route.monthly_fee,
                  updated_by: user?.id,
                })
                .eq("id", existingTa.id);
            } else {
              const { data: newTa } = await supabase
                .from("transport_assignments")
                .insert({
                  school_id: profile.school_id,
                  student_id: studentId,
                  route_id: route.id,
                  vehicle_id: route.vehicle_id || null,
                  billing_frequency: vanFreq,
                  monthly_fee: route.monthly_fee,
                  start_date: todayIST(),
                  status: "active",
                  created_by: user?.id,
                })
                .select("id")
                .single();
              taId = newTa?.id;
            }
            if (taId) {
              await ensureCurrentMonthVanFee({
                schoolId: profile.school_id,
                studentId,
                transportAssignmentId: taId,
                routeId: route.id,
                frequency: vanFreq,
                monthlyFee: Number(route.monthly_fee),
                userId: user?.id,
              });
            }
          }
        } else if (!payload.transport_required && editing) {
          await supabase
            .from("transport_assignments")
            .update({ status: "inactive", end_date: todayIST(), updated_by: user?.id })
            .eq("student_id", studentId)
            .eq("status", "active");
        }
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Student updated successfully." : "Student created and linked across modules.");
      setFormOpen(false);
      invalidateAllStudentData(qc);
      invalidateAllFinanceData(qc);
    },
    onError: () => toast.error("Unable to save student. Please check admission number and required fields."),
  });

  const archiveMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("students")
        .update({ status: "archived", updated_by: user?.id })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Student archived.");
      setArchiveTarget(null);
      invalidateAllStudentData(qc);
    },
  });

  const handleBulkImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile?.school_id) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      if (rows.length === 0) {
        toast.error("Spreadsheet is empty.");
        return;
      }
      const currentYear = academicYears?.find((y) => y.is_current) ?? academicYears?.[0];
      const payload = rows.map((r) => ({
        school_id: profile.school_id!,
        admission_number: String(r.admission_number || r["Admission Number"] || "").trim(),
        first_name: String(r.first_name || r["First Name"] || "").trim(),
        last_name: String(r.last_name || r["Last Name"] || "").trim() === "." ? "" : String(r.last_name || r["Last Name"] || "").trim(),
        gender: (r.gender || r["Gender"] || "Male") as "Male" | "Female" | "Other",
        father_name: r.father_name ? String(r.father_name) : null,
        guardian_contact: r.guardian_contact ? String(r.guardian_contact) : null,
        academic_year_id: currentYear?.id ?? null,
        admission_date: todayIST(),
        status: "active",
        created_by: user?.id,
      })).filter((r) => r.first_name);

      const { error } = await supabase.from("students").insert(payload);
      if (error) throw error;
      toast.success(`Imported ${payload.length} student(s).`);
      invalidateAllStudentData(qc);
    } catch {
      toast.error("Bulk import failed. Please verify the spreadsheet columns.");
    } finally {
      e.target.value = "";
    }
  };

  const selectedClassId = form.watch("class_id");
  const filteredSections = selectedClassId
    ? (sections ?? []).filter((sec) => sec.class_id === selectedClassId)
    : [];
  const vals = form.watch();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description="Manage student admissions and records."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                const rows = (studentsRes?.rows ?? []).map((s) => ({
                  "Admission Number": s.admission_number,
                  "First Name": s.first_name,
                  "Last Name": s.last_name,
                  Class: s.classes?.name || "",
                  Section: s.sections?.name || "",
                  "Roll No": s.roll_number || "",
                  Gender: s.gender || "",
                  "Guardian Contact": s.guardian_contact || "",
                  Transport: s.transport_required ? "Yes" : "No",
                  Status: s.status,
                }));
                exportToExcel(rows, "pyrowedu-students");
              }}
            >
              <Download className="h-4 w-4" />
              Export
            </Button>
            {canManage && (
              <>
                <Label className="cursor-pointer">
                  <span className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-border bg-card shadow-sm hover:bg-accent text-sm font-medium">
                    <Upload className="h-4 w-4" />
                    Import Students
                  </span>
                  <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleBulkImport} />
                </Label>
                <Button onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Add Student
                </Button>
              </>
            )}
          </>
        }
      />

      <Card>
        <CardContent className="p-4 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
            <Input
              placeholder="Search by student name or admission number..."
              className="pl-9"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
          <Select value={classFilter} onValueChange={(v) => { setClassFilter(v); setPage(1); }}>
            <SelectTrigger className="w-44"><SelectValue placeholder="All Classes" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Classes</SelectItem>
              {(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-40"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
              <SelectItem value="graduated">Graduated</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSkeleton rows={6} />
          ) : (studentsRes?.rows ?? []).length === 0 ? (
            <EmptyState
              title="No students found"
              description="Add your first student or adjust your search and class filters."
              action={canManage ? <Button onClick={openCreate}>Add Student</Button> : undefined}
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Admission #</TableHead>
                    <TableHead>Class & Section</TableHead>
                    <TableHead>Parent Contact</TableHead>
                    <TableHead>Transport</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {studentsRes!.rows.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="h-8 w-8">
                            <AvatarFallback>{`${s.first_name[0] || ""}${(s.last_name && s.last_name !== "." ? s.last_name[0] : s.first_name[1]) || ""}`.toUpperCase()}</AvatarFallback>
                          </Avatar>
                          <span className="font-medium text-foreground">{[s.first_name, s.last_name && s.last_name !== "." ? s.last_name : ""].filter(Boolean).join(" ")}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{s.admission_number}</TableCell>
                      <TableCell>{s.classes?.name || "-"} {s.sections?.name ? `- ${s.sections.name}` : ""}</TableCell>
                      <TableCell>{s.guardian_contact || "-"}</TableCell>
                      <TableCell>
                        <Badge variant={s.transport_required ? "default" : "secondary"}>
                          {s.transport_required ? "Van" : "No"}
                        </Badge>
                      </TableCell>
                      <TableCell><StatusBadge status={s.status} /></TableCell>
                      <TableCell className="text-right space-x-1">
                        <Button variant="ghost" size="icon" onClick={() => setViewing(s)} title="View Profile">
                          <Eye className="h-4 w-4" />
                        </Button>
                        {canManage && (
                          <>
                            <Button variant="ghost" size="icon" onClick={() => openEdit(s)} title="Edit">
                              <Edit className="h-4 w-4" />
                            </Button>
                            {s.status !== "archived" && (
                              <Button variant="ghost" size="icon" onClick={() => setArchiveTarget(s)} title="Archive">
                                <Archive className="h-4 w-4 text-amber-500" />
                              </Button>
                            )}
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <PaginationBar page={page} pageSize={pageSize} total={studentsRes!.count} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Multi-step Add / Edit Student Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Student" : "Add Student"}</DialogTitle>
          </DialogHeader>

          {/* Progress indicator */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
            {STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={async () => {
                  if (idx <= step) {
                    setStep(idx);
                    return;
                  }
                  const fieldsByStep: Record<number, Array<keyof StudentForm>> = {
                    0: ["first_name", "admission_date", "date_of_birth"],
                    1: ["guardian_contact", "emergency_contact"],
                  };
                  const fields = fieldsByStep[step];
                  if (fields) {
                    const ok = await form.trigger(fields);
                    if (!ok) {
                      const firstErr = fields
                        .map((f) => form.formState.errors[f]?.message)
                        .find(Boolean);
                      toast.error(firstErr ? String(firstErr) : "Please complete all required fields before proceeding.");
                      return;
                    }
                  }
                  setStep(idx);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  idx === step
                    ? "bg-primary text-primary-foreground"
                    : idx < step
                    ? "bg-primary/15 text-primary"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                <span className="h-4 w-4 rounded-full bg-background/20 flex items-center justify-center text-[10px]">
                  {idx < step ? <Check className="h-3 w-3" /> : idx + 1}
                </span>
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v), (errs) => { const first = Object.values(errs)[0]?.message; toast.error(first ? String(first) : "Please check all required student fields."); })} className="space-y-4">
            {step === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Admission Number</Label>
                  <Input
                    value={editing ? editing.admission_number : ""}
                    placeholder="Auto-generated on save (e.g. SRA132)"
                    readOnly
                    disabled
                    className="bg-muted/70 font-mono text-muted-foreground cursor-not-allowed"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Admission Date *</Label>
                  <Input type="date" {...form.register("admission_date")} />
                  {form.formState.errors.admission_date && (
                    <p className="text-xs text-destructive">{form.formState.errors.admission_date.message}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label>First Name *</Label>
                  <Input {...form.register("first_name")} placeholder="Arun" />
                  {form.formState.errors.first_name && (
                    <p className="text-xs text-destructive">{form.formState.errors.first_name.message}</p>
                  )}
                </div>
                <div className="space-y-1"><Label>Last Name</Label><Input {...form.register("last_name")} placeholder="Kumar (optional)" /></div>
                <div className="space-y-1">
                  <Label>Date of Birth</Label>
                  <Input type="date" {...form.register("date_of_birth")} />
                  {form.formState.errors.date_of_birth && (
                    <p className="text-xs text-destructive">{form.formState.errors.date_of_birth.message}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label>Gender</Label>
                  <Select value={vals.gender || "Male"} onValueChange={(v) => form.setValue("gender", v as "Male" | "Female" | "Other")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Male">Male</SelectItem>
                      <SelectItem value="Female">Female</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>Blood Group</Label><Input {...form.register("blood_group")} placeholder="O+" /></div>
              </div>
            )}

            {step === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1"><Label>Father&apos;s Name</Label><Input {...form.register("father_name")} /></div>
                <div className="space-y-1"><Label>Mother&apos;s Name</Label><Input {...form.register("mother_name")} /></div>
                <div className="space-y-1">
                  <Label>Parent Contact</Label>
                  <PhoneInput
                    value={vals.guardian_contact || ""}
                    onValueChange={(val) => form.setValue("guardian_contact", val, { shouldValidate: true })}
                  />
                  {form.formState.errors.guardian_contact && (
                    <p className="text-xs text-destructive">{form.formState.errors.guardian_contact.message}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label>Emergency Contact</Label>
                  <PhoneInput
                    value={vals.emergency_contact || ""}
                    onValueChange={(val) => form.setValue("emergency_contact", val, { shouldValidate: true })}
                  />
                  {form.formState.errors.emergency_contact && (
                    <p className="text-xs text-destructive">{form.formState.errors.emergency_contact.message}</p>
                  )}
                </div>
                <div className="space-y-1 sm:col-span-2"><Label>Residential Address</Label><Input {...form.register("address")} /></div>
              </div>
            )}

            {step === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Academic Year</Label>
                  <Select value={vals.academic_year_id || ""} onValueChange={(v) => form.setValue("academic_year_id", v)}>
                    <SelectTrigger><SelectValue placeholder="Select year" /></SelectTrigger>
                    <SelectContent>{(academicYears ?? []).map((y) => <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Class</Label>
                  <Select
                    value={vals.class_id || ""}
                    onValueChange={(v) => {
                      form.setValue("class_id", v);
                      form.setValue("section_id", "");
                      const firstMatch = (feeStructures ?? []).find((fs) => fs.class_id === v);
                      setSelectedFeeStructureId(firstMatch ? firstMatch.id : "auto");
                    }}
                  >
                    <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                    <SelectContent>{(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Section</Label>
                  <Select
                    value={vals.section_id || ""}
                    onValueChange={(v) => form.setValue("section_id", v)}
                    disabled={!selectedClassId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={selectedClassId ? "Select section" : "Select class first"} />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredSections.map((sec) => (
                        <SelectItem key={sec.id} value={sec.id}>{sec.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Roll Number</Label>
                  <Input
                    value={editing ? editing.roll_number || editing.admission_number : ""}
                    placeholder="Auto-generated on save (e.g. SRA132)"
                    readOnly
                    disabled
                    className="bg-muted/70 font-mono text-muted-foreground cursor-not-allowed"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Status</Label>
                  <Select value={vals.status} onValueChange={(v) => form.setValue("status", v as StudentForm["status"])}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                      <SelectItem value="graduated">Graduated</SelectItem>
                      <SelectItem value="transferred">Transferred</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {!editing && (
                  <div className="sm:col-span-2 rounded-xl border border-primary/20 bg-primary/[0.03] p-3.5 space-y-3 mt-1">
                    <div className="text-xs font-semibold text-foreground uppercase tracking-wide">
                      School Fee Structure to Follow
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs">Fee Structure</Label>
                        <Select
                          value={selectedFeeStructureId}
                          onValueChange={setSelectedFeeStructureId}
                          disabled={!selectedClassId}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder={selectedClassId ? "Select fee structure" : "Select class first"} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No Fee Assignment (Skip)</SelectItem>
                            {(feeStructures ?? [])
                              .filter((fs) => !selectedClassId || fs.class_id === selectedClassId)
                              .map((fs) => (
                                <SelectItem key={fs.id} value={fs.id}>
                                  {fs.name} ({formatINR(fs.total_amount)})
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Discount / Concession (Optional)</Label>
                        <Select
                          value={selectedDiscountId}
                          onValueChange={setSelectedDiscountId}
                          disabled={selectedFeeStructureId === "none"}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="No discount" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No Discount (Standard Fee)</SelectItem>
                            {(feeDiscounts ?? []).map((d) => (
                              <SelectItem key={d.id} value={d.id}>
                                {d.name} ({d.discount_type === "percentage" ? `${d.value}%` : formatINR(d.value)})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {(() => {
                      if (selectedFeeStructureId === "none" || !selectedClassId) return null;
                      const matching = (feeStructures ?? []).filter((fs) => fs.class_id === selectedClassId);
                      const chosen =
                        selectedFeeStructureId === "auto"
                          ? matching[0]
                          : (feeStructures ?? []).find((fs) => fs.id === selectedFeeStructureId) ?? matching[0];
                      if (!chosen) return null;
                      const base = Number(chosen.total_amount || 0);
                      const disc =
                        selectedDiscountId !== "none"
                          ? (feeDiscounts ?? []).find((d) => d.id === selectedDiscountId)
                          : undefined;
                      const discAmt = disc
                        ? disc.discount_type === "percentage"
                          ? Math.round((base * Number(disc.value || 0)) / 100)
                          : Math.min(base, Number(disc.value || 0))
                        : 0;
                      const net = Math.max(0, base - discAmt);
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-background/80 border border-border px-3 py-2 text-xs">
                          <span className="text-muted-foreground">
                            Standard: <strong className="text-foreground">{formatINR(base)}</strong>
                          </span>
                          {discAmt > 0 && (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              Discount: <strong>-{formatINR(discAmt)}</strong>
                            </span>
                          )}
                          <span className="font-semibold text-primary">
                            Net Annual Fee: {formatINR(net)}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Checkbox
                    id="transport_req"
                    checked={vals.transport_required}
                    onCheckedChange={(c) => {
                      const checked = !!c;
                      form.setValue("transport_required", checked);
                      if (checked && !vanRouteId && (transportRoutes ?? []).length > 0) {
                        setVanRouteId(transportRoutes![0].id);
                      }
                    }}
                  />
                  <Label htmlFor="transport_req">Student requires school van / bus transport</Label>
                </div>

                {vals.transport_required ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div className="space-y-1">
                      <Label>Assign Transport Route</Label>
                      <Select value={vanRouteId} onValueChange={setVanRouteId}>
                        <SelectTrigger><SelectValue placeholder="Select route" /></SelectTrigger>
                        <SelectContent>
                          {(transportRoutes ?? []).length === 0 ? (
                            <SelectItem value="_none" disabled>No active routes created yet</SelectItem>
                          ) : (
                            (transportRoutes ?? []).map((r) => (
                              <SelectItem key={r.id} value={r.id}>
                                {r.route_name} ({formatINR(r.monthly_fee)}/mo)
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Van Billing Frequency</Label>
                      <Select value={vanFreq} onValueChange={(v) => setVanFreq(v as typeof vanFreq)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="monthly">Monthly</SelectItem>
                          <SelectItem value="quarterly">Quarterly</SelectItem>
                          <SelectItem value="annual">Annual</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Enable above to connect the student directly to a van route and monthly van fees.
                  </p>
                )}
              </div>
            )}

            {step === 4 && (
              <Card>
                <CardContent className="p-4 grid grid-cols-2 gap-3 text-sm">
                  <div><p className="text-xs text-muted-foreground">Admission #</p><p className="font-mono font-semibold">{editing ? editing.admission_number : "Auto-generated on save"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Full Name</p><p className="font-semibold">{[vals.first_name, vals.last_name].filter(Boolean).join(" ") || "-"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Parent Contact</p><p>{vals.guardian_contact || "-"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Transport</p><p>{vals.transport_required ? "Required" : "Not Required"}</p></div>
                  {!editing && (
                    <div className="col-span-2 border-t border-border pt-2">
                      <p className="text-xs text-muted-foreground">School Fee Plan</p>
                      <p className="font-medium">
                        {selectedFeeStructureId === "none"
                          ? "Skipped (Assign later in School Fees)"
                          : (() => {
                              const matching = (feeStructures ?? []).filter((fs) => fs.class_id === selectedClassId);
                              const chosen =
                                selectedFeeStructureId === "auto"
                                  ? matching[0]
                                  : (feeStructures ?? []).find((fs) => fs.id === selectedFeeStructureId) ?? matching[0];
                              if (!chosen) return "Auto-matched when class is selected";
                              const disc =
                                selectedDiscountId !== "none"
                                  ? (feeDiscounts ?? []).find((d) => d.id === selectedDiscountId)
                                  : undefined;
                              const discAmt = disc
                                ? disc.discount_type === "percentage"
                                  ? Math.round((Number(chosen.total_amount) * Number(disc.value)) / 100)
                                  : Math.min(Number(chosen.total_amount), Number(disc.value))
                                : 0;
                              const net = Math.max(0, Number(chosen.total_amount) - discAmt);
                              return `${chosen.name} — Net ${formatINR(net)}${disc ? ` (${disc.name})` : ""}`;
                            })()}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              {step > 0 && (
                <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)}>
                  Back
                </Button>
              )}
              {step < STEPS.length - 1 ? (
                <Button
                  type="button"
                  onClick={async () => {
                    const fieldsByStep: Record<number, Array<keyof StudentForm>> = {
                      0: ["first_name", "admission_date", "date_of_birth"],
                      1: ["guardian_contact", "emergency_contact"],
                    };
                    const fields = fieldsByStep[step];
                    if (fields) {
                      const ok = await form.trigger(fields);
                      if (!ok) {
                        const firstErr = fields
                          .map((f) => form.formState.errors[f]?.message)
                          .find(Boolean);
                        toast.error(firstErr ? String(firstErr) : "Please complete all required fields before proceeding.");
                        return;
                      }
                    }
                    setStep((s) => s + 1);
                  }}
                >
                  Next
                </Button>
              ) : (
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? "Saving..." : editing ? "Update Student" : "Save Student"}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Archive Confirmation */}
      <AlertDialog open={!!archiveTarget} onOpenChange={(o) => !o && setArchiveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive Student?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to archive {archiveTarget?.first_name} {archiveTarget?.last_name}? Their historical fee and attendance records will be preserved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => archiveTarget && archiveMutation.mutate(archiveTarget.id)}>
              Archive Student
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <StudentProfileModal student={viewing} open={!!viewing} onOpenChange={(o) => !o && setViewing(null)} />
    </div>
  );
}
