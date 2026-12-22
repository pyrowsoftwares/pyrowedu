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

  const {
    data: existingAtt,
    isLoading: isLoadingAtt,
    isFetching: isFetchingAtt,
  } = useQuery({
    queryKey: ["student-att-existing", profile?.school_id, date, classId],
    enabled: !!profile?.school_id && !!classId && !!date,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_attendance")
        .select("student_id, status")
        .eq("school_id", profile!.school_id!)
        .eq("attendance_date", date);
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!students || existingAtt === undefined) return;
    const next: Record<string, AttStatus> = {};
    for (const s of students) next[s.id] = "present";
    for (const a of existingAtt) {
      if (a.student_id in next) {
        next[a.student_id] = a.status as AttStatus;
      }
    }
    setMarks(next);
  }, [students, existingAtt, date]);

  const saveOneMutation = useMutation({
    mutationFn: async ({
      student,
      status,
      targetDate,
    }: {
      student: { id: string; class_id: string | null; section_id: string | null };
      status: AttStatus;
      targetDate: string;
    }) => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const { error } = await supabase
        .from("student_attendance")
        .upsert(
          {
            school_id: profile.school_id,
            student_id: student.id,
            class_id: student.class_id,
            section_id: student.section_id,
            attendance_date: targetDate,
            status,
            created_by: user?.id,
            updated_by: user?.id,
          },
          { onConflict: "school_id,student_id,attendance_date" }
        );
      if (error) throw error;
      return { studentId: student.id, status, targetDate };
    },
    onSuccess: ({ studentId, status, targetDate }) => {
      qc.setQueryData(
        ["student-att-existing", profile?.school_id, targetDate, classId],
        (prev: Array<{ student_id: string; status: string }> | undefined) => {
          const map = new Map<string, string>();
          for (const item of prev ?? []) map.set(item.student_id, item.status);
          map.set(studentId, status);
          return Array.from(map.entries()).map(([student_id, s]) => ({ student_id, status: s }));
        }
      );
      toast.success(`Marked ${status} for ${targetDate}`);
    },
    onError: (err, vars) => {
      toast.error(err instanceof Error ? err.message : "Failed to save attendance");
      qc.invalidateQueries({
        queryKey: ["student-att-existing", profile?.school_id, vars.targetDate, classId],
      });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !students || students.length === 0) return null;
      const savedDate = date;
      const rows = students.map((s) => ({
        school_id: profile.school_id!,
        student_id: s.id,
        class_id: s.class_id,
        section_id: s.section_id,
        attendance_date: savedDate,
        status: marks[s.id] || "present",
        created_by: user?.id,
        updated_by: user?.id,
      }));
      const { error } = await supabase
        .from("student_attendance")
        .upsert(rows, { onConflict: "school_id,student_id,attendance_date" });
      if (error) throw error;
      return { savedDate, rows };
    },
    onSuccess: (res) => {
      if (!res) return;
      toast.success(`Student attendance saved for ${res.savedDate}`);
      qc.setQueryData(
        ["student-att-existing", profile?.school_id, res.savedDate, classId],
        (prev: Array<{ student_id: string; status: string }> | undefined) => {
          const map = new Map<string, string>();
          for (const item of prev ?? []) map.set(item.student_id, item.status);
          for (const r of res.rows) map.set(r.student_id, r.status);
          return Array.from(map.entries()).map(([student_id, status]) => ({ student_id, status }));
        }
      );
      qc.invalidateQueries({
        queryKey: ["student-att-existing", profile?.school_id, res.savedDate, classId],
      });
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
      ) : isLoading || isLoadingAtt || isFetchingAtt ? (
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
                            disabled={!canManage || saveOneMutation.isPending}
                            onClick={() => {
                              setMarks((p) => ({ ...p, [s.id]: st }));
                              saveOneMutation.mutate({ student: s, status: st, targetDate: date });
                            }}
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
