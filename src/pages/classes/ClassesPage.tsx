import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, ArrowUpRight, BookOpen, Layers, Users, Calendar, Edit, Trash2, CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { CODE_REGEX, isValidIsoDate, parsePositiveInteger, validateRequiredText } from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import type { Section } from "@/types/database";
import { formatDateIST } from "@/lib/utils";
import { invalidateAllStudentData } from "@/lib/queryInvalidation";
import { PageHeader, LoadingSkeleton, StatCard, StatusBadge, EmptyState } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

export function ClassesPage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "principal"]);

  const [classDialog, setClassDialog] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newClassCode, setNewClassCode] = useState("");
  const [newClassOrder, setNewClassOrder] = useState("15");
  const [deleteClassTarget, setDeleteClassTarget] = useState<{ id: string; name: string; studentCount: number } | null>(null);
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<{ id: string; name: string; className: string; studentCount: number } | null>(null);

  const [secDialog, setSecDialog] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [secClassId, setSecClassId] = useState("");
  const [secName, setSecName] = useState("");
  const [secCapacity, setSecCapacity] = useState(40);
  const [secTeacherId, setSecTeacherId] = useState("");

  const [subjDialog, setSubjDialog] = useState(false);
  const [subjClassId, setSubjClassId] = useState("");
  const [subjName, setSubjName] = useState("");
  const [subjCode, setSubjCode] = useState("");

  const [yearDialog, setYearDialog] = useState(false);
  const [yearName, setYearName] = useState("");
  const [yearStart, setYearStart] = useState("2027-06-01");
  const [yearEnd, setYearEnd] = useState("2028-04-30");

  // Promotion state
  const [fromClassId, setFromClassId] = useState("");
  const [toYearId, setToYearId] = useState("");
  const [toClassId, setToClassId] = useState("");
  const [toSectionId, setToSectionId] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  const { data: years } = useQuery({
    queryKey: ["academic-years"],
    queryFn: async () => {
      const { data } = await supabase.from("academic_years").select("*").order("start_date", { ascending: false });
      return data ?? [];
    },
  });

  const { data: classes, isLoading } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data } = await supabase
        .from("classes")
        .select("*")
        .eq("is_active", true)
        .order("display_order");
      return data ?? [];
    },
  });

  const { data: sections } = useQuery({
    queryKey: ["sections"],
    queryFn: async () => {
      const { data } = await supabase
        .from("sections")
        .select("*, classes!inner(id, name, is_active), staff(id, full_name)")
        .eq("classes.is_active", true)
        .order("name");
      return (data ?? []) as Section[];
    },
  });

  const { data: activeStudents } = useQuery({
    queryKey: ["students-class-counts"],
    queryFn: async () => {
      const { data } = await supabase
        .from("students")
        .select("id, class_id, section_id")
        .eq("status", "active");
      return data ?? [];
    },
  });

  const { data: subjects } = useQuery({
    queryKey: ["subjects"],
    queryFn: async () => {
      const { data } = await supabase.from("subjects").select("*, classes(name)").order("name");
      return data ?? [];
    },
  });

  const { data: teachers } = useQuery({
    queryKey: ["teachers-list"],
    queryFn: async () => {
      const { data } = await supabase.from("staff").select("id, full_name").eq("is_teacher", true).eq("employment_status", "active");
      return data ?? [];
    },
  });

  const { data: classStudents } = useQuery({
    queryKey: ["students-for-promotion", fromClassId],
    enabled: !!fromClassId,
    queryFn: async () => {
      const { data } = await supabase
        .from("students")
        .select("id, admission_number, first_name, last_name, sections(name)")
        .eq("class_id", fromClassId)
        .eq("status", "active");
      return data ?? [];
    },
  });

  const addClassMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const nameErr = validateRequiredText(newClassName, "Class Name", 1, 60);
      if (nameErr) throw new Error(nameErr);
      const code = newClassCode.trim().toUpperCase();
      if (!code || !CODE_REGEX.test(code)) throw new Error("Class Code must contain only letters, numbers, hyphens, or underscores.");
      const order = parsePositiveInteger(newClassOrder);
      if (order === null || order > 500) throw new Error("Display order must be a whole number between 1 and 500.");
      const { error } = await supabase.from("classes").insert({
        school_id: profile.school_id,
        name: newClassName.trim(),
        code,
        display_order: order,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Class created successfully.");
      setClassDialog(false);
      setNewClassName("");
      setNewClassCode("");
      qc.invalidateQueries({ queryKey: ["classes"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create class"),
  });

  const saveSectionMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !secClassId) throw new Error("Select a class.");
      const secErr = validateRequiredText(secName, "Section Name", 1, 20);
      if (secErr) throw new Error(secErr);
      const cap = parsePositiveInteger(secCapacity);
      if (cap === null || cap > 200) throw new Error("Section capacity must be a whole number between 1 and 200.");
      if (editingSection) {
        const { error } = await supabase
          .from("sections")
          .update({
            name: secName.trim().toUpperCase(),
            capacity: cap,
            class_teacher_id: secTeacherId || null,
            updated_by: user?.id,
          })
          .eq("id", editingSection.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("sections").insert({
          school_id: profile.school_id,
          class_id: secClassId,
          name: secName.trim().toUpperCase(),
          capacity: cap,
          class_teacher_id: secTeacherId || null,
          created_by: user?.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editingSection ? "Section updated successfully." : "Section created successfully.");
      setSecDialog(false);
      setEditingSection(null);
      setSecName("");
      setSecTeacherId("");
      qc.invalidateQueries({ queryKey: ["sections"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const addSubjectMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const nameErr = validateRequiredText(subjName, "Subject Name", 1, 80);
      if (nameErr) throw new Error(nameErr);
      const code = subjCode.trim().toUpperCase();
      if (!code || !CODE_REGEX.test(code)) throw new Error("Subject Code must contain only letters, numbers, hyphens, or underscores.");
      const { error } = await supabase.from("subjects").insert({
        school_id: profile.school_id,
        class_id: subjClassId || null,
        name: subjName.trim(),
        code,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Subject created successfully.");
      setSubjDialog(false);
      setSubjName("");
      setSubjCode("");
      qc.invalidateQueries({ queryKey: ["subjects"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const addYearMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const nameErr = validateRequiredText(yearName, "Academic Year Name", 4, 30);
      if (nameErr) throw new Error(nameErr);
      if (!isValidIsoDate(yearStart) || !isValidIsoDate(yearEnd)) throw new Error("Select valid start and end dates.");
      if (yearEnd <= yearStart) throw new Error("End date must be after start date.");
      const { error } = await supabase.from("academic_years").insert({
        school_id: profile.school_id,
        name: yearName.trim(),
        start_date: yearStart,
        end_date: yearEnd,
        is_current: false,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Academic year added.");
      setYearDialog(false);
      setYearName("");
      qc.invalidateQueries({ queryKey: ["academic-years"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const setCurrentYearMutation = useMutation({
    mutationFn: async (yearId: string) => {
      if (!profile?.school_id) return;
      await supabase
        .from("academic_years")
        .update({ is_current: false })
        .eq("school_id", profile.school_id);
      const { error } = await supabase
        .from("academic_years")
        .update({ is_current: true, updated_by: user?.id })
        .eq("id", yearId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Current academic year updated.");
      qc.invalidateQueries({ queryKey: ["academic-years"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });

  const promoteMutation = useMutation({
    mutationFn: async () => {
      if (selectedStudentIds.length === 0 || !toYearId || !toClassId) {
        throw new Error("Select students, target academic year, and target class");
      }
      const { data, error } = await supabase.rpc("rpc_promote_students", {
        p_student_ids: selectedStudentIds,
        p_target_academic_year_id: toYearId,
        p_target_class_id: toClassId,
        p_target_section_id: toSectionId || null,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (count) => {
      toast.success(`Promoted ${count} student(s) while preserving historical enrollment records.`);
      setSelectedStudentIds([]);
      invalidateAllStudentData(qc);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Promotion failed"),
  });

  const deleteClassMutation = useMutation({
    mutationFn: async (target: { id: string; name: string; studentCount: number }) => {
      if (target.studentCount > 0) {
        throw new Error(`Cannot delete ${target.name} while ${target.studentCount} active student(s) are enrolled. Move or archive them first.`);
      }
      const { error } = await supabase.from("classes").delete().eq("id", target.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`Class "${deleteClassTarget?.name}" deleted.`);
      setDeleteClassTarget(null);
      qc.invalidateQueries({ queryKey: ["classes"] });
      qc.invalidateQueries({ queryKey: ["sections"] });
      qc.invalidateQueries({ queryKey: ["subjects"] });
      qc.invalidateQueries({ queryKey: ["fee-structures"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to delete class."),
  });

  const deleteSectionMutation = useMutation({
    mutationFn: async (target: { id: string; name: string; className: string; studentCount: number }) => {
      if (target.studentCount > 0) {
        throw new Error(`Cannot delete Section ${target.name} while ${target.studentCount} active student(s) are enrolled. Move or archive them first.`);
      }
      const { error } = await supabase.from("sections").delete().eq("id", target.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`Section "${deleteSectionTarget?.name}" deleted from ${deleteSectionTarget?.className}.`);
      setDeleteSectionTarget(null);
      qc.invalidateQueries({ queryKey: ["sections"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to delete section."),
  });

  const openAddSection = (presetClassId?: string) => {
    setEditingSection(null);
    setSecClassId(presetClassId || "");
    setSecName("");
    setSecCapacity(40);
    setSecTeacherId("");
    setSecDialog(true);
  };

  const openEditSection = (sec: Section) => {
    setEditingSection(sec);
    setSecClassId(sec.class_id);
    setSecName(sec.name);
    setSecCapacity(sec.capacity);
    setSecTeacherId(sec.class_teacher_id || "");
    setSecDialog(true);
  };

  const currentYear = (years ?? []).find((y) => y.is_current);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Classes, Sections & Academic Years"
        description="Manage LKG to Class 12, section capacities, class teachers, subjects, and student promotions."
        actions={
          canManage && (
            <>
              <Button variant="outline" onClick={() => setClassDialog(true)}>
                <Plus className="h-4 w-4" />
                Add Class
              </Button>
              <Button onClick={() => openAddSection()}>
                <Plus className="h-4 w-4" />
                Add Section
              </Button>
            </>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Classes" value={(classes ?? []).length} icon={<BookOpen className="h-5 w-5" />} />
        <StatCard title="Total Sections" value={(sections ?? []).length} icon={<Layers className="h-5 w-5" />} />
        <StatCard title="Enrolled Students" value={(activeStudents ?? []).length} icon={<Users className="h-5 w-5" />} />
        <StatCard
          title="Current Academic Year"
          value={currentYear?.name || "2026-2027"}
          icon={<Calendar className="h-5 w-5" />}
        />
      </div>

      <Tabs defaultValue="classes">
        <TabsList>
          <TabsTrigger value="classes">Classes & Sections</TabsTrigger>
          <TabsTrigger value="subjects">Subjects ({(subjects ?? []).length})</TabsTrigger>
          <TabsTrigger value="years">Academic Years ({(years ?? []).length})</TabsTrigger>
          <TabsTrigger value="promotion">Student Promotion</TabsTrigger>
        </TabsList>

        <TabsContent value="classes" className="space-y-4">
          {isLoading ? (
            <LoadingSkeleton rows={6} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(classes ?? []).map((c) => {
                const clsSections = (sections ?? []).filter((s) => s.class_id === c.id);
                const classStudentCount = (activeStudents ?? []).filter((st) => st.class_id === c.id).length;

                return (
                  <Card key={c.id} className="flex flex-col">
                    <CardHeader className="pb-3 flex flex-row items-center justify-between border-b border-border">
                      <div>
                        <CardTitle className="text-base">{c.name}</CardTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {classStudentCount} student{classStudentCount === 1 ? "" : "s"} • {clsSections.length} section{clsSections.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant="outline" className="font-mono">{c.code}</Badge>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            onClick={() =>
                              setDeleteClassTarget({
                                id: c.id,
                                name: c.name,
                                studentCount: classStudentCount,
                              })
                            }
                            title={`Delete ${c.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="p-4 space-y-2.5 flex-1">
                      {clsSections.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-2">No sections configured</p>
                      ) : (
                        clsSections.map((sec) => {
                          const secCount = (activeStudents ?? []).filter((st) => st.section_id === sec.id).length;
                          const pct = Math.min(100, Math.round((secCount / Math.max(1, sec.capacity)) * 100));
                          return (
                            <div key={sec.id} className="p-2.5 rounded-xl bg-muted/40 border border-border space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="text-xs font-semibold text-foreground">Section {sec.name}</span>
                                  <p className="text-[11px] text-muted-foreground truncate">
                                    Teacher: {sec.staff?.full_name || "Unassigned"}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Badge variant="secondary" className="text-[11px]">
                                    {secCount}/{sec.capacity}
                                  </Badge>
                                  {canManage && (
                                    <>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        onClick={() => openEditSection(sec)}
                                        title="Edit Section"
                                      >
                                        <Edit className="h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                        onClick={() =>
                                          setDeleteSectionTarget({
                                            id: sec.id,
                                            name: sec.name,
                                            className: c.name,
                                            studentCount: secCount,
                                          })
                                        }
                                        title={`Delete Section ${sec.name}`}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                  className="h-full bg-primary rounded-full transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                      {canManage && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-full text-xs text-primary hover:text-primary mt-1"
                          onClick={() => openAddSection(c.id)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Section to {c.name}
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="subjects" className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <Button onClick={() => setSubjDialog(true)}>
                <Plus className="h-4 w-4" />
                Add Subject
              </Button>
            </div>
          )}
          <Card>
            <CardContent className="p-0">
              {(subjects ?? []).length === 0 ? (
                <EmptyState title="No subjects added" description="Add subjects for each class to enable exams and marks entry." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Subject Name</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead className="text-right">Max / Pass Marks</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(subjects ?? []).map((sub) => (
                      <TableRow key={sub.id}>
                        <TableCell className="font-mono text-xs">{sub.code}</TableCell>
                        <TableCell className="font-medium">{sub.name}</TableCell>
                        <TableCell>{(sub.classes as { name?: string } | null)?.name || "All Classes"}</TableCell>
                        <TableCell className="text-right">{sub.max_marks} / {sub.pass_marks}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="years" className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <Button onClick={() => setYearDialog(true)}>
                <Plus className="h-4 w-4" />
                Add Academic Year
              </Button>
            </div>
          )}
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Academic Year</TableHead>
                    <TableHead>Start Date</TableHead>
                    <TableHead>End Date</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(years ?? []).map((y) => (
                    <TableRow key={y.id}>
                      <TableCell className="font-semibold">{y.name}</TableCell>
                      <TableCell>{formatDateIST(y.start_date)}</TableCell>
                      <TableCell>{formatDateIST(y.end_date)}</TableCell>
                      <TableCell>
                        <StatusBadge status={y.is_current ? "active" : "inactive"} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          {!y.is_current && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setCurrentYearMutation.mutate(y.id)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                              Set as Current
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="promotion" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Promote Students to Next Academic Year</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label>From Class</Label>
                  <Select value={fromClassId} onValueChange={(v) => { setFromClassId(v); setSelectedStudentIds([]); }}>
                    <SelectTrigger><SelectValue placeholder="Select source class" /></SelectTrigger>
                    <SelectContent>
                      {(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Target Academic Year</Label>
                  <Select value={toYearId} onValueChange={setToYearId}>
                    <SelectTrigger><SelectValue placeholder="Select year" /></SelectTrigger>
                    <SelectContent>
                      {(years ?? []).map((y) => <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Target Class</Label>
                  <Select value={toClassId} onValueChange={(v) => { setToClassId(v); setToSectionId(""); }}>
                    <SelectTrigger><SelectValue placeholder="Select target class" /></SelectTrigger>
                    <SelectContent>
                      {(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Target Section</Label>
                  <Select value={toSectionId} onValueChange={setToSectionId}>
                    <SelectTrigger><SelectValue placeholder="Select section" /></SelectTrigger>
                    <SelectContent>
                      {(sections ?? []).filter((s) => s.class_id === toClassId).map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {fromClassId && (
                <div className="border border-border rounded-xl overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">
                          <Checkbox
                            checked={
                              (classStudents ?? []).length > 0 &&
                              selectedStudentIds.length === (classStudents ?? []).length
                            }
                            onCheckedChange={(checked) =>
                              setSelectedStudentIds(checked ? (classStudents ?? []).map((s) => s.id) : [])
                            }
                          />
                        </TableHead>
                        <TableHead>Adm No</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Current Section</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(classStudents ?? []).length === 0 ? (
                        <TableRow><TableCell colSpan={4} className="text-center py-6 text-muted-foreground">No active students in this class</TableCell></TableRow>
                      ) : (
                        (classStudents ?? []).map((st) => (
                          <TableRow key={st.id}>
                            <TableCell>
                              <Checkbox
                                checked={selectedStudentIds.includes(st.id)}
                                onCheckedChange={(checked) => {
                                  setSelectedStudentIds((prev) =>
                                    checked ? [...prev, st.id] : prev.filter((id) => id !== st.id)
                                  );
                                }}
                              />
                            </TableCell>
                            <TableCell className="font-mono text-xs">{st.admission_number}</TableCell>
                            <TableCell className="font-medium">{st.first_name} {st.last_name}</TableCell>
                            <TableCell>{(st.sections as { name?: string } | null)?.name || "-"}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}

              {canManage && (
                <Button onClick={() => promoteMutation.mutate()} disabled={promoteMutation.isPending}>
                  <ArrowUpRight className="h-4 w-4" />
                  Promote {selectedStudentIds.length} Selected Student(s)
                </Button>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add Class Dialog */}
      <Dialog open={classDialog} onOpenChange={setClassDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Class</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Class Name *</Label><Input value={newClassName} onChange={(e) => setNewClassName(e.target.value)} placeholder="Pre-KG" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Class Code *</Label><Input value={newClassCode} onChange={(e) => setNewClassCode(e.target.value)} placeholder="PKG" /></div>
              <div className="space-y-1"><Label>Display Order</Label><Input type="number" value={newClassOrder} onChange={(e) => setNewClassOrder(e.target.value)} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClassDialog(false)}>Cancel</Button>
            <Button onClick={() => addClassMutation.mutate()} disabled={addClassMutation.isPending}>Save Class</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Section Dialog */}
      <Dialog open={secDialog} onOpenChange={setSecDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingSection ? "Edit Section" : "Add Section"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {!editingSection && (
              <div className="space-y-1">
                <Label>Class</Label>
                <Select value={secClassId} onValueChange={setSecClassId}>
                  <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                  <SelectContent>{(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Section Name</Label><Input value={secName} onChange={(e) => setSecName(e.target.value)} placeholder="C" /></div>
              <div className="space-y-1"><Label>Capacity</Label><Input type="number" value={secCapacity} onChange={(e) => setSecCapacity(Number(e.target.value))} /></div>
            </div>
            <div className="space-y-1">
              <Label>Class Teacher</Label>
              <Select value={secTeacherId} onValueChange={setSecTeacherId}>
                <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>{(teachers ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.full_name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSecDialog(false)}>Cancel</Button>
            <Button onClick={() => saveSectionMutation.mutate()} disabled={saveSectionMutation.isPending}>
              {editingSection ? "Update Section" : "Save Section"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Subject Dialog */}
      <Dialog open={subjDialog} onOpenChange={setSubjDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Subject</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Class (Optional)</Label>
              <Select value={subjClassId} onValueChange={setSubjClassId}>
                <SelectTrigger><SelectValue placeholder="All classes" /></SelectTrigger>
                <SelectContent>{(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Subject Name</Label><Input value={subjName} onChange={(e) => setSubjName(e.target.value)} placeholder="Computer Science" /></div>
            <div className="space-y-1"><Label>Subject Code</Label><Input value={subjCode} onChange={(e) => setSubjCode(e.target.value)} placeholder="CS101" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSubjDialog(false)}>Cancel</Button>
            <Button onClick={() => addSubjectMutation.mutate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Year Dialog */}
      <Dialog open={yearDialog} onOpenChange={setYearDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Academic Year</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Name</Label><Input value={yearName} onChange={(e) => setYearName(e.target.value)} placeholder="2027-2028" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Start Date</Label><Input type="date" value={yearStart} onChange={(e) => setYearStart(e.target.value)} /></div>
              <div className="space-y-1"><Label>End Date</Label><Input type="date" value={yearEnd} onChange={(e) => setYearEnd(e.target.value)} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setYearDialog(false)}>Cancel</Button>
            <Button onClick={() => addYearMutation.mutate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Class Confirmation */}
      <AlertDialog open={!!deleteClassTarget} onOpenChange={(o) => !o && setDeleteClassTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteClassTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteClassTarget && deleteClassTarget.studentCount > 0
                ? `${deleteClassTarget.studentCount} active student(s) are currently enrolled in ${deleteClassTarget.name}. Move or archive them before deleting this class.`
                : `This will permanently delete ${deleteClassTarget?.name} and all of its sections. You can re-add it later if needed.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteClassMutation.isPending || (deleteClassTarget?.studentCount ?? 0) > 0}
              onClick={() => deleteClassTarget && deleteClassMutation.mutate(deleteClassTarget)}
            >
              {deleteClassMutation.isPending ? "Deleting..." : "Delete Class"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Section Confirmation */}
      <AlertDialog open={!!deleteSectionTarget} onOpenChange={(o) => !o && setDeleteSectionTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete Section {deleteSectionTarget?.name} ({deleteSectionTarget?.className})?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteSectionTarget && deleteSectionTarget.studentCount > 0
                ? `${deleteSectionTarget.studentCount} active student(s) are currently assigned to Section ${deleteSectionTarget.name}. Move or archive them before deleting this section.`
                : `This will permanently remove Section ${deleteSectionTarget?.name} from ${deleteSectionTarget?.className}. You can re-add it anytime.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteSectionMutation.isPending || (deleteSectionTarget?.studentCount ?? 0) > 0}
              onClick={() => deleteSectionTarget && deleteSectionMutation.mutate(deleteSectionTarget)}
            >
              {deleteSectionMutation.isPending ? "Deleting..." : "Delete Section"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
