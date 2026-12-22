import * as React from "react";
import { cn } from "@/lib/utils";
import { extractPhone10Digits } from "@/lib/validation";

export interface PhoneInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> {
  value?: string;
  onValueChange?: (formatted: string) => void;
}

const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ className, value = "", onValueChange, placeholder = "9876543210", disabled, ...props }, ref) => {
    const digits = extractPhone10Digits(value);
    const hasInvalidStart = digits.length > 0 && !/^[6-9]/.test(digits);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      // Strictly keep only the exact digits the user types (max 10) — never mutate or strip "91" while typing
      const nextDigits = e.target.value.replace(/\D/g, "").slice(0, 10);
      onValueChange?.(nextDigits ? `+91 ${nextDigits}` : "");
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
      e.preventDefault();
      const pasted = e.clipboardData.getData("text");
      const nextDigits = extractPhone10Digits(pasted);
      onValueChange?.(nextDigits ? `+91 ${nextDigits}` : "");
    };

    return (
      <div className="space-y-1">
        <div
          className={cn(
            "flex h-9 w-full items-center rounded-lg border border-border bg-card dark:bg-input shadow-sm transition-colors focus-within:ring-2 focus-within:ring-ring",
            hasInvalidStart && "border-destructive focus-within:ring-destructive/40",
            disabled && "cursor-not-allowed opacity-50",
            className
          )}
        >
          <span className="flex h-full items-center border-r border-border px-2.5 text-xs font-medium text-muted-foreground select-none">
            +91
          </span>
          <input
            ref={ref}
            type="tel"
            inputMode="numeric"
            maxLength={10}
            pattern="[6-9][0-9]{9}"
            disabled={disabled}
            value={digits}
            onChange={handleChange}
            onPaste={handlePaste}
            placeholder={placeholder}
            className="h-full w-full bg-transparent px-3 py-1 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none disabled:cursor-not-allowed"
            {...props}
          />
        </div>
        {hasInvalidStart && (
          <p className="text-[11px] text-destructive">
            Mobile number must start with 6, 7, 8, or 9.
          </p>
        )}
      </div>
    );
  }
);
PhoneInput.displayName = "PhoneInput";

export { PhoneInput };
