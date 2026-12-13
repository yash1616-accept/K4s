import { Badge } from "./badge";

const STATUS_MAP: Record<
  string,
  { variant: "success" | "warning" | "danger" | "info" | "secondary"; dot: string }
> = {
  Healthy: { variant: "success", dot: "bg-emerald-500" },
  Ready: { variant: "success", dot: "bg-emerald-500" },
  Running: { variant: "success", dot: "bg-emerald-500" },
  ACCEPTED: { variant: "success", dot: "bg-emerald-500" },
  SUCCESS: { variant: "success", dot: "bg-emerald-500" },
  Active: { variant: "success", dot: "bg-emerald-500" },
  Normal: { variant: "info", dot: "bg-sky-500" },
  Progressing: { variant: "info", dot: "bg-sky-500" },
  Pending: { variant: "warning", dot: "bg-amber-500" },
  Waiting: { variant: "warning", dot: "bg-amber-500" },
  Warning: { variant: "warning", dot: "bg-amber-500" },
  Degraded: { variant: "danger", dot: "bg-red-500" },
  NotReady: { variant: "danger", dot: "bg-red-500" },
  Failed: { variant: "danger", dot: "bg-red-500" },
  FAILED: { variant: "danger", dot: "bg-red-500" },
  Terminated: { variant: "secondary", dot: "bg-slate-400" },
  Stopped: { variant: "secondary", dot: "bg-slate-400" },
  Inactive: { variant: "secondary", dot: "bg-slate-400" },
};

export function StatusBadge({ status }: { status: string }) {
  const mapped = STATUS_MAP[status] ?? {
    variant: "secondary" as const,
    dot: "bg-slate-400",
  };
  return (
    <Badge variant={mapped.variant}>
      <span className={`h-1.5 w-1.5 rounded-full ${mapped.dot}`} aria-hidden="true" />
      {status}
    </Badge>
  );
}
