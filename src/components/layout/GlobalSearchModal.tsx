import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, GraduationCap, Users, Receipt, Bus, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatINR } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface SearchResults {
  students: Array<{ id: string; admission_number: string; first_name: string; last_name: string }>;
  staff: Array<{ id: string; employee_code: string; full_name: string; designation: string }>;
  invoices: Array<{ id: string; invoice_number: string; total_amount: number; status: string }>;
  vehicles: Array<{ id: string; vehicle_number: string; vehicle_type: string }>;
}

export function GlobalSearchModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResults>({
    students: [],
    staff: [],
    invoices: [],
    vehicles: [],
  });

  useEffect(() => {
    if (!open) {
      setQuery("");
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setResults({ students: [], staff: [], invoices: [], vehicles: [] });
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const [stRes, sfRes, invRes, vehRes] = await Promise.all([
          supabase
            .from("students")
            .select("id, admission_number, first_name, last_name")
            .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,admission_number.ilike.%${q}%`)
            .limit(5),
          supabase
            .from("staff")
            .select("id, employee_code, full_name, designation")
            .or(`full_name.ilike.%${q}%,employee_code.ilike.%${q}%`)
            .limit(5),
          supabase
            .from("invoices")
            .select("id, invoice_number, total_amount, status")
            .ilike("invoice_number", `%${q}%`)
            .limit(5),
          supabase
            .from("vehicles")
            .select("id, vehicle_number, vehicle_type")
            .ilike("vehicle_number", `%${q}%`)
            .limit(5),
        ]);

        setResults({
          students: stRes.data ?? [],
          staff: sfRes.data ?? [],
          invoices: invRes.data ?? [],
          vehicles: vehRes.data ?? [],
        });
      } catch {
        setError("Unable to search records right now.");
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query, open]);

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  const hasAny =
    results.students.length > 0 ||
    results.staff.length > 0 ||
    results.invoices.length > 0 ||
    results.vehicles.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0 overflow-hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>Global Search</DialogTitle>
        </DialogHeader>
        <div className="flex items-center border-b border-border px-4 py-3 gap-2.5">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search students, staff, invoices, vehicles..."
            className="border-0 shadow-none focus-visible:ring-0 px-0 h-8 bg-transparent"
          />
        </div>

        <div className="max-h-96 overflow-y-auto p-3 space-y-4">
          {query.trim().length < 2 ? (
            <p className="text-xs text-muted-foreground text-center py-8">
              Type at least 2 characters to search across Students, Staff, Invoices, and Vehicles.
            </p>
          ) : loading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Searching...
            </div>
          ) : error ? (
            <p className="text-xs text-destructive text-center py-8">{error}</p>
          ) : !hasAny ? (
            <p className="text-xs text-muted-foreground text-center py-8">
              No matching records found for "{query}".
            </p>
          ) : (
            <>
              {results.students.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
                    Students
                  </p>
                  {results.students.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => go("/students")}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm hover:bg-accent text-left"
                    >
                      <span className="flex items-center gap-2.5">
                        <GraduationCap className="h-4 w-4 text-primary" />
                        <span className="font-medium">{s.first_name} {s.last_name}</span>
                      </span>
                      <span className="text-xs text-muted-foreground font-mono">{s.admission_number}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.staff.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
                    Staff
                  </p>
                  {results.staff.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => go("/staff")}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm hover:bg-accent text-left"
                    >
                      <span className="flex items-center gap-2.5">
                        <Users className="h-4 w-4 text-primary" />
                        <span className="font-medium">{s.full_name}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">{s.designation}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.invoices.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
                    Invoices
                  </p>
                  {results.invoices.map((inv) => (
                    <button
                      key={inv.id}
                      onClick={() => go("/billing")}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm hover:bg-accent text-left"
                    >
                      <span className="flex items-center gap-2.5">
                        <Receipt className="h-4 w-4 text-primary" />
                        <span className="font-mono text-xs font-medium">{inv.invoice_number}</span>
                      </span>
                      <span className="text-xs font-semibold">{formatINR(inv.total_amount)}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.vehicles.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
                    Vehicles
                  </p>
                  {results.vehicles.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => go("/transport")}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm hover:bg-accent text-left"
                    >
                      <span className="flex items-center gap-2.5">
                        <Bus className="h-4 w-4 text-primary" />
                        <span className="font-mono text-xs font-medium">{v.vehicle_number}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">{v.vehicle_type}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
