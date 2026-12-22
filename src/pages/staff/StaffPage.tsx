import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Plus, Search, Edit, Download, Check, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { isValidEmail, isValidIsoDate, isValidPhone } from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import type { Staff } from "@/types/database";
import { formatINR, formatDateIST, exportToExcel, todayIST } from "@/lib/utils";
import { PageHeader, LoadingSkeleton, EmptyState, StatusBadge } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const staffSchema = z.object({
  employee_code: z.string().trim().min(1, "Employee code is required"),
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters"),
  mobile: z.string().trim().min(1, "Mobile number is required").refine(isValidPhone, "Enter a valid 10-digit mobile number"),
  email: z.string().trim().optional().refine((v) => !v || isValidEmail(v), "Enter a valid email address"),
  department_id: z.string().optional(),
  designation: z.string().trim().min(1, "Designation is required"),
  qualification: z.string().trim().optional(),
  joining_date: z.string().refine(isValidIsoDate, "Select a valid joining date"),
  salary: z.coerce.number().finite("Enter a valid salary").min(0, "Salary cannot be negative"),
  address: z.string().trim().optional(),
  employment_status: z.enum(["active", "on_leave", "resigned", "terminated", "archived"]).default("active"),
  is_teacher: z.boolean().default(false),
});

type StaffForm = z.infer<typeof staffSchema>;

