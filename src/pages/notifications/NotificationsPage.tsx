import React, { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, Plus, Send } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { formatDateTimeIST } from "@/lib/utils";
import { PageHeader, LoadingState, EmptyState } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function NotificationsPage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "principal", "accountant"]);

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [category, setCategory] = useState("announcement");

  const { data: notifications, isLoading } = useQuery({
    queryKey: ["notifications"],
    queryFn: async () => {
      const { data } = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      return data ?? [];
    },
  });

  // Supabase Realtime subscription for live notifications
  useEffect(() => {
    if (!profile?.school_id) return;
    const channel = supabase
      .channel("school-notifications")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `school_id=eq.${profile.school_id}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["notifications"] });
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.school_id, qc]);

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !title.trim() || !message.trim()) {
        throw new Error("Title and message are required");
      }
      const { error } = await supabase.from("notifications").insert({
        school_id: profile.school_id,
        title: title.trim(),
        message: message.trim(),
        category,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Notification published");
      setOpen(false);
      setTitle("");
      setMessage("");
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const sendFeeReminders = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("send-fee-reminders", {
        body: { title: "Fee Payment Reminder" },
      });
      if (error) throw error;
      toast.success(`Fee reminders processed for ${data?.sent ?? 0} student(s)`);
      qc.invalidateQueries({ queryKey: ["notifications"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send reminders");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Announcements"
        description="Real-time school announcements, fee reminders, and transport alerts."
        actions={
          canManage && (
            <>
              <Button variant="outline" onClick={sendFeeReminders}>
                <Send className="h-4 w-4" />
                Send Fee Reminders
              </Button>
              <Button onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" />
                New Announcement
              </Button>
            </>
          )
        }
      />

      {isLoading ? (
        <LoadingState />
      ) : (notifications ?? []).length === 0 ? (
        <EmptyState title="No notifications yet" description="Broadcast announcements or fee reminders to parents and staff." />
      ) : (
        <div className="space-y-3">
          {(notifications ?? []).map((n) => (
            <Card key={n.id}>
              <CardContent className="p-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-lg bg-blue-50 text-primary flex items-center justify-center shrink-0 mt-0.5">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-sm text-slate-900">{n.title}</h3>
                      <Badge variant="outline" className="capitalize text-[11px]">
                        {n.category.replace("_", " ")}
                      </Badge>
                    </div>
                    <p className="text-sm text-slate-600 mt-1">{n.message}</p>
                    <p className="text-xs text-slate-400 mt-1">{formatDateTimeIST(n.created_at)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Publish Announcement</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="announcement">Announcement</SelectItem>
                  <SelectItem value="fee_reminder">Fee Reminder</SelectItem>
                  <SelectItem value="exam">Examination</SelectItem>
                  <SelectItem value="transport">Transport</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
            <div className="space-y-1"><Label>Message</Label><Textarea value={message} onChange={(e) => setMessage(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => sendMutation.mutate()}>Publish</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
