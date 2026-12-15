import React from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { formatDateIST, formatINR } from "@/lib/utils";
import { PageHeader, LoadingState, EmptyState } from "@/components/common/PagePrimitives";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function ParentPortalPage() {
  // RLS automatically scopes students, attendance, fees, van_fees, receipts, and marks to the parent's linked children
  const { data: children, isLoading } = useQuery({
    queryKey: ["portal-children"],
    queryFn: async () => {
      const { data } = await supabase
        .from("students")
        .select("*, classes(name), sections(name)")
        .eq("status", "active");
      return data ?? [];
    },
  });

  const { data: attendance } = useQuery({
    queryKey: ["portal-attendance"],
    queryFn: async () => {
      const { data } = await supabase
        .from("student_attendance")
        .select("*, students(first_name, last_name)")
        .order("attendance_date", { ascending: false })
        .limit(30);
      return data ?? [];
    },
  });

  const { data: schoolFees } = useQuery({
    queryKey: ["portal-school-fees"],
    queryFn: async () => {
      const { data } = await supabase
        .from("student_fee_assignments")
        .select("*, students(first_name, last_name)")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: vanFees } = useQuery({
    queryKey: ["portal-van-fees"],
    queryFn: async () => {
      const { data } = await supabase
        .from("van_fee_records")
        .select("*, students(first_name, last_name), transport_routes(route_name)")
        .order("billing_year", { ascending: false });
      return data ?? [];
    },
  });

  const { data: receipts } = useQuery({
    queryKey: ["portal-receipts"],
    queryFn: async () => {
      const { data } = await supabase
        .from("receipts")
        .select("*, students(first_name, last_name)")
        .order("receipt_date", { ascending: false });
      return data ?? [];
    },
  });

  const { data: marks } = useQuery({
    queryKey: ["portal-marks"],
    queryFn: async () => {
      const { data } = await supabase
        .from("student_marks")
        .select("*, students(first_name, last_name), exams(name), subjects(name)")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  if (isLoading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parent & Student Portal"
        description="View linked children, attendance, school fees, van fees, receipts, and exam results."
      />

      {(children ?? []).length === 0 ? (
        <EmptyState
          title="No linked children found"
          description="Ask the school administrator to link your guardian account to your children."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(children ?? []).map((c) => (
            <Card key={c.id}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{c.first_name} {c.last_name}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-600 space-y-1">
                <p>Admission #: <strong>{c.admission_number}</strong></p>
                <p>Class: <strong>{(c.classes as { name?: string } | null)?.name || "-"} {(c.sections as { name?: string } | null)?.name || ""}</strong></p>
                <p>Roll No: <strong>{c.roll_number || "-"}</strong></p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Tabs defaultValue="fees">
        <TabsList>
          <TabsTrigger value="fees">School Fees</TabsTrigger>
          <TabsTrigger value="van">Van Fees</TabsTrigger>
          <TabsTrigger value="receipts">Receipts</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="exams">Exam Results</TabsTrigger>
        </TabsList>

        <TabsContent value="fees">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Fee</TableHead><TableHead>Net</TableHead><TableHead>Paid</TableHead><TableHead>Balance</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {(schoolFees ?? []).map((f) => (
                  <TableRow key={f.id}>
                    <TableCell>{(f.students as { first_name?: string; last_name?: string } | null)?.first_name}</TableCell>
                    <TableCell className="font-medium">{f.title}</TableCell>
                    <TableCell>{formatINR(f.net_amount)}</TableCell>
                    <TableCell>{formatINR(f.paid_amount)}</TableCell>
                    <TableCell className="font-semibold">{formatINR(f.balance_amount)}</TableCell>
                    <TableCell><Badge variant={f.status === "paid" ? "success" : "warning"}>{f.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="van">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Period</TableHead><TableHead>Route</TableHead><TableHead>Balance</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {(vanFees ?? []).map((v) => (
                  <TableRow key={v.id}>
                    <TableCell>{(v.students as { first_name?: string } | null)?.first_name}</TableCell>
                    <TableCell className="font-medium">{v.billing_period_label}</TableCell>
                    <TableCell>{(v.transport_routes as { route_name?: string } | null)?.route_name || "-"}</TableCell>
                    <TableCell className="font-semibold">{formatINR(v.balance_amount)}</TableCell>
                    <TableCell><Badge variant={v.status === "paid" ? "success" : "warning"}>{v.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="receipts">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Receipt #</TableHead><TableHead>Student</TableHead><TableHead>Date</TableHead><TableHead>Method</TableHead><TableHead>Amount</TableHead></TableRow></TableHeader>
              <TableBody>
                {(receipts ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs">{r.receipt_number}</TableCell>
                    <TableCell>{(r.students as { first_name?: string } | null)?.first_name}</TableCell>
                    <TableCell>{formatDateIST(r.receipt_date)}</TableCell>
                    <TableCell className="uppercase text-xs">{r.payment_method}</TableCell>
                    <TableCell className="font-semibold">{formatINR(r.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="attendance">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Date</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {(attendance ?? []).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{(a.students as { first_name?: string } | null)?.first_name}</TableCell>
                    <TableCell>{formatDateIST(a.attendance_date)}</TableCell>
                    <TableCell><Badge variant={a.status === "present" ? "success" : "destructive"}>{a.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="exams">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Exam</TableHead><TableHead>Subject</TableHead><TableHead>Marks</TableHead><TableHead>Grade</TableHead></TableRow></TableHeader>
              <TableBody>
                {(marks ?? []).map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>{(m.students as { first_name?: string } | null)?.first_name}</TableCell>
                    <TableCell>{(m.exams as { name?: string } | null)?.name}</TableCell>
                    <TableCell>{(m.subjects as { name?: string } | null)?.name}</TableCell>
                    <TableCell>{m.marks_obtained} / {m.max_marks}</TableCell>
                    <TableCell><Badge>{m.grade || "-"}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
