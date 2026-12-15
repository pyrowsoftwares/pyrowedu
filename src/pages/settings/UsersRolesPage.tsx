import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Shield } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { formatDateTimeIST } from "@/lib/utils";
import { PageHeader, LoadingState } from "@/components/common/PagePrimitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function UsersRolesPage() {
  const { profile, user } = useAuth();
  const qc = useQueryClient();
  const [selectedRoleMap, setSelectedRoleMap] = useState<Record<string, string>>({});

  const { data: users, isLoading } = useQuery({
    queryKey: ["school-users"],
    queryFn: async () => {
      const { data } = await supabase
        .from("user_profiles")
        .select("*, user_roles(id, role_id, roles(name, display_name))")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: roles } = useQuery({
    queryKey: ["all-roles"],
    queryFn: async () => {
      const { data } = await supabase.from("roles").select("*").order("display_name");
      return data ?? [];
    },
  });

  const { data: auditLogs } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: async () => {
      const { data } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      return data ?? [];
    },
  });

  const assignRoleMutation = useMutation({
    mutationFn: async ({ userId, roleId }: { userId: string; roleId: string }) => {
      if (!profile?.school_id || !roleId) throw new Error("Select a role");
      const { error } = await supabase.from("user_roles").insert({
        school_id: profile.school_id,
        user_id: userId,
        role_id: roleId,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Role assigned");
      qc.invalidateQueries({ queryKey: ["school-users"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  if (isLoading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users, Roles & Audit Logs"
        description="Manage school user role assignments and review security & financial audit trails."
      />

      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Users & Roles</TabsTrigger>
          <TabsTrigger value="audit">Audit Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="users">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Assigned Roles</TableHead><TableHead>Add Role</TableHead></TableRow></TableHeader>
              <TableBody>
                {(users ?? []).map((u) => {
                  const uRoles = (u.user_roles ?? []) as Array<{ roles: { display_name: string } | null }>;
                  return (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">{u.full_name}</TableCell>
                      <TableCell>{u.email}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {uRoles.map((ur, i) => (
                            <Badge key={i} variant="default">{ur.roles?.display_name}</Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Select
                            value={selectedRoleMap[u.id] || ""}
                            onValueChange={(v) => setSelectedRoleMap((p) => ({ ...p, [u.id]: v }))}
                          >
                            <SelectTrigger className="w-44 h-8"><SelectValue placeholder="Choose role" /></SelectTrigger>
                            <SelectContent>
                              {(roles ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.display_name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => assignRoleMutation.mutate({ userId: u.id, roleId: selectedRoleMap[u.id] })}
                          >
                            <Shield className="h-3.5 w-3.5" />
                            Assign
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="audit">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Time (IST)</TableHead><TableHead>Action</TableHead><TableHead>Entity</TableHead><TableHead>Details</TableHead></TableRow></TableHeader>
              <TableBody>
                {(auditLogs ?? []).map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs">{formatDateTimeIST(log.created_at)}</TableCell>
                    <TableCell><Badge variant="outline">{log.action}</Badge></TableCell>
                    <TableCell className="capitalize">{log.entity_type}</TableCell>
                    <TableCell className="font-mono text-xs max-w-md truncate">{JSON.stringify(log.details)}</TableCell>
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
