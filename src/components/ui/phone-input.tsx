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

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const nextDigits = extractPhone10Digits(e.target.value);
      onValueChange?.(nextDigits ? `+91 ${nextDigits}` : "");
    };

    return (
      <div
        className={cn(
          "flex h-9 w-full items-center rounded-lg border border-border bg-card dark:bg-input shadow-sm transition-colors focus-within:ring-2 focus-within:ring-ring",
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
          disabled={disabled}
          value={digits}
          onChange={handleChange}
          placeholder={placeholder}
          className="h-full w-full bg-transparent px-3 py-1 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none disabled:cursor-not-allowed"
          {...props}
        />
      </div>
    );
  }
);
PhoneInput.displayName = "PhoneInput";

export { PhoneInput };
