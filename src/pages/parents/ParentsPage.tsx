import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Link2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { isValidEmail, isValidPhone, validateRequiredText } from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import { invalidateAllStudentData } from "@/lib/queryInvalidation";
import { PageHeader, LoadingState, EmptyState } from "@/components/common/PagePrimitives";
import { StudentCombobox } from "@/components/common/StudentCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

export function ParentsPage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "principal", "receptionist"]);

  const [addOpen, setAddOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [relation, setRelation] = useState("Father");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");

  const [linkOpen, setLinkOpen] = useState(false);
  const [selectedGuardianId, setSelectedGuardianId] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");

  const { data: guardians, isLoading } = useQuery({
    queryKey: ["guardians"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("guardians")
        .select("*, student_guardians(student_id, students(admission_number, first_name, last_name))")
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: students } = useQuery({
    queryKey: ["students-mini"],
    queryFn: async () => {
      const { data } = await supabase
        .from("students")
        .select("id, admission_number, first_name, last_name, classes(name)")
        .eq("status", "active")
        .order("first_name");
      return (data ?? []) as unknown as Array<{
        id: string;
        admission_number: string;
        first_name: string;
        last_name: string;
        classes: { name: string } | null;
      }>;
    },
  });

  const createGuardian = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const nameErr = validateRequiredText(fullName, "Full Name", 2, 120);
      if (nameErr) throw new Error(nameErr);
      if (!mobile.trim()) throw new Error("Mobile number is required.");
      if (!isValidPhone(mobile)) throw new Error("Enter a valid 10-digit mobile number.");
      if (email.trim() && !isValidEmail(email)) throw new Error("Enter a valid email address.");
      const { error } = await supabase.from("guardians").insert({
        school_id: profile.school_id,
        full_name: fullName.trim(),
        relation,
        mobile: mobile.trim(),
        email: email.trim() || null,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Parent / Guardian added");
      setAddOpen(false);
      setFullName("");
      setMobile("");
      setEmail("");
      qc.invalidateQueries({ queryKey: ["guardians"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const linkStudent = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !selectedGuardianId || !selectedStudentId) throw new Error("Select student");
      const { error } = await supabase.from("student_guardians").insert({
        school_id: profile.school_id,
        guardian_id: selectedGuardianId,
        student_id: selectedStudentId,
        is_primary: true,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Child linked to parent");
      setLinkOpen(false);
      invalidateAllStudentData(qc);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Link failed"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parents & Guardians"
        description="Manage guardian profiles and multi-child student relationships."
        actions={
          canManage && (
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Parent / Guardian
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingState />
          ) : (guardians ?? []).length === 0 ? (
            <EmptyState title="No parents recorded" description="Add parents and link them to their children." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Relation</TableHead>
                  <TableHead>Mobile</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Linked Children</TableHead>
                  {canManage && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {(guardians ?? []).map((g) => {
                  const children = (g.student_guardians ?? []) as Array<{
                    students: { admission_number: string; first_name: string; last_name: string } | null;
                  }>;
                  return (
                    <TableRow key={g.id}>
                      <TableCell className="font-medium text-slate-900">{g.full_name}</TableCell>
                      <TableCell>{g.relation}</TableCell>
                      <TableCell>{g.mobile}</TableCell>
                      <TableCell>{g.email || "-"}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {children.length === 0 ? (
                            <span className="text-xs text-slate-400">None linked</span>
                          ) : (
                            children.map((c, idx) => (
                              <Badge key={idx} variant="secondary">
                                {c.students?.first_name} {c.students?.last_name} ({c.students?.admission_number})
                              </Badge>
                            ))
                          )}
                        </div>
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedGuardianId(g.id);
                              setSelectedStudentId("");
                              setLinkOpen(true);
                            }}
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Link Child
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Parent / Guardian</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Full Name *</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
            <div className="space-y-1">
              <Label>Relation</Label>
              <Select value={relation} onValueChange={setRelation}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Father">Father</SelectItem>
                  <SelectItem value="Mother">Mother</SelectItem>
                  <SelectItem value="Guardian">Guardian</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Mobile *</Label><PhoneInput required value={mobile} onValueChange={setMobile} /></div>
            <div className="space-y-1"><Label>Email</Label><Input type="email" placeholder="parent@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={() => createGuardian.mutate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Link Child to Parent</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Label>Select Student</Label>
            <StudentCombobox
              students={students ?? []}
              value={selectedStudentId}
              onValueChange={setSelectedStudentId}
              placeholder="Search student by name or admission #..."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkOpen(false)}>Cancel</Button>
            <Button onClick={() => linkStudent.mutate()}>Link Child</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
