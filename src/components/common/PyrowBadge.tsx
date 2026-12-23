import React from "react";
import { cn } from "@/lib/utils";

export function PyrowBadge({
  prefix = "A",
  suffix = "Product",
  size = 16,
  className = "",
}: {
  prefix?: string;
  suffix?: string;
  size?: number;
  className?: string;
}) {
  return (
    <a
      href="https://pyrow.in"
      target="_blank"
      rel="noopener noreferrer"
      title="Visit Pyrow — pyrow.in"
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] tracking-wide text-muted-foreground/85 hover:text-foreground transition-colors group",
        className
      )}
    >
      {prefix && <span>{prefix}</span>}
      <span className="inline-flex items-center gap-1.5 group-hover:opacity-90 transition-opacity">
        <img
          src="/pyrow-icon.png"
          alt="Pyrow icon"
          width={size}
          height={size}
          style={{ width: size, height: size }}
          className="rounded-[4px] object-contain shrink-0"
        />
        <img
          src="/pyrow-logo.png"
          alt="PYROW"
          style={{ height: Math.max(10, Math.round(size * 0.72)), width: "auto" }}
          className="object-contain shrink-0"
        />
      </span>
      {suffix && <span>{suffix}</span>}
    </a>
  );
}
