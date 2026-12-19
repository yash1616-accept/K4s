import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * React Bits-style atmospheric Aurora + precision dot-grid background.
 * Uses pure CSS radial layers so it runs smoothly in every browser and jsdom.
 */
export function AuroraBackdrop({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-background bg-monument-radial", className)}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="aurora-blob aurora-blob-1" />
        <div className="aurora-blob aurora-blob-2" />
        <div className="bg-dot-grid absolute inset-0 opacity-45 dark:opacity-35" />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/**
 * React Bits-style interactive SpotlightCard tracking cursor coordinates
 * with a crisp Monument ember edge glow and optional HUD corner ticks.
 */
export function SpotlightCard({
  className,
  spotlightColor = "rgba(248, 94, 52, 0.16)",
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { spotlightColor?: string }) {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState({ x: 0, y: 0, opacity: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      opacity: 1,
    });
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setPos((prev) => ({ ...prev, opacity: 0 }))}
      className={cn(
        "relative overflow-hidden rounded-xl border bg-card/95 text-card-foreground shadow-sm backdrop-blur-sm transition-all duration-200 hover:border-primary/40 hover:shadow-md",
        className
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity: pos.opacity,
          background: `radial-gradient(380px circle at ${pos.x}px ${pos.y}px, ${spotlightColor}, transparent 75%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/**
 * React Bits-style ShinyText effect for headings and enterprise badges.
 */
export function ShinyText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span className={cn("shiny-text inline-block", className)}>{text}</span>
  );
}

/**
 * Staggered entrance wrapper for enterprise dashboard cards and sections.
 */
export function BlurFade({
  children,
  delayMs = 0,
  className,
}: {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("animate-blur-fade", className)}
      style={delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
    >
      {children}
    </div>
  );
}

/**
 * Smooth numeric tween for live telemetry & KPI numbers.
 */
export function CountUpValue({
  value,
  durationMs = 450,
}: {
  value: number;
  durationMs?: number;
}) {
  const [display, setDisplay] = React.useState(value);
  const prevRef = React.useRef(value);

  React.useEffect(() => {
    const startVal = prevRef.current;
    if (startVal === value) {
      setDisplay(value);
      return;
    }
    if (typeof window === "undefined" || typeof requestAnimationFrame === "undefined") {
      setDisplay(value);
      prevRef.current = value;
      return;
    }
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startVal + (value - startVal) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = value;
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return <>{display}</>;
}

/**
 * Futuristic HUD status indicator pill used across the Landing Page and Console.
 */
export function TelemetryPill({
  label,
  value,
  tone = "ember",
  className,
}: {
  label: string;
  value: string;
  tone?: "ember" | "emerald" | "neutral";
  className?: string;
}) {
  const dotClass =
    tone === "emerald"
      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
      : tone === "neutral"
      ? "bg-muted-foreground"
      : "bg-primary shadow-[0_0_8px_rgba(248,94,52,0.85)]";

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/85 px-3 py-1 font-mono text-[11px] tracking-wider backdrop-blur-md",
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full animate-scan-pulse", dotClass)} />
      <span className="uppercase text-muted-foreground">{label}</span>
      <span className="font-semibold text-foreground">{value}</span>
    </div>
  );
}
