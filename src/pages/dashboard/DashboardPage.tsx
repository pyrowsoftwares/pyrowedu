import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  GraduationCap,
  Users,
  IndianRupee,
  Bus,
  AlertCircle,
  CalendarCheck,
  Plus,
  Receipt,
  ArrowRight,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from "recharts";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { formatINR, formatDateIST, todayIST } from "@/lib/utils";
import { StatCard, StatusBadge, LoadingSkeleton } from "@/components/common/PagePrimitives";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function DashboardPage() {
  const { profile } = useAuth();
  const { resolvedTheme } = useTheme();
  const navigate = useNavigate();
  const today = todayIST();

  const isDark = resolvedTheme === "dark";
  const chartColors = isDark
    ? ["#A78BFA", "#4ADE80", "#FBBF24", "#F87171", "#8B5CF6"]
    : ["#7C3AED", "#16A34A", "#D97706", "#DC2626", "#8B5CF6"];
  const gridColor = isDark ? "#342849" : "#E9E5F0";
  const axisColor = isDark ? "#B4A9C9" : "#71717A";
  const tooltipStyle = {
    backgroundColor: isDark ? "#1E1730" : "#FFFFFF",
    borderColor: isDark ? "#342849" : "#E9E5F0",
    color: isDark ? "#F5F3FF" : "#18181B",
    borderRadius: "10px",
  };

  const { data: stats, isLoading } = useQuery({
    queryKey: ["dashboard-stats", today],
    queryFn: async () => {
      const [
        studentsRes,
        staffRes,
        schoolFeesRes,
        vanFeesRes,
        attTodayRes,
        paymentsRes,
        attendanceRecentRes,
        recentAdmissionsRes,
        recentPaymentsRes,
        classesStudentsRes,
        currentYearRes,
      ] = await Promise.all([
        supabase.from("students").select("id", { count: "exact", head: true }).eq("status", "active"),
        supabase.from("staff").select("id", { count: "exact", head: true }).eq("employment_status", "active"),
        supabase.from("student_fee_assignments").select("id, title, net_amount, paid_amount, balance_amount, due_date, status, students(first_name, last_name)"),
        supabase.from("van_fee_records").select("net_amount, paid_amount, balance_amount, status"),
        supabase.from("student_attendance").select("status").eq("attendance_date", today),
        supabase.from("payments").select("amount, payment_date, status").eq("status", "completed").order("payment_date", { ascending: true }),
        supabase.from("student_attendance").select("attendance_date, status").order("attendance_date", { ascending: false }).limit(200),
        supabase.from("students").select("id, admission_number, first_name, last_name, admission_date, classes(name)").eq("status", "active").order("created_at", { ascending: false }).limit(5),
        supabase.from("payments").select("id, amount, payment_method, payment_date, students(first_name, last_name)").eq("status", "completed").order("payment_date", { ascending: false }).limit(5),
        supabase.from("students").select("classes(name)").eq("status", "active"),
        supabase.from("academic_years").select("name").eq("is_current", true).limit(1).maybeSingle(),
      ]);

      const schoolFees = schoolFeesRes.data ?? [];
      const vanFees = vanFeesRes.data ?? [];
      const payments = paymentsRes.data ?? [];

      const schoolCollected = schoolFees.reduce((s, r) => s + Number(r.paid_amount), 0);
      const schoolPending = schoolFees.reduce((s, r) => s + Number(r.balance_amount), 0);
      const vanCollected = vanFees.reduce((s, r) => s + Number(r.paid_amount), 0);
      const vanPending = vanFees.reduce((s, r) => s + Number(r.balance_amount), 0);

      const attRows = attTodayRes.data ?? [];
      const presentToday = attRows.filter((a) => a.status === "present" || a.status === "late").length;
      const attPct = attRows.length > 0 ? Math.round((presentToday / attRows.length) * 100) : 0;

      const monthMap = new Map<string, { month: string; revenue: number }>();
      for (const p of payments) {
        const key = p.payment_date.slice(0, 7);
        const label = new Date(p.payment_date).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
        const cur = monthMap.get(key) ?? { month: label, revenue: 0 };
        cur.revenue += Number(p.amount);
        monthMap.set(key, cur);
      }

      const attDayMap = new Map<string, { date: string; present: number; absent: number }>();
      for (const a of attendanceRecentRes.data ?? []) {
        const cur = attDayMap.get(a.attendance_date) ?? {
          date: a.attendance_date.slice(5),
          present: 0,
          absent: 0,
        };
        if (a.status === "present" || a.status === "late") cur.present += 1;
        else cur.absent += 1;
        attDayMap.set(a.attendance_date, cur);
      }

      const classCountMap = new Map<string, number>();
      for (const st of classesStudentsRes.data ?? []) {
        const cName = (st.classes as { name?: string } | null)?.name || "Unassigned";
        classCountMap.set(cName, (classCountMap.get(cName) ?? 0) + 1);
      }

      const pendingFeeRows = schoolFees
        .filter((f) => Number(f.balance_amount) > 0)
        .slice(0, 5);

      return {
        academicYear: currentYearRes.data?.name || "2026-2027",
        totalStudents: studentsRes.count ?? 0,
        totalStaff: staffRes.count ?? 0,
        schoolCollected,
        vanCollected,
        pendingFees: schoolPending + vanPending,
        schoolPending,
        vanPending,
        attPct,
        attTotalToday: attRows.length,
        monthlyChart: Array.from(monthMap.values()),
        attendanceChart: Array.from(attDayMap.values()).reverse().slice(-7),
        classChart: Array.from(classCountMap.entries()).map(([name, count]) => ({ name, count })),
        recentAdmissions: recentAdmissionsRes.data ?? [],
        recentPayments: recentPaymentsRes.data ?? [],
        pendingFeeRows,
      };
    },
  });

  if (isLoading || !stats) {
    return (
      <div className="space-y-6">
        <div className="h-16 w-72 rounded-xl bg-muted animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  const feeSplitData = [
    { name: "School Fees", value: stats.schoolCollected },
    { name: "Van Fees", value: stats.vanCollected },
  ];

  const feeStatusData = [
    { name: "Collected", amount: stats.schoolCollected + stats.vanCollected },
    { name: "School Pending", amount: stats.schoolPending },
    { name: "Van Pending", amount: stats.vanPending },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-foreground">
            Welcome Back, {profile?.full_name || "Administrator"}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Here&apos;s what&apos;s happening at your school today.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="default" className="px-3 py-1 text-xs">
            Academic Year: {stats.academicYear}
          </Badge>
          <Button size="sm" onClick={() => navigate("/students")}>
            <Plus className="h-4 w-4" />
            Add Student
          </Button>
        </div>
      </div>

      {/* Top 6 Statistic Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          title="Total Students"
          value={stats.totalStudents}
          icon={<GraduationCap className="h-5 w-5" />}
          onClick={() => navigate("/students")}
        />
        <StatCard
          title="Total Staff"
          value={stats.totalStaff}
          icon={<Users className="h-5 w-5" />}
          onClick={() => navigate("/staff")}
        />
        <StatCard
          title="School Fees Collected"
          value={formatINR(stats.schoolCollected)}
          icon={<IndianRupee className="h-5 w-5" />}
          trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
          onClick={() => navigate("/fees")}
        />
        <StatCard
          title="Van Fees Collected"
          value={formatINR(stats.vanCollected)}
          icon={<Bus className="h-5 w-5" />}
          trendColor="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
          onClick={() => navigate("/van-fees")}
        />
        <StatCard
          title="Pending Payments"
          value={formatINR(stats.pendingFees)}
          icon={<AlertCircle className="h-5 w-5" />}
          trendColor="text-amber-600 dark:text-amber-400 bg-amber-500/10"
          onClick={() => navigate("/billing")}
        />
        <StatCard
          title="Today's Attendance"
          value={`${stats.attPct}%`}
          subtitle={`${stats.attTotalToday} marked today`}
          icon={<CalendarCheck className="h-5 w-5" />}
          onClick={() => navigate("/attendance/students")}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Monthly Revenue</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.monthlyChart}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="month" fontSize={12} stroke={axisColor} />
                <YAxis fontSize={12} stroke={axisColor} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} />
                <Bar dataKey="revenue" name="Revenue" fill={chartColors[0]} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Attendance Overview</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stats.attendanceChart}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="date" fontSize={12} stroke={axisColor} />
                <YAxis fontSize={12} stroke={axisColor} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend />
                <Line type="monotone" dataKey="present" name="Present" stroke={chartColors[1]} strokeWidth={2.5} />
                <Line type="monotone" dataKey="absent" name="Absent" stroke={chartColors[3]} strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">School Fees vs Van Fees</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={feeSplitData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={88} label>
                  {feeSplitData.map((_, i) => (
                    <Cell key={i} fill={chartColors[i % chartColors.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Fee Collection Status</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={feeStatusData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="name" fontSize={12} stroke={axisColor} />
                <YAxis fontSize={12} stroke={axisColor} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} />
                <Bar dataKey="amount" name="Amount (INR)" fill={chartColors[2]} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Class-wise Distribution + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">Class-wise Student Distribution</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.classChart}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="name" fontSize={12} stroke={axisColor} />
                <YAxis fontSize={12} stroke={axisColor} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Students" fill={chartColors[4]} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Quick Actions</CardTitle></CardHeader>
          <CardContent className="space-y-2.5">
            <Button variant="outline" className="w-full justify-between" onClick={() => navigate("/students")}>
              <span className="flex items-center gap-2"><GraduationCap className="h-4 w-4 text-primary" />Add Student</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" className="w-full justify-between" onClick={() => navigate("/fees")}>
              <span className="flex items-center gap-2"><IndianRupee className="h-4 w-4 text-primary" />Collect Fees</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" className="w-full justify-between" onClick={() => navigate("/billing")}>
              <span className="flex items-center gap-2"><Receipt className="h-4 w-4 text-primary" />Generate Invoice</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" className="w-full justify-between" onClick={() => navigate("/attendance/students")}>
              <span className="flex items-center gap-2"><CalendarCheck className="h-4 w-4 text-primary" />Mark Attendance</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Recent Payments</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {stats.recentPayments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No payments recorded yet.</p>
            ) : (
              stats.recentPayments.map((p) => {
                const st = p.students as { first_name?: string; last_name?: string } | null;
                return (
                  <div key={p.id} className="flex items-center justify-between text-sm border-b border-border pb-2 last:border-0">
                    <div>
                      <p className="font-medium">{st?.first_name} {st?.last_name}</p>
                      <p className="text-xs text-muted-foreground uppercase">{p.payment_method} • {formatDateIST(p.payment_date)}</p>
                    </div>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">{formatINR(p.amount)}</span>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Recent Admissions</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {stats.recentAdmissions.length === 0 ? (
              <p className="text-xs text-muted-foreground">No admissions yet.</p>
            ) : (
              stats.recentAdmissions.map((s) => (
                <div key={s.id} className="flex items-center justify-between text-sm border-b border-border pb-2 last:border-0">
                  <div>
                    <p className="font-medium">{s.first_name} {s.last_name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{s.admission_number}</p>
                  </div>
                  <Badge variant="secondary">{(s.classes as { name?: string } | null)?.name || "-"}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Pending Fees & Due Dates</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {stats.pendingFeeRows.length === 0 ? (
              <p className="text-xs text-muted-foreground">All assigned fees are cleared.</p>
            ) : (
              stats.pendingFeeRows.map((f) => {
                const st = f.students as { first_name?: string; last_name?: string } | null;
                return (
                  <div key={f.id} className="flex items-center justify-between text-sm border-b border-border pb-2 last:border-0">
                    <div>
                      <p className="font-medium">{st?.first_name} {st?.last_name}</p>
                      <p className="text-xs text-muted-foreground">{f.title} • Due {formatDateIST(f.due_date)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-amber-600 dark:text-amber-400">{formatINR(f.balance_amount)}</p>
                      <StatusBadge status={f.status} />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
