import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { AppRoleName, School, UserProfile } from "@/types/database";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  school: School | null;
  roles: AppRoleName[];
  permissions: string[];
  loading: boolean;
  hasRole: (role: AppRoleName | AppRoleName[]) => boolean;
  hasPermission: (code: string) => boolean;
  refreshAuth: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [roles, setRoles] = useState<AppRoleName[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const loadedUidRef = useRef<string | null>(null);

  const loadUserContext = useCallback(async (uid: string | null, silent = false) => {
    if (!uid) {
      loadedUidRef.current = null;
      setProfile(null);
      setSchool(null);
      setRoles([]);
      setPermissions([]);
      setLoading(false);
      return;
    }

    if (!silent) {
      setLoading(true);
    }
    try {
      const { data: prof } = await supabase
        .from("user_profiles")
        .select("*")
        .eq("id", uid)
        .maybeSingle();

      setProfile(prof ?? null);

      if (prof?.school_id) {
        const { data: sch } = await supabase
          .from("schools")
          .select("*")
          .eq("id", prof.school_id)
          .maybeSingle();
        setSchool(sch ?? null);
      } else {
        setSchool(null);
      }

      const { data: userRoles } = await supabase
        .from("user_roles")
        .select("role_id, roles(name)")
        .eq("user_id", uid);

      const roleNames: AppRoleName[] = [];
      const roleIds: string[] = [];
      for (const ur of userRoles ?? []) {
        const rObj = ur.roles as unknown as { name: AppRoleName } | null;
        if (rObj?.name) roleNames.push(rObj.name);
        if (ur.role_id) roleIds.push(ur.role_id);
      }
      setRoles(roleNames);

      if (roleIds.length > 0) {
        const { data: rPerms } = await supabase
          .from("role_permissions")
          .select("permissions(code)")
          .in("role_id", roleIds);

        const permSet = new Set<string>();
        for (const rp of rPerms ?? []) {
          const pObj = rp.permissions as unknown as { code: string } | null;
          if (pObj?.code) permSet.add(pObj.code);
        }
        setPermissions(Array.from(permSet));
      } else {
        setPermissions([]);
      }
      loadedUidRef.current = uid;
    } catch (err) {
      console.error("Failed to load user context:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      if (!mounted) return;
      setSession(s);
      setUser(s?.user ?? null);
      loadUserContext(s?.user?.id ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, s) => {
      const nextUid = s?.user?.id ?? null;
      setSession(s);
      setUser(s?.user ?? null);

      // Avoid showing full-screen loader on tab switch or background token refresh for the same user
      if (event === "TOKEN_REFRESHED" || (nextUid && loadedUidRef.current === nextUid)) {
        return;
      }

      loadUserContext(nextUid);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadUserContext]);

  const hasRole = useCallback(
    (role: AppRoleName | AppRoleName[]) => {
      if (roles.includes("super_admin")) return true;
      const list = Array.isArray(role) ? role : [role];
      return list.some((r) => roles.includes(r));
    },
    [roles]
  );

  const hasPermission = useCallback(
    (code: string) => {
      if (roles.includes("super_admin") || roles.includes("school_admin")) return true;
      return permissions.includes(code);
    },
    [roles, permissions]
  );

  const refreshAuth = useCallback(async () => {
    await loadUserContext(user?.id ?? null);
  }, [loadUserContext, user?.id]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
    setSchool(null);
    setRoles([]);
    setPermissions([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        school,
        roles,
        permissions,
        loading,
        hasRole,
        hasPermission,
        refreshAuth,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
