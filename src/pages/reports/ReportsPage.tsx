import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { supabase } from "@/lib/supabase";
import { exportToExcel, formatINR, formatDateIST } from "@/lib/utils";
import { PageHeader, LoadingState, PaginationBar } from "@/components/common/PagePrimitives";
import { PyrowLogo } from "@/components/common/PyrowLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const REPORT_TYPES = [
  { id: "students", label: "Student Records" },
  { id: "staff", label: "Staff Records" },
  { id: "student_attendance", label: "Student Attendance" },
  { id: "staff_attendance", label: "Staff Attendance" },
  { id: "school_fees", label: "School Fee Collection" },
  { id: "van_fees", label: "Van Fee Collection" },
  { id: "outstanding_fees", label: "Outstanding Fees" },
  { id: "monthly_revenue", label: "Monthly Revenue / Payments" },
  { id: "transport_routes", label: "Transport Routes" },
  { id: "class_students", label: "Class-wise Students" },
  { id: "payment_history", label: "Payment History" },
];

export function ReportsPage() {
  const [reportType, setReportType] = useState("students");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [classId, setClassId] = useState("all");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const { data: classes } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data } = await supabase.from("classes").select("*").order("display_order");
      return data ?? [];
    },
  });

  const { data: rows, isLoading } = useQuery({
    queryKey: ["report-data", reportType, startDate, endDate, classId],
    queryFn: async (): Promise<Array<Record<string, unknown>>> => {
      switch (reportType) {
        case "students":
        case "class_students": {
          let q = supabase.from("students").select("admission_number, first_name, last_name, gender, guardian_contact, status, classes(name), sections(name)");
          if (classId !== "all") q = q.eq("class_id", classId);
          const { data } = await q;
          return (data ?? []).map((s) => ({
            "Admission #": s.admission_number,
            Name: `${s.first_name} ${s.last_name}`,
            Class: (s.classes as { name?: string } | null)?.name || "-",
            Section: (s.sections as { name?: string } | null)?.name || "-",
            Contact: s.guardian_contact || "-",
            Status: s.status,
          }));
        }
        case "staff": {
          const { data } = await supabase.from("staff").select("employee_code, full_name, designation, mobile, salary, employment_status");
          return (data ?? []).map((s) => ({
            "Emp Code": s.employee_code,
            Name: s.full_name,
            Designation: s.designation,
            Mobile: s.mobile,
            Salary: formatINR(s.salary),
            Status: s.employment_status,
          }));
        }
        case "student_attendance": {
          let q = supabase.from("student_attendance").select("attendance_date, status, students(admission_number, first_name, last_name)");
          if (startDate) q = q.gte("attendance_date", startDate);
          if (endDate) q = q.lte("attendance_date", endDate);
          if (classId !== "all") q = q.eq("class_id", classId);
          const { data } = await q.order("attendance_date", { ascending: false }).limit(200);
          return (data ?? []).map((a) => ({
            Date: formatDateIST(a.attendance_date),
            Student: `${(a.students as { first_name?: string; last_name?: string } | null)?.first_name || ""} ${(a.students as { last_name?: string } | null)?.last_name || ""}`,
            Status: a.status,
          }));
        }
        case "staff_attendance": {
          let q = supabase.from("staff_attendance").select("attendance_date, status, check_in_time, check_out_time, staff(full_name)");
          if (startDate) q = q.gte("attendance_date", startDate);
          if (endDate) q = q.lte("attendance_date", endDate);
          const { data } = await q.order("attendance_date", { ascending: false }).limit(200);
          return (data ?? []).map((a) => ({
            Date: formatDateIST(a.attendance_date),
            Staff: (a.staff as { full_name?: string } | null)?.full_name || "-",
            Status: a.status,
            "Check In": a.check_in_time || "-",
            "Check Out": a.check_out_time || "-",
          }));
        }
        case "school_fees":
        case "outstanding_fees": {
          let q = supabase.from("student_fee_assignments").select("title, net_amount, paid_amount, balance_amount, status, students(admission_number, first_name, last_name)");
          if (reportType === "outstanding_fees") q = q.gt("balance_amount", 0);
          const { data } = await q;
          return (data ?? []).map((f) => ({
            Student: `${(f.students as { first_name?: string } | null)?.first_name || ""} ${(f.students as { last_name?: string } | null)?.last_name || ""}`,
            Fee: f.title,
            Net: formatINR(f.net_amount),
            Paid: formatINR(f.paid_amount),
            Balance: formatINR(f.balance_amount),
            Status: f.status,
          }));
        }
        case "van_fees": {
          const { data } = await supabase.from("van_fee_records").select("billing_period_label, net_amount, paid_amount, balance_amount, status, students(first_name, last_name), transport_routes(route_name)");
          return (data ?? []).map((v) => ({
            Student: `${(v.students as { first_name?: string } | null)?.first_name || ""} ${(v.students as { last_name?: string } | null)?.last_name || ""}`,
            Route: (v.transport_routes as { route_name?: string } | null)?.route_name || "-",
            Period: v.billing_period_label,
            Net: formatINR(v.net_amount),
            Paid: formatINR(v.paid_amount),
            Balance: formatINR(v.balance_amount),
            Status: v.status,
          }));
        }
        case "transport_routes": {
          const { data } = await supabase.from("transport_routes").select("route_name, starting_point, ending_point, monthly_fee, vehicles(vehicle_number, seating_capacity)");
          return (data ?? []).map((r) => ({
            Route: r.route_name,
            Start: r.starting_point,
            End: r.ending_point,
            "Monthly Fee": formatINR(r.monthly_fee),
            Vehicle: (r.vehicles as { vehicle_number?: string } | null)?.vehicle_number || "-",
          }));
        }
        default: {
          let q = supabase.from("payments").select("payment_date, amount, payment_method, status, students(admission_number, first_name, last_name)");
          if (startDate) q = q.gte("payment_date", startDate);
          if (endDate) q = q.lte("payment_date", endDate);
          const { data } = await q.order("payment_date", { ascending: false });
          return (data ?? []).map((p) => ({
            Date: formatDateIST(p.payment_date),
            Student: `${(p.students as { first_name?: string } | null)?.first_name || ""} ${(p.students as { last_name?: string } | null)?.last_name || ""}`,
            Method: p.payment_method.toUpperCase(),
            Amount: formatINR(p.amount),
            Status: p.status,
          }));
        }
      }
    },
  });

  const headers = rows && rows.length > 0 ? Object.keys(rows[0]) : [];

  useEffect(() => {
    setPage(1);
  }, [reportType, startDate, endDate, classId]);

  const paginatedRows = useMemo(() => {
    const list = rows ?? [];
    const start = (page - 1) * pageSize;
    return list.slice(start, start + pageSize);
  }, [rows, page]);

  const handleExportPDF = () => {
    if (!rows || rows.length === 0) return;
    const doc = new jsPDF();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(29, 78, 216);
    doc.text("PyrowEdu Pro", 14, 15);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text("Molding Young Minds (CBSE)", 14, 20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(REPORT_TYPES.find((r) => r.id === reportType)?.label || "Report", 14, 28);
    autoTable(doc, {
      startY: 33,
      head: [headers],
      body: rows.map((r) => headers.map((h) => String(r[h] ?? ""))),
    });
    doc.save(`pyrowedu-${reportType}-report.pdf`);
  };

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Reports & Analytics"
        description="Generate, filter, print, and export school, attendance, transport, and financial reports."
        actions={
          <>
            <Button variant="outline" onClick={() => window.print()} className="no-print"><Printer className="h-4 w-4" />Print</Button>
            <Button variant="outline" onClick={handleExportPDF}><Download className="h-4 w-4" />Export PDF</Button>
            <Button onClick={() => rows && exportToExcel(rows, `${reportType}-report`)}><Download className="h-4 w-4" />Export Excel</Button>
          </>
        }
      />

      <Card className="no-print">
        <CardContent className="p-2.5 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <div className="space-y-1">
            <Label>Report Type</Label>
            <Select value={reportType} onValueChange={setReportType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{REPORT_TYPES.map((r) => <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Class Filter</Label>
            <Select value={classId} onValueChange={setClassId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Classes</SelectItem>
                {(classes ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>Start Date</Label><Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
          <div className="space-y-1"><Label>End Date</Label><Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div>
        </CardContent>
      </Card>

      <Card>
        <div className="px-3.5 py-2 border-b border-border flex items-center justify-between gap-3">
          <PyrowLogo size={32} subtitle={REPORT_TYPES.find((r) => r.id === reportType)?.label} />
          <span className="text-xs text-muted-foreground">{(rows ?? []).length} record(s)</span>
        </div>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingState />
          ) : !rows || rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No data matches the selected report filters.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>{headers.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
              </TableHeader>
              <TableBody>
                {paginatedRows.map((r, i) => (
                  <TableRow key={i}>
                    {headers.map((h) => <TableCell key={h}>{String(r[h] ?? "-")}</TableCell>)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={(rows ?? []).length}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>
    </div>
  );
}
