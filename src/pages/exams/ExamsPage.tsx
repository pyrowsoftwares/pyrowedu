import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Save, Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { parseNonNegativeNumber, validateRequiredText } from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader, LoadingState } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function computeGrade(obtained: number, max: number): string {
  const pct = max > 0 ? (obtained / max) * 100 : 0;
  if (pct >= 90) return "A+";
  if (pct >= 80) return "A";
  if (pct >= 70) return "B+";
  if (pct >= 60) return "B";
  if (pct >= 50) return "C";
  if (pct >= 35) return "D";
  return "F";
}

export function ExamsPage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "principal", "teacher"]);

  const [examOpen, setExamOpen] = useState(false);
  const [examName, setExamName] = useState("");
  const [examType, setExamType] = useState("term");
  const [yearId, setYearId] = useState("");

  const [selectedExamId, setSelectedExamId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [marksMap, setMarksMap] = useState<Record<string, string>>({});

  const { data: years } = useQuery({
    queryKey: ["academic-years"],
    queryFn: async () => {
      const { data } = await supabase.from("academic_years").select("*").order("start_date", { ascending: false });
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

  const { data: subjects } = useQuery({
    queryKey: ["subjects"],
    queryFn: async () => {
      const { data } = await supabase.from("subjects").select("*").order("name");
      return data ?? [];
    },
  });

  const { data: exams, isLoading } = useQuery({
    queryKey: ["exams"],
    queryFn: async () => {
      const { data } = await supabase
        .from("exams")
        .select("*, academic_years(name)")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: classStudents } = useQuery({
    queryKey: ["exam-class-students", selectedClassId],
    enabled: !!selectedClassId,
    queryFn: async () => {
      const { data } = await supabase
        .from("students")
        .select("id, admission_number, first_name, last_name")
        .eq("class_id", selectedClassId)
        .eq("status", "active")
        .order("first_name");
      return data ?? [];
    },
  });

  const { data: marksReport } = useQuery({
    queryKey: ["student-marks", selectedExamId, selectedClassId],
    enabled: !!selectedExamId,
    queryFn: async () => {
      const { data } = await supabase
        .from("student_marks")
        .select("*, students(admission_number, first_name, last_name, class_id), subjects(name)")
        .eq("exam_id", selectedExamId);
      return data ?? [];
    },
  });

  const createExam = useMutation({
    mutationFn: async () => {
      const targetYear = yearId || years?.[0]?.id;
      const nameErr = validateRequiredText(examName, "Exam Name", 2, 120);
      if (nameErr) throw new Error(nameErr);
      if (!profile?.school_id || !targetYear) throw new Error("Select an academic year.");
      const { error } = await supabase.from("exams").insert({
        school_id: profile.school_id,
        academic_year_id: targetYear,
        name: examName.trim(),
        exam_type: examType,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Exam created");
      setExamOpen(false);
      setExamName("");
      qc.invalidateQueries({ queryKey: ["exams"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const saveMarks = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !selectedExamId || !selectedSubjectId || !classStudents) {
        throw new Error("Select exam, class, and subject");
      }
      const subj = subjects?.find((s) => s.id === selectedSubjectId);
      const maxM = subj?.max_marks ?? 100;
      const entries = classStudents.filter((s) => marksMap[s.id] !== undefined && String(marksMap[s.id]).trim() !== "");
      if (entries.length === 0) throw new Error("Enter marks for at least one student");
      const rows = entries.map((s) => {
        const obt = parseNonNegativeNumber(marksMap[s.id]);
        if (obt === null) {
          throw new Error(`Invalid marks for ${s.first_name} ${s.last_name}. Enter a number between 0 and ${maxM}.`);
        }
        if (obt > maxM) {
          throw new Error(`Marks for ${s.first_name} ${s.last_name} (${obt}) cannot exceed maximum marks (${maxM}).`);
        }
        return {
          school_id: profile.school_id!,
          exam_id: selectedExamId,
          student_id: s.id,
          subject_id: selectedSubjectId,
          marks_obtained: obt,
          max_marks: maxM,
          grade: computeGrade(obt, maxM),
          created_by: user?.id,
          updated_by: user?.id,
        };
      });
      const { error } = await supabase
        .from("student_marks")
        .upsert(rows, { onConflict: "exam_id,student_id,subject_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Marks and grades saved");
      qc.invalidateQueries({ queryKey: ["student-marks"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save marks"),
  });

  if (isLoading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Examination Management"
        description="Create exams, enter subject marks, auto-calculate grades, and print report cards."
        actions={
          canManage && (
            <Button onClick={() => setExamOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Exam
            </Button>
          )
        }
      />

      <Tabs defaultValue="marks">
        <TabsList>
          <TabsTrigger value="marks">Enter Marks</TabsTrigger>
          <TabsTrigger value="reports">Report Cards & Results</TabsTrigger>
          <TabsTrigger value="exams">Exams List</TabsTrigger>
        </TabsList>

        <TabsContent value="marks" className="space-y-4">
          <Card>
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>Exam</Label>
                <Select value={selectedExamId} onValueChange={setSelectedExamId}>
                  <SelectTrigger><SelectValue placeholder="Select exam" /></SelectTrigger>
                  <SelectContent>{(exams ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Class</Label>
                <Select value={selectedClassId} onValueChange={setSelectedClassId}>
                  <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                  <SelectContent>{(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Subject</Label>
                <Select value={selectedSubjectId} onValueChange={setSelectedSubjectId}>
                  <SelectTrigger><SelectValue placeholder="Select subject" /></SelectTrigger>
                  <SelectContent>{(subjects ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {selectedExamId && selectedClassId && selectedSubjectId && (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Adm No</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Marks Obtained</TableHead>
                      <TableHead>Grade</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(classStudents ?? []).map((s) => {
                      const val = marksMap[s.id] ?? "";
                      const grade = val !== "" ? computeGrade(parseFloat(val) || 0, 100) : "-";
                      return (
                        <TableRow key={s.id}>
                          <TableCell className="font-mono text-xs">{s.admission_number}</TableCell>
                          <TableCell className="font-medium">{s.first_name} {s.last_name}</TableCell>
                          <TableCell className="w-40">
                            <Input
                              type="number"
                              min="0"
                              max="100"
                              value={val}
                              onChange={(e) => setMarksMap((p) => ({ ...p, [s.id]: e.target.value }))}
                            />
                          </TableCell>
                          <TableCell><Badge>{grade}</Badge></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                {canManage && (
                  <div className="p-4 flex justify-end border-t">
                    <Button onClick={() => saveMarks.mutate()} disabled={saveMarks.isPending}>
                      <Save className="h-4 w-4" />
                      Save Marks
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="reports" className="space-y-4">
          <div className="flex justify-between items-center">
            <Select value={selectedExamId} onValueChange={setSelectedExamId}>
              <SelectTrigger className="w-64"><SelectValue placeholder="Select exam" /></SelectTrigger>
              <SelectContent>{(exams ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
            </Select>
            <Button variant="outline" onClick={() => window.print()} className="no-print">
              <Printer className="h-4 w-4" />
              Print Report Cards
            </Button>
          </div>
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Marks</TableHead>
                    <TableHead>Grade</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(marksReport ?? []).map((m) => {
                    const st = m.students as { first_name?: string; last_name?: string; admission_number?: string } | null;
                    return (
                      <TableRow key={m.id}>
                        <TableCell className="font-medium">{st?.first_name} {st?.last_name} ({st?.admission_number})</TableCell>
                        <TableCell>{(m.subjects as { name?: string } | null)?.name}</TableCell>
                        <TableCell>{m.marks_obtained} / {m.max_marks}</TableCell>
                        <TableCell><Badge variant={m.grade === "F" ? "destructive" : "success"}>{m.grade}</Badge></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="exams">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Exam Name</TableHead><TableHead>Type</TableHead><TableHead>Academic Year</TableHead></TableRow></TableHeader>
              <TableBody>
                {(exams ?? []).map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="font-medium">{e.name}</TableCell>
                    <TableCell className="capitalize">{e.exam_type.replace("_", " ")}</TableCell>
                    <TableCell>{(e.academic_years as { name?: string } | null)?.name}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
      </Tabs>

      <Dialog open={examOpen} onOpenChange={setExamOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create Examination</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Exam Name</Label><Input value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="Term 1 Examination" /></div>
            <div className="space-y-1">
              <Label>Type</Label>
              <Select value={examType} onValueChange={setExamType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unit_test">Unit Test</SelectItem>
                  <SelectItem value="mid_term">Mid Term</SelectItem>
                  <SelectItem value="term">Term</SelectItem>
                  <SelectItem value="final">Final</SelectItem>
                  <SelectItem value="annual">Annual</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Academic Year</Label>
              <Select value={yearId || years?.[0]?.id || ""} onValueChange={setYearId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{(years ?? []).map((y) => <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setExamOpen(false)}>Cancel</Button><Button onClick={() => createExam.mutate()}>Create</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
