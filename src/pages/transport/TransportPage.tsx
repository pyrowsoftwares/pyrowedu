import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Bus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  isValidPhone,
  parseNonNegativeNumber,
  parsePositiveInteger,
  validateRequiredText,
  VEHICLE_NUMBER_REGEX,
} from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import type { Driver, Vehicle, TransportRoute, TransportAssignment } from "@/types/database";
import { formatINR, formatDateIST, todayIST } from "@/lib/utils";
import { invalidateAllStudentData } from "@/lib/queryInvalidation";
import { ensureCurrentMonthVanFee } from "@/lib/vanFeeHelper";
import { PageHeader, LoadingState } from "@/components/common/PagePrimitives";
import { StudentCombobox } from "@/components/common/StudentCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function TransportPage() {
  const { profile, user, hasRole } = useAuth();
  const qc = useQueryClient();
  const canManage = hasRole(["school_admin", "transport_manager"]);

  const [driverOpen, setDriverOpen] = useState(false);
  const [dName, setDName] = useState("");
  const [dMobile, setDMobile] = useState("");
  const [dLicense, setDLicense] = useState("");

  const [vehOpen, setVehOpen] = useState(false);
  const [vNumber, setVNumber] = useState("");
  const [vType, setVType] = useState("School Van");
  const [vCap, setVCap] = useState("24");
  const [vDriverId, setVDriverId] = useState("");
  const [vInsExp, setVInsExp] = useState("");

  const [routeOpen, setRouteOpen] = useState(false);
  const [rName, setRName] = useState("");
  const [rStart, setRStart] = useState("");
  const [rEnd, setREnd] = useState("School Campus");
  const [rFee, setRFee] = useState("1500");
  const [rVehicleId, setRVehicleId] = useState("");

  const [assignOpen, setAssignOpen] = useState(false);
  const [aStudentId, setAStudentId] = useState("");
  const [aRouteId, setARouteId] = useState("");
  const [aFreq, setAFreq] = useState<"monthly" | "quarterly" | "annual">("monthly");

  const { data: drivers } = useQuery({
    queryKey: ["drivers"],
    queryFn: async () => {
      const { data } = await supabase.from("drivers").select("*").order("full_name");
      return (data ?? []) as Driver[];
    },
  });

  const { data: vehicles, isLoading } = useQuery({
    queryKey: ["vehicles"],
    queryFn: async () => {
      const { data } = await supabase.from("vehicles").select("*, drivers(*)").order("vehicle_number");
      return (data ?? []) as Vehicle[];
    },
  });

  const { data: routes } = useQuery({
    queryKey: ["transport-routes"],
    queryFn: async () => {
      const { data } = await supabase
        .from("transport_routes")
        .select("*, vehicles(*), transport_stops(*)")
        .order("route_name");
      return (data ?? []) as TransportRoute[];
    },
  });

  const { data: assignments } = useQuery({
    queryKey: ["transport-assignments"],
    queryFn: async () => {
      const { data } = await supabase
        .from("transport_assignments")
        .select("*, students(id, admission_number, first_name, last_name, classes(name)), transport_routes(id, route_name), vehicles(id, vehicle_number, seating_capacity)")
        .order("created_at", { ascending: false });
      return (data ?? []) as TransportAssignment[];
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

  const addDriver = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const nameErr = validateRequiredText(dName, "Driver Name", 2, 120);
      if (nameErr) throw new Error(nameErr);
      if (!dMobile.trim() || !isValidPhone(dMobile)) throw new Error("Enter a valid 10-digit driver mobile number.");
      const licErr = validateRequiredText(dLicense, "License Number", 4, 40);
      if (licErr) throw new Error(licErr);
      const { error } = await supabase.from("drivers").insert({
        school_id: profile.school_id,
        full_name: dName.trim(),
        mobile: dMobile.trim(),
        license_number: dLicense.trim().toUpperCase(),
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Driver added");
      setDriverOpen(false);
      setDName(""); setDMobile(""); setDLicense("");
      qc.invalidateQueries({ queryKey: ["drivers"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const addVehicle = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const num = vNumber.trim().toUpperCase();
      if (!num || !VEHICLE_NUMBER_REGEX.test(num)) throw new Error("Enter a valid vehicle registration number (4–20 characters).");
      const cap = parsePositiveInteger(vCap);
      if (cap === null || cap > 120) throw new Error("Seating capacity must be a whole number between 1 and 120.");
      const { error } = await supabase.from("vehicles").insert({
        school_id: profile.school_id,
        vehicle_number: num,
        vehicle_type: vType,
        seating_capacity: cap,
        driver_id: vDriverId || null,
        insurance_expiry: vInsExp || null,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Vehicle added");
      setVehOpen(false);
      setVNumber("");
      qc.invalidateQueries({ queryKey: ["vehicles"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const addRoute = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error("Missing school context");
      const nameErr = validateRequiredText(rName, "Route Name", 2, 100);
      if (nameErr) throw new Error(nameErr);
      const startErr = validateRequiredText(rStart, "Starting Point", 2, 100);
      if (startErr) throw new Error(startErr);
      const fee = rFee.trim() === "" ? 0 : parseNonNegativeNumber(rFee);
      if (fee === null) throw new Error("Monthly Fee must be 0 or greater.");
      const { error } = await supabase.from("transport_routes").insert({
        school_id: profile.school_id,
        route_name: rName.trim(),
        starting_point: rStart.trim(),
        ending_point: rEnd.trim(),
        monthly_fee: fee,
        vehicle_id: rVehicleId || null,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Route added");
      setRouteOpen(false);
      setRName(""); setRStart("");
      qc.invalidateQueries({ queryKey: ["transport-routes"] });
      qc.invalidateQueries({ queryKey: ["transport-routes-active"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const assignStudent = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id || !aStudentId || !aRouteId) throw new Error("Select student and route");
      const route = routes?.find((r) => r.id === aRouteId);
      if (!route) throw new Error("Route not found");
      const { data: newTa, error } = await supabase
        .from("transport_assignments")
        .insert({
          school_id: profile.school_id,
          student_id: aStudentId,
          route_id: aRouteId,
          vehicle_id: route.vehicle_id,
          billing_frequency: aFreq,
          monthly_fee: route.monthly_fee,
          start_date: todayIST(),
          status: "active",
          created_by: user?.id,
        })
        .select("id")
        .single();
      if (error) throw error;
      await supabase.from("students").update({ transport_required: true }).eq("id", aStudentId);
      if (newTa?.id) {
        await ensureCurrentMonthVanFee({
          schoolId: profile.school_id,
          studentId: aStudentId,
          transportAssignmentId: newTa.id,
          routeId: aRouteId,
          frequency: aFreq,
          monthlyFee: Number(route.monthly_fee),
          userId: user?.id,
        });
      }
    },
    onSuccess: () => {
      toast.success("Student assigned to transport route");
      setAssignOpen(false);
      invalidateAllStudentData(qc);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Assignment failed"),
  });

  if (isLoading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Van & Transport Management"
        description="Manage school vehicles, drivers, routes, seating capacity, and student transport assignments."
        actions={
          canManage && (
            <>
              <Button variant="outline" onClick={() => setDriverOpen(true)}><Plus className="h-4 w-4" />Add Driver</Button>
              <Button variant="outline" onClick={() => setVehOpen(true)}><Plus className="h-4 w-4" />Add Vehicle</Button>
              <Button variant="outline" onClick={() => setRouteOpen(true)}><Plus className="h-4 w-4" />Add Route</Button>
              <Button onClick={() => setAssignOpen(true)}><Bus className="h-4 w-4" />Assign Student</Button>
            </>
          )
        }
      />

      <Tabs defaultValue="assignments">
        <TabsList>
          <TabsTrigger value="assignments">Student Assignments</TabsTrigger>
          <TabsTrigger value="routes">Routes</TabsTrigger>
          <TabsTrigger value="vehicles">Vehicles</TabsTrigger>
          <TabsTrigger value="drivers">Drivers</TabsTrigger>
        </TabsList>

        <TabsContent value="assignments">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Route</TableHead><TableHead>Vehicle</TableHead><TableHead>Frequency</TableHead><TableHead>Monthly Fee</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {(assignments ?? []).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.students?.first_name} {a.students?.last_name} ({a.students?.admission_number})</TableCell>
                    <TableCell>{a.transport_routes?.route_name}</TableCell>
                    <TableCell>{a.vehicles?.vehicle_number || "-"}</TableCell>
                    <TableCell className="capitalize">{a.billing_frequency}</TableCell>
                    <TableCell className="font-semibold">{formatINR(a.monthly_fee)}</TableCell>
                    <TableCell><Badge variant={a.status === "active" ? "success" : "secondary"}>{a.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="routes">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Route Name</TableHead><TableHead>From → To</TableHead><TableHead>Vehicle</TableHead><TableHead>Monthly Fee</TableHead></TableRow></TableHeader>
              <TableBody>
                {(routes ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.route_name}</TableCell>
                    <TableCell>{r.starting_point} → {r.ending_point}</TableCell>
                    <TableCell>{r.vehicles?.vehicle_number || "Unassigned"}</TableCell>
                    <TableCell className="font-semibold">{formatINR(r.monthly_fee)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="vehicles">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Vehicle #</TableHead><TableHead>Type</TableHead><TableHead>Capacity</TableHead><TableHead>Driver</TableHead><TableHead>Insurance Exp</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {(vehicles ?? []).map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-mono font-medium">{v.vehicle_number}</TableCell>
                    <TableCell>{v.vehicle_type}</TableCell>
                    <TableCell>{v.seating_capacity} seats</TableCell>
                    <TableCell>{v.drivers?.full_name || "Unassigned"}</TableCell>
                    <TableCell>{formatDateIST(v.insurance_expiry)}</TableCell>
                    <TableCell><Badge variant={v.status === "active" ? "success" : "warning"}>{v.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="drivers">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Mobile</TableHead><TableHead>License #</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {(drivers ?? []).map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">{d.full_name}</TableCell>
                    <TableCell>{d.mobile}</TableCell>
                    <TableCell className="font-mono text-xs">{d.license_number}</TableCell>
                    <TableCell><Badge variant="success">{d.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      <Dialog open={driverOpen} onOpenChange={setDriverOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Driver</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Full Name *</Label><Input required value={dName} onChange={(e) => setDName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Mobile *</Label><PhoneInput required value={dMobile} onValueChange={setDMobile} /></div>
            <div className="space-y-1"><Label>License Number *</Label><Input required value={dLicense} onChange={(e) => setDLicense(e.target.value)} /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setDriverOpen(false)}>Cancel</Button><Button onClick={() => addDriver.mutate()}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={vehOpen} onOpenChange={setVehOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Vehicle</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Vehicle Number</Label><Input value={vNumber} onChange={(e) => setVNumber(e.target.value)} placeholder="TN-01-AB-1234" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Type</Label><Input value={vType} onChange={(e) => setVType(e.target.value)} /></div>
              <div className="space-y-1"><Label>Seating Capacity</Label><Input type="number" value={vCap} onChange={(e) => setVCap(e.target.value)} /></div>
            </div>
            <div className="space-y-1">
              <Label>Driver</Label>
              <Select value={vDriverId} onValueChange={setVDriverId}>
                <SelectTrigger><SelectValue placeholder="Optional" /></SelectTrigger>
                <SelectContent>{(drivers ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.full_name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Insurance Expiry</Label><Input type="date" value={vInsExp} onChange={(e) => setVInsExp(e.target.value)} /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setVehOpen(false)}>Cancel</Button><Button onClick={() => addVehicle.mutate()}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={routeOpen} onOpenChange={setRouteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Transport Route</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Route Name</Label><Input value={rName} onChange={(e) => setRName(e.target.value)} placeholder="Anna Nagar" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Starting Point</Label><Input value={rStart} onChange={(e) => setRStart(e.target.value)} /></div>
              <div className="space-y-1"><Label>Ending Point</Label><Input value={rEnd} onChange={(e) => setREnd(e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Monthly Fee (₹)</Label><Input type="number" value={rFee} onChange={(e) => setRFee(e.target.value)} /></div>
              <div className="space-y-1">
                <Label>Vehicle</Label>
                <Select value={rVehicleId} onValueChange={setRVehicleId}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>{(vehicles ?? []).map((v) => <SelectItem key={v.id} value={v.id}>{v.vehicle_number}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setRouteOpen(false)}>Cancel</Button><Button onClick={() => addRoute.mutate()}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Assign Student to Route</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Student</Label>
              <StudentCombobox
                students={students ?? []}
                value={aStudentId}
                onValueChange={setAStudentId}
                placeholder="Search student by name or admission #..."
              />
            </div>
            <div className="space-y-1">
              <Label>Route</Label>
              <Select value={aRouteId} onValueChange={setARouteId}>
                <SelectTrigger><SelectValue placeholder="Select route" /></SelectTrigger>
                <SelectContent>{(routes ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.route_name} ({formatINR(r.monthly_fee)}/mo)</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Billing Frequency</Label>
              <Select value={aFreq} onValueChange={(v) => setAFreq(v as typeof aFreq)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="quarterly">Quarterly</SelectItem>
                  <SelectItem value="annual">Annual</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button><Button onClick={() => assignStudent.mutate()}>Assign</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
