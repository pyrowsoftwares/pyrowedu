import React from "react";

export function PyrowLogo({
  size = 36,
  showWordmark = true,
  subtitle,
}: {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
}) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-label="PyrowEdu Pro Logo"
      >
        <defs>
          <linearGradient id="pyrowGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#5B21B6" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="11" fill="url(#pyrowGrad)" />
        {/* Stylized Graduation Cap + Flame/Book */}
        <path
          d="M20 9L8 15L20 21L32 15L20 9Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
        <path
          d="M12.5 18.5V25.2C12.5 27.6 15.8 29.8 20 29.8C24.2 29.8 27.5 27.6 27.5 25.2V18.5L20 22.3L12.5 18.5Z"
          fill="#EDE9FE"
          fillOpacity="0.9"
        />
        <circle cx="31" cy="24.5" r="2" fill="#C4B5FD" />
        <path d="M31 16V23" stroke="#EDE9FE" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold tracking-tight text-foreground truncate">
              PyrowEdu
            </span>
            <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-primary/15 text-primary">
              Pro
            </span>
          </div>
          {subtitle && (
            <p className="text-[11px] text-muted-foreground truncate max-w-[155px]">
              {subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