export function StaffPage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Staff | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveStaffId, setLeaveStaffId] = useState("");
  const [leaveType, setLeaveType] = useState("casual");
  const [leaveStart, setLeaveStart] = useState(todayIST());
  const [leaveEnd, setLeaveEnd] = useState(todayIST());
  const [leaveReason, setLeaveReason] = useState("");

  const canManage = hasRole(["school_admin", "principal"]);

  const { data: departments } = useQuery({
    queryKey: ["departments"],
    queryFn: async () => {
      const { data } = await supabase.from("departments").select("*").order("name");
      return data ?? [];
    },
  });

  const { data: staffList, isLoading } = useQuery({
    queryKey: ["staff", search, deptFilter, statusFilter],
    queryFn: async () => {
      let q = supabase.from("staff").select("*, departments(id, name)").order("full_name");
      if (deptFilter !== "all") q = q.eq("department_id", deptFilter);
      if (statusFilter !== "all") q = q.eq("employment_status", statusFilter);
      if (search.trim()) {
        q = q.or(`full_name.ilike.%${search.trim()}%,employee_code.ilike.%${search.trim()}%`);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Staff[];
    },
  });

  const { data: leaves } = useQuery({
    queryKey: ["staff-leaves"],
    queryFn: async () => {
      const { data } = await supabase
        .from("staff_leaves")
        .select("*, staff(full_name, employee_code)")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const form = useForm<StaffForm>({
    resolver: zodResolver(staffSchema),
    defaultValues: { joining_date: todayIST(), salary: 0, employment_status: "active", is_teacher: false },
  });

  const saveMutation = useMutation({
    mutationFn: async (vals: StaffForm) => {
      if (!profile?.school_id) throw new Error("Missing school");
      const payload = {
        school_id: profile.school_id,
        employee_code: vals.employee_code.trim(),
        full_name: vals.full_name.trim(),
        mobile: vals.mobile.trim(),
        email: vals.email || null,
        department_id: vals.department_id || null,
        designation: vals.designation.trim(),
        qualification: vals.qualification || null,
        joining_date: vals.joining_date,
        salary: vals.salary,
        address: vals.address || null,
        employment_status: vals.employment_status,
        is_teacher: vals.is_teacher,
        updated_by: user?.id,
      };
      if (editing) {
        const { error } = await supabase.from("staff").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("staff").insert({ ...payload, created_by: user?.id });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Staff updated successfully." : "Staff added successfully.");
      setFormOpen(false);
      qc.invalidateQueries({ queryKey: ["staff"] });
    },
    onError: () => toast.error("Unable to save staff record. Please try again."),
  });

  const createLeaveMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !leaveStaffId) throw new Error("Select a staff member.");
      if (!isValidIsoDate(leaveStart) || !isValidIsoDate(leaveEnd)) throw new Error("Select valid start and end dates.");
      if (leaveEnd < leaveStart) throw new Error("End date cannot be earlier than start date.");
      const { error } = await supabase.from("staff_leaves").insert({
        school_id: profile.school_id,
        staff_id: leaveStaffId,
        leave_type: leaveType,
        start_date: leaveStart,
        end_date: leaveEnd,
        reason: leaveReason.trim() || null,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Leave request submitted.");
      setLeaveOpen(false);
      qc.invalidateQueries({ queryKey: ["staff-leaves"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to submit leave request."),
  });

  const updateLeaveStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "approved" | "rejected" }) => {
      const { error } = await supabase
        .from("staff_leaves")
        .update({ status, approved_by: user?.id, updated_by: user?.id })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Leave status updated.");
      qc.invalidateQueries({ queryKey: ["staff-leaves"] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Directory"
        description="Manage teachers, administrative staff, salaries, and leave requests."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() =>
                exportToExcel(
                  (staffList ?? []).map((s) => ({
                    "Employee Code": s.employee_code,
                    Name: s.full_name,
                    Designation: s.designation,
                    Department: s.departments?.name || "",
                    Mobile: s.mobile,
                    Salary: s.salary,
                    Status: s.employment_status,
                  })),
                  "pyrowedu-staff"
                )
              }
            >
              <Download className="h-4 w-4" />
              Export
            </Button>
            {canManage && (
              <Button
                onClick={() => {
                  setEditing(null);
                  form.reset({
                    employee_code: "",
                    full_name: "",
                    mobile: "",
                    email: "",
                    department_id: "",
                    designation: "",
                    qualification: "",
                    joining_date: todayIST(),
                    salary: 0,
                    address: "",
                    employment_status: "active",
                    is_teacher: true,
                  });
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add Staff
              </Button>
            )}
          </>
        }
      />

      <Tabs defaultValue="directory">
        <TabsList>
          <TabsTrigger value="directory">Staff Directory</TabsTrigger>
          <TabsTrigger value="salary">Salary Records</TabsTrigger>
          <TabsTrigger value="leaves">Leave Management</TabsTrigger>
        </TabsList>

        <TabsContent value="directory" className="space-y-4">
          <Card>
            <CardContent className="p-4 flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-2.5" />
                <Input
                  placeholder="Search by name or employee code..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={deptFilter} onValueChange={setDeptFilter}>
                <SelectTrigger className="w-44"><SelectValue placeholder="Department" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {(departments ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-40"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="on_leave">On Leave</SelectItem>
                  <SelectItem value="resigned">Resigned</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              {isLoading ? (
                <LoadingSkeleton rows={5} />
              ) : (staffList ?? []).length === 0 ? (
                <EmptyState title="No staff members" description="Add teachers and staff to get started." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff Member</TableHead>
                      <TableHead>Emp Code</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Designation</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead>Joining Date</TableHead>
                      <TableHead>Status</TableHead>
                      {canManage && <TableHead className="text-right">Actions</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(staffList ?? []).map((s) => (
                      <TableRow key={s.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <Avatar className="h-8 w-8">
                              <AvatarFallback>{s.full_name.slice(0, 2).toUpperCase()}</AvatarFallback>
                            </Avatar>
                            <div>
                              <p className="font-medium text-foreground">{s.full_name}</p>
                              <Badge variant={s.is_teacher ? "default" : "secondary"} className="text-[10px] mt-0.5">
                                {s.is_teacher ? "Teacher" : "Staff"}
                              </Badge>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{s.employee_code}</TableCell>
                        <TableCell>{s.departments?.name || "-"}</TableCell>
                        <TableCell>{s.designation}</TableCell>
                        <TableCell>{s.mobile}</TableCell>
                        <TableCell>{formatDateIST(s.joining_date)}</TableCell>
                        <TableCell><StatusBadge status={s.employment_status} /></TableCell>
                        {canManage && (
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setEditing(s);
                                form.reset({
                                  employee_code: s.employee_code,
                                  full_name: s.full_name,
                                  mobile: s.mobile,
                                  email: s.email ?? "",
                                  department_id: s.department_id ?? "",
                                  designation: s.designation,
                                  qualification: s.qualification ?? "",
                                  joining_date: s.joining_date,
                                  salary: s.salary,
                                  address: s.address ?? "",
                                  employment_status: s.employment_status,
                                  is_teacher: s.is_teacher,
                                });
                                setFormOpen(true);
                              }}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="salary">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Emp Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Designation</TableHead>
                    <TableHead>Joining Date</TableHead>
                    <TableHead className="text-right">Monthly Salary</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(staffList ?? []).map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-mono text-xs">{s.employee_code}</TableCell>
                      <TableCell className="font-medium">{s.full_name}</TableCell>
                      <TableCell>{s.designation}</TableCell>
                      <TableCell>{formatDateIST(s.joining_date)}</TableCell>
                      <TableCell className="text-right font-semibold">{formatINR(s.salary)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="leaves" className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <Button onClick={() => setLeaveOpen(true)}>
                <Plus className="h-4 w-4" />
                Record Staff Leave
              </Button>
            </div>
          )}
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Staff</TableHead>
                    <TableHead>Leave Type</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage && <TableHead className="text-right">Decision</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(leaves ?? []).length === 0 ? (
                    <TableRow><TableCell colSpan={6} className="text-center py-6 text-muted-foreground">No leave requests</TableCell></TableRow>
                  ) : (
                    (leaves ?? []).map((l) => {
                      const st = l.staff as { full_name?: string; employee_code?: string } | null;
                      return (
                        <TableRow key={l.id}>
                          <TableCell className="font-medium">{st?.full_name} ({st?.employee_code})</TableCell>
                          <TableCell className="capitalize">{l.leave_type}</TableCell>
                          <TableCell>{formatDateIST(l.start_date)} – {formatDateIST(l.end_date)}</TableCell>
                          <TableCell>{l.reason || "-"}</TableCell>
                          <TableCell><StatusBadge status={l.status} /></TableCell>
                          {canManage && (
                            <TableCell className="text-right space-x-1">
                              {l.status === "pending" && (
                                <>
                                  <Button size="icon" variant="ghost" onClick={() => updateLeaveStatus.mutate({ id: l.id, status: "approved" })}>
                                    <Check className="h-4 w-4 text-emerald-500" />
                                  </Button>
                                  <Button size="icon" variant="ghost" onClick={() => updateLeaveStatus.mutate({ id: l.id, status: "rejected" })}>
                                    <X className="h-4 w-4 text-destructive" />
                                  </Button>
                                </>
                              )}
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Staff Form Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Staff Member" : "Add Staff"}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={form.handleSubmit(
              (v) => saveMutation.mutate(v),
              (errs) => {
                const first = Object.values(errs)[0]?.message;
                toast.error(first ? String(first) : "Please fix the highlighted fields.");
              }
            )}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Employee Code *</Label><Input {...form.register("employee_code")} placeholder="EMP-001" /></div>
              <div className="space-y-1"><Label>Full Name *</Label><Input {...form.register("full_name")} /></div>
              <div className="space-y-1">
                <Label>Mobile *</Label>
                <PhoneInput
                  value={form.watch("mobile") || ""}
                  onValueChange={(val) => form.setValue("mobile", val, { shouldValidate: true })}
                />
                {form.formState.errors.mobile && (
                  <p className="text-xs text-destructive">{form.formState.errors.mobile.message}</p>
                )}
              </div>
              <div className="space-y-1"><Label>Email</Label><Input type="email" {...form.register("email")} /></div>
              <div className="space-y-1">
                <Label>Department</Label>
                <Select value={form.watch("department_id") || ""} onValueChange={(v) => form.setValue("department_id", v)}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>{(departments ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Designation *</Label><Input {...form.register("designation")} placeholder="Senior Teacher" /></div>
              <div className="space-y-1"><Label>Qualification</Label><Input {...form.register("qualification")} placeholder="M.Sc, B.Ed" /></div>
              <div className="space-y-1"><Label>Joining Date *</Label><Input type="date" {...form.register("joining_date")} /></div>
              <div className="space-y-1"><Label>Monthly Salary (INR)</Label><Input type="number" min="0" step="0.01" {...form.register("salary")} /></div>
              <div className="space-y-1">
                <Label>Status</Label>
                <Select value={form.watch("employment_status")} onValueChange={(v) => form.setValue("employment_status", v as StaffForm["employment_status"])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="on_leave">On Leave</SelectItem>
                    <SelectItem value="resigned">Resigned</SelectItem>
                    <SelectItem value="archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1"><Label>Address</Label><Input {...form.register("address")} /></div>
            <div className="flex items-center gap-2">
              <Checkbox id="is_teacher" checked={form.watch("is_teacher")} onCheckedChange={(c) => form.setValue("is_teacher", !!c)} />
              <Label htmlFor="is_teacher">Teaching Faculty</Label>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>{saveMutation.isPending ? "Saving..." : "Save Staff"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Leave Dialog */}
      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Record Staff Leave</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Staff Member</Label>
              <Select value={leaveStaffId} onValueChange={setLeaveStaffId}>
                <SelectTrigger><SelectValue placeholder="Select staff" /></SelectTrigger>
                <SelectContent>{(staffList ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.full_name} ({s.employee_code})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Leave Type</Label>
              <Select value={leaveType} onValueChange={setLeaveType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="casual">Casual</SelectItem>
                  <SelectItem value="sick">Sick</SelectItem>
                  <SelectItem value="earned">Earned</SelectItem>
                  <SelectItem value="unpaid">Unpaid</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Start Date</Label><Input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} /></div>
              <div className="space-y-1"><Label>End Date</Label><Input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} /></div>
            </div>
            <div className="space-y-1"><Label>Reason</Label><Input value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>Cancel</Button>
            <Button onClick={() => createLeaveMutation.mutate()}>Submit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
