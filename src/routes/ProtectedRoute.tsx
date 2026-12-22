import React from "react";
import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import type { AppRoleName } from "@/types/database";
import { FullScreenLoader } from "@/components/common/FullScreenLoader";

export function ProtectedRoute({
  allowedRoles,
  requireSchool = true,
}: {
  allowedRoles?: AppRoleName[];
  requireSchool?: boolean;
}) {
  const { user, profile, loading, hasRole } = useAuth();

  if (loading) {
    return <FullScreenLoader message="Verifying your session..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (requireSchool && !profile?.school_id) {
    return <Navigate to="/onboarding" replace />;
  }

  if (allowedRoles && allowedRoles.length > 0 && !hasRole(allowedRoles)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
