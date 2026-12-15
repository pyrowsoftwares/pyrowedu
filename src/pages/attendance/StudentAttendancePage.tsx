import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { todayIST } from "@/lib/utils";
import { PageHeader, LoadingState, EmptyState } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type AttStatus = "present" | "absent" | "late" | "leave";

export function StudentAttendancePage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "principal", "teacher", "receptionist"]);

  const [date, setDate] = useState(todayIST());
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("all");
  const [marks, setMarks] = useState<Record<string, AttStatus>>({});

  const { data: classes } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data } = await supabase.from("classes").select("*").order("display_order");
      return data ?? [];
    },
  });

  const { data: sections } = useQuery({
    queryKey: ["sections", classId],
    enabled: !!classId,
    queryFn: async () => {
      const { data } = await supabase.from("sections").select("*").eq("class_id", classId).order("name");
      return data ?? [];
    },
  });

  const { data: students, isLoading } = useQuery({
    queryKey: ["att-students", classId, sectionId],
    enabled: !!classId,
    queryFn: async () => {
      let q = supabase
        .from("students")
        .select("id, admission_number, first_name, last_name, roll_number, class_id, section_id")
        .eq("class_id", classId)
        .eq("status", "active")
        .order("roll_number");
      if (sectionId !== "all") q = q.eq("section_id", sectionId);
      const { data } = await q;
      return data ?? [];
    },
  });

  const { data: existingAtt } = useQuery({
    queryKey: ["student-att-existing", date, classId],
    enabled: !!classId && !!date,
    queryFn: async () => {
      const { data } = await supabase
        .from("student_attendance")
        .select("student_id, status")
        .eq("attendance_date", date)
        .eq("class_id", classId);
      return data ?? [];
    },
  });

  useEffect(() => {
    const next: Record<string, AttStatus> = {};
    for (const s of students ?? []) next[s.id] = "present";
    for (const a of existingAtt ?? []) next[a.student_id] = a.status as AttStatus;
    setMarks(next);
  }, [students, existingAtt]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !students || students.length === 0) return;
      const rows = students.map((s) => ({
        school_id: profile.school_id!,
        student_id: s.id,
        class_id: s.class_id,
        section_id: s.section_id,
        attendance_date: date,
        status: marks[s.id] || "present",
        created_by: user?.id,
        updated_by: user?.id,
      }));
      const { error } = await supabase
        .from("student_attendance")
        .upsert(rows, { onConflict: "school_id,student_id,attendance_date" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Student attendance saved");
      qc.invalidateQueries({ queryKey: ["student-att-existing"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save attendance"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Attendance"
        description="Daily class-wise attendance tracking with duplicate prevention per student and date."
        actions={
          canManage && classId && (students ?? []).length > 0 && (
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              <Save className="h-4 w-4" />
              {saveMutation.isPending ? "Saving..." : "Save Attendance"}
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <Label>Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Class</Label>
            <Select value={classId} onValueChange={(v) => { setClassId(v); setSectionId("all"); }}>
              <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
              <SelectContent>{(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Section</Label>
            <Select value={sectionId} onValueChange={setSectionId}>
              <SelectTrigger><SelectValue placeholder="All Sections" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sections</SelectItem>
                {(sections ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {!classId ? (
        <EmptyState title="Select a class" description="Choose a class and date to mark or review student attendance." />
      ) : isLoading ? (
        <LoadingState />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Adm No</TableHead>
                  <TableHead>Roll No</TableHead>
                  <TableHead>Student Name</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(students ?? []).map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono text-xs">{s.admission_number}</TableCell>
                    <TableCell>{s.roll_number || "-"}</TableCell>
                    <TableCell className="font-medium">{s.first_name} {s.last_name}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {(["present", "absent", "late", "leave"] as AttStatus[]).map((st) => (
                          <Button
                            key={st}
                            type="button"
                            size="sm"
                            variant={marks[s.id] === st ? "default" : "outline"}
                            className="capitalize h-7 text-xs"
                            disabled={!canManage}
                            onClick={() => setMarks((p) => ({ ...p, [s.id]: st }))}
                          >
                            {st}
                          </Button>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
