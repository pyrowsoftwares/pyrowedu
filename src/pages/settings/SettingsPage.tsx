import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save, Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  isValidEmail,
  isValidPhone,
  parseNonNegativeNumber,
  PREFIX_REGEX,
  validateFileUpload,
  validateRequiredText,
} from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import { uploadPrivateFile, getSignedFileUrl } from "@/services/storage";
import { PageHeader } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function SettingsPage() {
  const { school, profile, user, refreshAuth } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState(school?.name || "");
  const [phone, setPhone] = useState(school?.phone || "");
  const [email, setEmail] = useState(school?.email || "");
  const [address, setAddress] = useState(school?.address || "");
  const [city, setCity] = useState(school?.city || "");
  const [state, setState] = useState(school?.state || "");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  const [invoicePrefix, setInvoicePrefix] = useState("INV");
  const [receiptPrefix, setReceiptPrefix] = useState("REC");
  const [admissionPrefix, setAdmissionPrefix] = useState("ADM");
  const [employeePrefix, setEmployeePrefix] = useState("EMP");
  const [lateFeePerDay, setLateFeePerDay] = useState("0");
  const [autoGenVanFees, setAutoGenVanFees] = useState(true);

  const { data: schoolSettings } = useQuery({
    queryKey: ["school-settings", school?.id],
    enabled: !!school?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("school_settings")
        .select("*")
        .eq("school_id", school!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (schoolSettings) {
      setInvoicePrefix(schoolSettings.invoice_prefix || "INV");
      setReceiptPrefix(schoolSettings.receipt_prefix || "REC");
      setAdmissionPrefix(schoolSettings.admission_prefix || "ADM");
      setEmployeePrefix(schoolSettings.employee_prefix || "EMP");
      setLateFeePerDay(String(schoolSettings.default_late_fee_per_day ?? 0));
      setAutoGenVanFees(Boolean(schoolSettings.auto_generate_van_fees ?? true));
    }
  }, [schoolSettings]);

  useEffect(() => {
    if (school) {
      setName(school.name);
      setPhone(school.phone || "");
      setEmail(school.email || "");
      setAddress(school.address || "");
      setCity(school.city || "");
      setState(school.state || "");
      if (school.logo_path) {
        getSignedFileUrl("school-logos", school.logo_path).then(setLogoUrl);
      }
    }
  }, [school]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!school) return;
      const nameErr = validateRequiredText(name, "School Name", 2, 120);
      if (nameErr) throw new Error(nameErr);
      if (phone.trim() && !isValidPhone(phone)) throw new Error("Enter a valid 10-digit phone number.");
      if (email.trim() && !isValidEmail(email)) throw new Error("Enter a valid school email address.");
      const { error } = await supabase
        .from("schools")
        .update({
          name: name.trim(),
          phone: phone.trim() || null,
          email: email.trim() || null,
          address: address.trim() || null,
          city: city.trim() || null,
          state: state.trim() || null,
          updated_by: user?.id,
        })
        .eq("id", school.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refreshAuth();
      toast.success("School settings updated");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });

  const saveFinanceSettingsMutation = useMutation({
    mutationFn: async () => {
      if (!school) return;
      const inv = invoicePrefix.trim().toUpperCase();
      const rec = receiptPrefix.trim().toUpperCase();
      const adm = admissionPrefix.trim().toUpperCase();
      const emp = employeePrefix.trim().toUpperCase();
      if (!inv || !PREFIX_REGEX.test(inv) || inv.length > 10) throw new Error("Invoice Prefix must be 1–10 letters, numbers, or hyphens.");
      if (!rec || !PREFIX_REGEX.test(rec) || rec.length > 10) throw new Error("Receipt Prefix must be 1–10 letters, numbers, or hyphens.");
      if (!adm || !PREFIX_REGEX.test(adm) || adm.length > 10) throw new Error("Admission Prefix must be 1–10 letters, numbers, or hyphens.");
      if (!emp || !PREFIX_REGEX.test(emp) || emp.length > 10) throw new Error("Employee Prefix must be 1–10 letters, numbers, or hyphens.");
      const parsedLateFee = lateFeePerDay.trim() === "" ? 0 : parseNonNegativeNumber(lateFeePerDay);
      if (parsedLateFee === null) throw new Error("Default Late Fee Per Day must be 0 or greater.");
      const { error } = await supabase
        .from("school_settings")
        .upsert(
          {
            school_id: school.id,
            invoice_prefix: inv,
            receipt_prefix: rec,
            admission_prefix: adm,
            employee_prefix: emp,
            default_late_fee_per_day: parsedLateFee,
            auto_generate_van_fees: autoGenVanFees,
            updated_by: user?.id,
          },
          { onConflict: "school_id" }
        );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["school-settings", school?.id] });
      toast.success("Finance & prefix customization saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save finance settings"),
  });

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile?.school_id) return;
    const fileErr = validateFileUpload(file, ["image/*"], 2);
    if (fileErr) {
      toast.error(fileErr);
      e.target.value = "";
      return;
    }
    try {
      const path = await uploadPrivateFile("school-logos", profile.school_id, file, "logo");
      const { error } = await supabase
        .from("schools")
        .update({ logo_path: path, updated_by: user?.id })
        .eq("id", profile.school_id);
      if (error) throw error;
      const url = await getSignedFileUrl("school-logos", path);
      setLogoUrl(url);
      await refreshAuth();
      toast.success("School logo updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Logo upload failed");
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="School Settings"
        description="Manage institution profile, logo, timezone (Asia/Kolkata), and currency (INR)."
      />

      <Card>
        <CardHeader><CardTitle className="text-base">Institution Profile</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-xl border border-border bg-muted/40 flex items-center justify-center overflow-hidden">
              {logoUrl ? <img src={logoUrl} alt="School Logo" className="h-full w-full object-contain" /> : <span className="text-xs text-muted-foreground">Logo</span>}
            </div>
            <Label className="cursor-pointer inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card hover:bg-accent text-xs font-medium">
              <Upload className="h-4 w-4" />
              Upload School Logo
              <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </Label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1"><Label>School Name *</Label><Input required value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Phone</Label><PhoneInput value={phone} onValueChange={setPhone} /></div>
            <div className="space-y-1"><Label>Email</Label><Input type="email" placeholder="info@school.edu.in" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="space-y-1"><Label>City</Label><Input value={city} onChange={(e) => setCity(e.target.value)} /></div>
            <div className="space-y-1"><Label>State</Label><Input value={state} onChange={(e) => setState(e.target.value)} /></div>
            <div className="space-y-1"><Label>Timezone / Currency</Label><Input disabled value="Asia/Kolkata • INR (₹)" /></div>
          </div>
          <div className="space-y-1"><Label>Address</Label><Input value={address} onChange={(e) => setAddress(e.target.value)} /></div>

          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
            <Save className="h-4 w-4" />
            Save Settings
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Finance, Prefixes & Billing Customization</CardTitle>
          <CardDescription>
            Customize invoice/receipt numbering prefixes, default late fee rules, and monthly van fee automation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>Invoice Prefix</Label>
              <Input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} placeholder="INV" />
            </div>
            <div className="space-y-1">
              <Label>Receipt Prefix</Label>
              <Input value={receiptPrefix} onChange={(e) => setReceiptPrefix(e.target.value)} placeholder="REC" />
            </div>
            <div className="space-y-1">
              <Label>Admission Number Prefix</Label>
              <Input value={admissionPrefix} onChange={(e) => setAdmissionPrefix(e.target.value)} placeholder="ADM" />
            </div>
            <div className="space-y-1">
              <Label>Employee ID Prefix</Label>
              <Input value={employeePrefix} onChange={(e) => setEmployeePrefix(e.target.value)} placeholder="EMP" />
            </div>
            <div className="space-y-1">
              <Label>Default Late Fee Per Day (₹)</Label>
              <Input type="number" min="0" step="0.01" value={lateFeePerDay} onChange={(e) => setLateFeePerDay(e.target.value)} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border p-3 mt-1">
              <div>
                <Label className="text-sm">Auto-Generate Monthly Van Fees</Label>
                <p className="text-xs text-muted-foreground">Automatically prepare monthly transport fee records</p>
              </div>
              <Switch checked={autoGenVanFees} onCheckedChange={setAutoGenVanFees} />
            </div>
          </div>

          <Button onClick={() => saveFinanceSettingsMutation.mutate()} disabled={saveFinanceSettingsMutation.isPending}>
            <Save className="h-4 w-4" />
            Save Finance Customization
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
