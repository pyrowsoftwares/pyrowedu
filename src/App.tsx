import React, { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { ProtectedRoute } from "@/routes/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { FullScreenLoader } from "@/components/common/FullScreenLoader";

const LoginPage = lazy(() => import("@/pages/auth/LoginPage").then((m) => ({ default: m.LoginPage })));
const ResetPasswordPage = lazy(() => import("@/pages/auth/ResetPasswordPage").then((m) => ({ default: m.ResetPasswordPage })));
const OnboardingPage = lazy(() => import("@/pages/auth/OnboardingPage").then((m) => ({ default: m.OnboardingPage })));
const DashboardPage = lazy(() => import("@/pages/dashboard/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const StudentsPage = lazy(() => import("@/pages/students/StudentsPage").then((m) => ({ default: m.StudentsPage })));
const StaffPage = lazy(() => import("@/pages/staff/StaffPage").then((m) => ({ default: m.StaffPage })));
const ClassesPage = lazy(() => import("@/pages/classes/ClassesPage").then((m) => ({ default: m.ClassesPage })));
const SchoolFeesPage = lazy(() => import("@/pages/fees/SchoolFeesPage").then((m) => ({ default: m.SchoolFeesPage })));
const TransportPage = lazy(() => import("@/pages/transport/TransportPage").then((m) => ({ default: m.TransportPage })));
const VanFeesPage = lazy(() => import("@/pages/van-fees/VanFeesPage").then((m) => ({ default: m.VanFeesPage })));
const BillingPage = lazy(() => import("@/pages/billing/BillingPage").then((m) => ({ default: m.BillingPage })));
const PaymentsPage = lazy(() => import("@/pages/billing/PaymentsPage").then((m) => ({ default: m.PaymentsPage })));
const StudentAttendancePage = lazy(() => import("@/pages/attendance/StudentAttendancePage").then((m) => ({ default: m.StudentAttendancePage })));
const StaffAttendancePage = lazy(() => import("@/pages/attendance/StaffAttendancePage").then((m) => ({ default: m.StaffAttendancePage })));
const ExamsPage = lazy(() => import("@/pages/exams/ExamsPage").then((m) => ({ default: m.ExamsPage })));
const ParentsPage = lazy(() => import("@/pages/parents/ParentsPage").then((m) => ({ default: m.ParentsPage })));
const ParentPortalPage = lazy(() => import("@/pages/parents/ParentPortalPage").then((m) => ({ default: m.ParentPortalPage })));
const ReportsPage = lazy(() => import("@/pages/reports/ReportsPage").then((m) => ({ default: m.ReportsPage })));
const NotificationsPage = lazy(() => import("@/pages/notifications/NotificationsPage").then((m) => ({ default: m.NotificationsPage })));
const SettingsPage = lazy(() => import("@/pages/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const UsersRolesPage = lazy(() => import("@/pages/settings/UsersRolesPage").then((m) => ({ default: m.UsersRolesPage })));
const AuditLogsPage = lazy(() => import("@/pages/settings/AuditLogsPage").then((m) => ({ default: m.AuditLogsPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return <Toaster position="top-right" richColors theme={resolvedTheme} />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<FullScreenLoader message="Loading PyrowEdu Pro..." />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              <Route element={<ProtectedRoute requireSchool={false} />}>
                <Route path="/onboarding" element={<OnboardingPage />} />
              </Route>

              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/students" element={<StudentsPage />} />
                  <Route path="/staff" element={<StaffPage />} />
                  <Route path="/classes" element={<ClassesPage />} />
                  <Route path="/fees" element={<SchoolFeesPage />} />
                  <Route path="/transport" element={<TransportPage />} />
                  <Route path="/van-fees" element={<VanFeesPage />} />
                  <Route path="/billing" element={<BillingPage />} />
                  <Route path="/payments" element={<PaymentsPage />} />
                  <Route path="/attendance/students" element={<StudentAttendancePage />} />
                  <Route path="/attendance/staff" element={<StaffAttendancePage />} />
                  <Route path="/exams" element={<ExamsPage />} />
                  <Route path="/parents" element={<ParentsPage />} />
                  <Route path="/parent-portal" element={<ParentPortalPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/users-roles" element={<UsersRolesPage />} />
                  <Route path="/audit-logs" element={<AuditLogsPage />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <ThemedToaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
