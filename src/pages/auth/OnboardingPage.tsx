import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Building2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { CODE_REGEX, isValidPhone, validateRequiredText } from "@/lib/validation";
import { useAuth } from "@/contexts/AuthContext";
import { PyrowLogo } from "@/components/common/PyrowLogo";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function OnboardingPage() {
  const navigate = useNavigate();
  const { refreshAuth, profile, signOut } = useAuth();
  const [schoolName, setSchoolName] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (profile?.school_id) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameErr = validateRequiredText(schoolName, "School Name", 2, 120);
    if (nameErr) return toast.error(nameErr);
    const trimmedCode = schoolCode.trim().toUpperCase();
    if (!trimmedCode || trimmedCode.length < 2 || trimmedCode.length > 20 || !CODE_REGEX.test(trimmedCode)) {
      return toast.error("School Code must be 2–20 letters, numbers, hyphens, or underscores.");
    }
    if (phone.trim() && !isValidPhone(phone)) {
      return toast.error("Enter a valid 10-digit contact phone number.");
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc("bootstrap_school_admin", {
        p_school_name: schoolName.trim(),
        p_school_code: trimmedCode,
        p_phone: phone.trim() || null,
        p_city: city.trim() || null,
      });
      if (error) throw error;
      await refreshAuth();
      toast.success("School created with LKG–Class 12, sections, and fee categories!");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to initialize school");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="mb-6">
        <PyrowLogo size={40} subtitle="Smart School Management, Simplified." />
      </div>
      <Card className="w-full max-w-lg rounded-2xl shadow-lg">
        <CardHeader>
          <div className="h-10 w-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center mb-2">
            <Building2 className="h-5 w-5" />
          </div>
          <CardTitle>Set Up Your School</CardTitle>
          <CardDescription>
            Complete your institution details to initialize your PyrowEdu Pro workspace.
            Default classes (LKG–Class 12), sections, departments, and fee categories will be
            provisioned automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateSchool} className="space-y-4">
            <div className="space-y-1.5">
              <Label>School Name *</Label>
              <Input
                required
                placeholder="e.g., Pyrow School"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>School Code *</Label>
                <Input
                  required
                  placeholder="e.g., PYROW"
                  value={schoolCode}
                  onChange={(e) => setSchoolCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Contact Phone</Label>
                <PhoneInput value={phone} onValueChange={setPhone} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>City</Label>
              <Input
                placeholder="e.g., Chennai"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between pt-2">
              <Button type="button" variant="ghost" onClick={signOut}>
                Sign Out
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Initialize School Workspace
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
