import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { todayIST } from "@/lib/utils";
import { PageHeader, LoadingState } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type StaffAttStatus = "present" | "absent" | "late" | "leave" | "half_day";

export function StaffAttendancePage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "principal", "receptionist"]);

  const [date, setDate] = useState(todayIST());
  const [records, setRecords] = useState<Record<string, { status: StaffAttStatus; checkIn: string; checkOut: string }>>({});

  const { data: staffList, isLoading } = useQuery({
    queryKey: ["staff-att-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("staff")
        .select("id, employee_code, full_name, designation")
        .eq("employment_status", "active")
        .order("full_name");
      return data ?? [];
    },
  });

  const {
    data: existing,
    isLoading: isLoadingAtt,
    isFetching: isFetchingAtt,
  } = useQuery({
    queryKey: ["staff-att-existing", profile?.school_id, date],
    enabled: !!profile?.school_id && !!date,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_attendance")
        .select("*")
        .eq("school_id", profile!.school_id!)
        .eq("attendance_date", date);
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!staffList || existing === undefined) return;
    const next: Record<string, { status: StaffAttStatus; checkIn: string; checkOut: string }> = {};
    for (const s of staffList) {
      next[s.id] = { status: "present", checkIn: "08:30", checkOut: "16:00" };
    }
    for (const e of existing) {
      if (e.staff_id in next) {
        next[e.staff_id] = {
          status: e.status as StaffAttStatus,
          checkIn: e.check_in_time?.slice(0, 5) || "08:30",
          checkOut: e.check_out_time?.slice(0, 5) || "16:00",
        };
      }
    }
    setRecords(next);
  }, [staffList, existing, date]);

  const saveOneMutation = useMutation({
    mutationFn: async ({
      staffId,
      status,
      checkIn,
      checkOut,
      targetDate,
    }: {
      staffId: string;
      status: StaffAttStatus;
      checkIn: string;
      checkOut: string;
      targetDate: string;
    }) => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const row = {
        school_id: profile.school_id,
        staff_id: staffId,
        attendance_date: targetDate,
        status,
        check_in_time: checkIn || null,
        check_out_time: checkOut || null,
        created_by: user?.id,
        updated_by: user?.id,
      };
      const { error } = await supabase
        .from("staff_attendance")
        .upsert(row, { onConflict: "school_id,staff_id,attendance_date" });
      if (error) throw error;
      return { row, targetDate };
    },
    onSuccess: ({ row, targetDate }) => {
      qc.setQueryData(
        ["staff-att-existing", profile?.school_id, targetDate],
        (prev: Array<Record<string, unknown>> | undefined) => {
          const list = (prev ?? []).filter((item) => item.staff_id !== row.staff_id);
          return [...list, row];
        }
      );
      toast.success(`Marked ${row.status.replace("_", " ")} for ${targetDate}`);
    },
    onError: (err, vars) => {
      toast.error(err instanceof Error ? err.message : "Failed to save attendance");
      qc.invalidateQueries({ queryKey: ["staff-att-existing", profile?.school_id, vars.targetDate] });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !staffList) return null;
      const savedDate = date;
      const rows = staffList.map((s) => ({
        school_id: profile.school_id!,
        staff_id: s.id,
        attendance_date: savedDate,
        status: records[s.id]?.status || "present",
        check_in_time: records[s.id]?.checkIn || null,
        check_out_time: records[s.id]?.checkOut || null,
        created_by: user?.id,
        updated_by: user?.id,
      }));
      const { error } = await supabase
        .from("staff_attendance")
        .upsert(rows, { onConflict: "school_id,staff_id,attendance_date" });
      if (error) throw error;
      return { savedDate, rows };
    },
    onSuccess: (res) => {
      if (!res) return;
      toast.success(`Staff attendance saved for ${res.savedDate}`);
      qc.setQueryData(
        ["staff-att-existing", profile?.school_id, res.savedDate],
        res.rows
      );
      qc.invalidateQueries({ queryKey: ["staff-att-existing", profile?.school_id, res.savedDate] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  if (isLoading || isLoadingAtt || isFetchingAtt) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Attendance"
        description="Daily staff check-in, check-out, and attendance tracking."
        actions={
          canManage && (
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              <Save className="h-4 w-4" />
              {saveMutation.isPending ? "Saving..." : "Save Staff Attendance"}
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="p-4 max-w-xs space-y-1">
          <Label>Attendance Date</Label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Emp Code</TableHead>
                <TableHead>Staff Name</TableHead>
                <TableHead>Designation</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Check In</TableHead>
                <TableHead>Check Out</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(staffList ?? []).map((s) => {
                const rec = records[s.id] || { status: "present", checkIn: "08:30", checkOut: "16:00" };
                return (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono text-xs">{s.employee_code}</TableCell>
                    <TableCell className="font-medium">{s.full_name}</TableCell>
                    <TableCell>{s.designation}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(["present", "absent", "late", "leave", "half_day"] as StaffAttStatus[]).map((st) => (
                          <Button
                            key={st}
                            type="button"
                            size="sm"
                            variant={rec.status === st ? "default" : "outline"}
                            className="capitalize h-7 text-xs"
                            disabled={!canManage || saveOneMutation.isPending}
                            onClick={() => {
                              setRecords((p) => ({ ...p, [s.id]: { ...rec, status: st } }));
                              saveOneMutation.mutate({
                                staffId: s.id,
                                status: st,
                                checkIn: rec.checkIn,
                                checkOut: rec.checkOut,
                                targetDate: date,
                              });
                            }}
                          >
                            {st.replace("_", " ")}
                          </Button>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="time"
                        className="w-28 h-8"
                        value={rec.checkIn}
                        onChange={(e) =>
                          setRecords((p) => ({ ...p, [s.id]: { ...rec, checkIn: e.target.value } }))
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="time"
                        className="w-28 h-8"
                        value={rec.checkOut}
                        onChange={(e) =>
                          setRecords((p) => ({ ...p, [s.id]: { ...rec, checkOut: e.target.value } }))
                        }
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
