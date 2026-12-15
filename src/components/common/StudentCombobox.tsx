import React, { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Search, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface StudentOption {
  id: string;
  admission_number?: string | null;
  first_name: string;
  last_name: string;
  classes?: { name?: string | null } | null;
}

interface StudentComboboxProps {
  students: StudentOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function StudentCombobox({
  students,
  value,
  onValueChange,
  placeholder = "Search and select student...",
  disabled = false,
  className,
}: StudentComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = useMemo(
    () => students.find((s) => s.id === value) ?? null,
    [students, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => {
      const fullName = `${s.first_name} ${s.last_name}`.toLowerCase();
      const adm = (s.admission_number ?? "").toLowerCase();
      const cls = (s.classes?.name ?? "").toLowerCase();
      return fullName.includes(q) || adm.includes(q) || cls.includes(q);
    });
  }, [students, query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("w-full justify-between font-normal", className)}
        >
          {selected ? (
            <span className="truncate flex items-center gap-2">
              <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="truncate">
                {selected.first_name} {selected.last_name}
              </span>
              {selected.admission_number && (
                <span className="text-xs text-muted-foreground font-mono">
                  ({selected.admission_number})
                </span>
              )}
              {selected.classes?.name && (
                <span className="text-xs text-muted-foreground">
                  • {selected.classes.name}
                </span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground truncate">{placeholder}</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[280px] p-0" align="start">
        <div className="flex items-center border-b border-border px-3 py-2">
          <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            placeholder="Type name, admission #, or class..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 border-0 p-0 shadow-none focus-visible:ring-0"
            autoFocus
          />
        </div>
        <div className="max-h-60 overflow-y-auto p-1">
          {filtered.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              No matching students found.
            </div>
          ) : (
            filtered.map((s) => {
              const isSelected = s.id === value;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onValueChange(s.id);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground",
                    isSelected && "bg-accent/60 font-medium"
                  )}
                >
                  <Check
                    className={cn(
                      "h-4 w-4 shrink-0 text-primary",
                      isSelected ? "opacity-100" : "opacity-0"
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">
                      {s.first_name} {s.last_name}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {s.admission_number ? `#${s.admission_number}` : ""}
                      {s.admission_number && s.classes?.name ? " • " : ""}
                      {s.classes?.name ?? ""}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
