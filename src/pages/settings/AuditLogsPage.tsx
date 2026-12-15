import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Search, Eye } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { AuditLog } from "@/types/database";
import { PageHeader, LoadingState, EmptyState } from "@/components/common/PagePrimitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function actionBadgeVariant(action: string): "success" | "destructive" | "default" | "secondary" {
  const a = action.toLowerCase();
  if (a === "create" || a === "generate_invoice" || a === "record_payment") return "success";
  if (a === "delete" || a === "process_refund") return "destructive";
  if (a === "update") return "default";
  return "secondary";
}

export function AuditLogsPage() {
  const { profile } = useAuth();
  const schoolId = profile?.school_id;
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [entityFilter, setEntityFilter] = useState("all");
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["audit_logs", schoolId, actionFilter, entityFilter],
    enabled: !!schoolId,
    queryFn: async () => {
      let q = supabase
        .from("audit_logs")
        .select("*")
        .eq("school_id", schoolId!)
        .order("created_at", { ascending: false })
        .limit(200);

      if (actionFilter !== "all") {
        q = q.eq("action", actionFilter);
      }
      if (entityFilter !== "all") {
        q = q.eq("entity_type", entityFilter);
      }

      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as AuditLog[];
    },
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ["audit_actor_profiles", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_profiles")
        .select("id, full_name, email")
        .eq("school_id", schoolId!);
      if (error) throw error;
      return data ?? [];
    },
  });

  const actorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of profiles) {
      map.set(p.id, p.full_name || p.email || p.id.slice(0, 8));
    }
    return map;
  }, [profiles]);

  const entityTypes = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) set.add(l.entity_type);
    return Array.from(set).sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return logs;
    return logs.filter((l) => {
      const actor = l.actor_user_id ? (actorMap.get(l.actor_user_id) ?? "") : "system";
      return (
        l.entity_type.toLowerCase().includes(term) ||
        l.action.toLowerCase().includes(term) ||
        (l.entity_id ?? "").toLowerCase().includes(term) ||
        actor.toLowerCase().includes(term) ||
        JSON.stringify(l.details).toLowerCase().includes(term)
      );
    });
  }, [logs, search, actorMap]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit & Activity Logs"
        description="Complete tracking of record creations, edits, updates, deletions, and financial operations."
      />

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
            <Input
              placeholder="Search by table, actor, record ID, or details..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="Action" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Actions</SelectItem>
              <SelectItem value="create">Create</SelectItem>
              <SelectItem value="update">Update</SelectItem>
              <SelectItem value="delete">Delete</SelectItem>
              <SelectItem value="generate_invoice">Generate Invoice</SelectItem>
              <SelectItem value="record_payment">Record Payment</SelectItem>
              <SelectItem value="process_refund">Process Refund</SelectItem>
            </SelectContent>
          </Select>
          <Select value={entityFilter} onValueChange={setEntityFilter}>
            <SelectTrigger className="w-full sm:w-52">
              <SelectValue placeholder="Table / Entity" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Tables</SelectItem>
              {entityTypes.map((et) => (
                <SelectItem key={et} value={et}>
                  {et.replace(/_/g, " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {isLoading ? (
        <LoadingState message="Loading audit logs..." />
      ) : filteredLogs.length === 0 ? (
        <EmptyState
          title="No audit records found"
          description="Record creations, updates, and deletions will appear here automatically."
        />
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Record ID</TableHead>
                  <TableHead className="text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {format(new Date(log.created_at), "dd MMM yyyy, hh:mm:ss a")}
                    </TableCell>
                    <TableCell className="font-medium text-sm">
                      {log.actor_user_id ? actorMap.get(log.actor_user_id) ?? "User" : "System"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={actionBadgeVariant(log.action)} className="capitalize">
                        {log.action.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm capitalize">
                      {log.entity_type.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {log.entity_id ? log.entity_id.slice(0, 8) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedLog(log)}
                      >
                        <Eye className="h-4 w-4 mr-1" />
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="capitalize">
              {selectedLog?.action.replace(/_/g, " ")} — {selectedLog?.entity_type.replace(/_/g, " ")}
            </DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <div>
                  <span className="font-semibold text-foreground">Actor:</span>{" "}
                  {selectedLog.actor_user_id
                    ? actorMap.get(selectedLog.actor_user_id) ?? selectedLog.actor_user_id
                    : "System"}
                </div>
                <div>
                  <span className="font-semibold text-foreground">Timestamp:</span>{" "}
                  {format(new Date(selectedLog.created_at), "dd MMM yyyy, hh:mm:ss a")}
                </div>
                <div className="col-span-2">
                  <span className="font-semibold text-foreground">Record ID:</span>{" "}
                  <span className="font-mono">{selectedLog.entity_id ?? "—"}</span>
                </div>
              </div>
              <pre className="p-3 rounded-lg bg-muted text-xs overflow-x-auto max-h-96">
                {JSON.stringify(selectedLog.details, null, 2)}
              </pre>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
