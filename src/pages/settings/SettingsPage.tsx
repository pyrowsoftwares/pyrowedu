import React, { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save, Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { uploadPrivateFile, getSignedFileUrl } from "@/services/storage";
import { PageHeader } from "@/components/common/PagePrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function SettingsPage() {
  const { school, profile, user, refreshAuth } = useAuth();
  const [name, setName] = useState(school?.name || "");
  const [phone, setPhone] = useState(school?.phone || "");
  const [email, setEmail] = useState(school?.email || "");
  const [address, setAddress] = useState(school?.address || "");
  const [city, setCity] = useState(school?.city || "");
  const [state, setState] = useState(school?.state || "");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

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

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile?.school_id) return;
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
            <div className="space-y-1"><Label>School Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div className="space-y-1"><Label>Email</Label><Input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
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
    </div>
  );
}
