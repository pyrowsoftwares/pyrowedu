import React from "react";
import { PyrowLogo } from "@/components/common/PyrowLogo";

export function FullScreenLoader({
  message = "Preparing your workspace",
  subtitle = "Smart School Management, Simplified.",
}: {
  message?: string;
  subtitle?: string;
}) {
  const cleanMessage = message.replace(/\.+$/, "");

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background text-foreground px-4 select-none overflow-hidden"
      role="status"
      aria-live="polite"
      aria-label={cleanMessage}
    >
      {/* Subtle architectural dot grid & ambient halo */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0 opacity-[0.035] dark:opacity-[0.06]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)",
            backgroundSize: "28px 28px",
          }}
        />
        <div className="absolute left-1/2 top-1/2 h-[480px] w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-[100px] animate-[brand-loader-breathe_3.2s_ease-in-out_infinite] motion-reduce:animate-none" />
      </div>

      {/* Main lockup */}
      <div className="relative flex flex-col items-center animate-[brand-loader-rise_0.45s_cubic-bezier(0.22,1,0.36,1)_both] motion-reduce:animate-none">
        {/* Dual-ring crest emblem */}
        <div className="relative flex h-32 w-32 items-center justify-center">
          {/* Outer slow pulse ring */}
          <div className="absolute inset-0 rounded-full border border-primary/10 animate-[brand-loader-ping_2.4s_cubic-bezier(0.22,1,0.36,1)_infinite] motion-reduce:animate-none" />

          {/* Primary clockwise arc */}
          <div className="absolute inset-1.5 rounded-full border-[2.5px] border-primary/15 border-t-primary border-r-primary/60 animate-[spin_1.35s_cubic-bezier(0.45,0.05,0.55,0.95)_infinite] motion-reduce:animate-none" />

          {/* Inner counter-rotating hairline arc */}
          <div className="absolute inset-3.5 rounded-full border border-dashed border-primary/25 animate-[brand-loader-counter-spin_6s_linear_infinite] motion-reduce:animate-none" />

          {/* Crest medallion with subtle glass shimmer */}
          <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-card shadow-[0_12px_32px_-8px_rgba(0,0,0,0.18)] ring-1 ring-border/70 overflow-hidden">
            <div className="relative z-10 flex items-center justify-center">
              <PyrowLogo size={46} showWordmark={false} />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 -translate-x-full bg-gradient-to-r from-transparent via-white/45 to-transparent animate-[brand-loader-shimmer_2.6s_ease-in-out_infinite] motion-reduce:animate-none"
            />
          </div>
        </div>

        {/* PyrowEdu Pro wordmark */}
        <div className="mt-6 text-center">
          <h1 className="text-xl font-bold tracking-[0.06em] text-foreground">
            PyrowEdu Pro
          </h1>
          <p className="mt-1 text-xs font-medium tracking-[0.02em] text-muted-foreground">
            {subtitle}
          </p>
        </div>

        {/* Sleek indeterminate progress bar */}
        <div className="mt-6 h-[3px] w-48 overflow-hidden rounded-full bg-muted/80 ring-1 ring-border/40">
          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-primary/40 via-primary to-primary/40 animate-[brand-loader-slide_1.45s_cubic-bezier(0.65,0,0.35,1)_infinite] motion-reduce:animate-none" />
        </div>

        {/* Status message with animated dots */}
        <p className="mt-3.5 flex items-center gap-0.5 text-xs font-medium text-muted-foreground">
          <span>{cleanMessage}</span>
          <span className="inline-flex w-4 justify-start" aria-hidden="true">
            <span className="animate-[brand-loader-dot_1.4s_ease-in-out_0s_infinite]">.</span>
            <span className="animate-[brand-loader-dot_1.4s_ease-in-out_0.2s_infinite]">.</span>
            <span className="animate-[brand-loader-dot_1.4s_ease-in-out_0.4s_infinite]">.</span>
          </span>
        </p>
      </div>
    </div>
  );
}
