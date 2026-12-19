import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Box,
  CalendarClock,
  CheckCircle2,
  Gauge,
  GitBranch,
  Layers,
  Plus,
  Server,
  Sparkles,
} from "lucide-react";
import {
  fetchActivity,
  fetchDeployments,
  fetchEvents,
  fetchNodes,
  fetchPods,
} from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatRelativeTime } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  BlurFade,
  CountUpValue,
  SpotlightCard,
  TelemetryPill,
} from "@/components/ui/react-bits";
import { StatusBadge } from "@/components/ui/status-badge";
import { ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";

export function OverviewPage() {
  const { hasRole } = useAuth();
  const { selectedClusterId } = useCluster();
  const isAdmin = hasRole("admin");

  const nodesQuery = useQuery({
    queryKey: ["nodes", selectedClusterId],
    queryFn: () => fetchNodes(selectedClusterId),
    refetchInterval: 15000,
  });

  const deploymentsQuery = useQuery({
    queryKey: ["deployments", selectedClusterId],
    queryFn: () => fetchDeployments(selectedClusterId),
    refetchInterval: 10000,
  });

  const podsQuery = useQuery({
    queryKey: ["pods", selectedClusterId],
    queryFn: () => fetchPods(undefined, selectedClusterId),
    refetchInterval: 10000,
  });

  const eventsQuery = useQuery({
    queryKey: ["events", selectedClusterId],
    queryFn: () => fetchEvents(selectedClusterId),
    refetchInterval: 15000,
  });

  const activityQuery = useQuery({
    queryKey: ["activity", 10],
    queryFn: () => fetchActivity(10),
    enabled: isAdmin,
    refetchInterval: 15000,
  });

  const isLoading =
    nodesQuery.isLoading ||
    deploymentsQuery.isLoading ||
    podsQuery.isLoading ||
    eventsQuery.isLoading;

  const firstError =
    nodesQuery.error ||
    deploymentsQuery.error ||
    podsQuery.error ||
    eventsQuery.error;

  if (isLoading) return <PageLoadingSkeleton rows={5} />;

  if (firstError) {
    return (
      <ErrorState
        message={extractApiError(firstError, "Failed to load cluster overview")}
        onRetry={() => {
          nodesQuery.refetch();
          deploymentsQuery.refetch();
          podsQuery.refetch();
          eventsQuery.refetch();
        }}
      />
    );
  }

  const nodes = nodesQuery.data?.nodes ?? [];
  const readyNodes = nodesQuery.data?.ready ?? 0;
  const unavailableNodes = nodes.length - readyNodes;

  const deployments = deploymentsQuery.data?.deployments ?? [];
  const healthyDeployments = deployments.filter((d) => d.status === "Healthy").length;
  const unhealthyDeployments = deployments.length - healthyDeployments;
  const desiredReplicas = deployments.reduce((acc, d) => acc + d.replicas.desired, 0);
  const readyReplicas = deployments.reduce((acc, d) => acc + d.replicas.ready, 0);

  const pods = podsQuery.data?.pods ?? [];
  const runningPods = pods.filter((p) => p.status === "Running").length;
  const failedPods = pods.filter(
    (p) => p.status === "Failed" || (!p.ready && p.status !== "Succeeded")
  ).length;

  const events = eventsQuery.data?.events ?? [];
  const warningEvents = events.filter((e) => e.type === "Warning").length;

  const clusterHealthy =
    nodes.length > 0 &&
    unavailableNodes === 0 &&
    unhealthyDeployments === 0 &&
    failedPods === 0;

  return (
    <div className="space-y-6">
      {/* Cluster Health Summary */}
      <BlurFade>
        <SpotlightCard>
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold">Cluster Health Summary</p>
                <p className="text-xs text-muted-foreground">
                  Live Kubernetes control-plane & workloads status ({readyReplicas}/
                  {desiredReplicas} desired replicas ready)
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <TelemetryPill
                label="STATE"
                value={clusterHealthy ? "NOMINAL" : "DEGRADED"}
                tone={clusterHealthy ? "emerald" : "ember"}
              />
              <StatusBadge status={clusterHealthy ? "Healthy" : "Degraded"} />
              {warningEvents > 0 && <StatusBadge status="Warning" />}
              <Link
                to="/assistant"
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
              >
                <Sparkles className="h-3 w-3" />
                AI Copilot
              </Link>
            </div>
          </div>
        </SpotlightCard>
      </BlurFade>

      {/* Operator Quick Launchpad */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/applications"
          className="group flex items-center justify-between rounded-xl border border-border/80 bg-card/75 px-4 py-3 text-xs transition-all hover:border-primary/50 hover:bg-primary/10"
        >
          <div className="flex items-center gap-2.5">
            <Layers className="h-4 w-4 text-primary" />
            <div>
              <p className="font-semibold">Deploy & Scale Apps</p>
              <p className="text-[11px] text-muted-foreground">Rollouts & revisions</p>
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </Link>

        {hasRole("admin") ? (
          <Link
            to="/cluster?connect=1"
            className="group flex items-center justify-between rounded-xl border border-border/80 bg-card/75 px-4 py-3 text-xs transition-all hover:border-primary/50 hover:bg-primary/10"
          >
            <div className="flex items-center gap-2.5">
              <Plus className="h-4 w-4 text-primary" />
              <div>
                <p className="font-semibold">Connect Cluster</p>
                <p className="text-[11px] text-muted-foreground">Issue kde_ agent token</p>
              </div>
            </div>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>
        ) : (
          <Link
            to="/cluster"
            className="group flex items-center justify-between rounded-xl border border-border/80 bg-card/75 px-4 py-3 text-xs transition-all hover:border-primary/50 hover:bg-primary/10"
          >
            <div className="flex items-center gap-2.5">
              <Server className="h-4 w-4 text-primary" />
              <div>
                <p className="font-semibold">Inspect Nodes</p>
                <p className="text-[11px] text-muted-foreground">Capacity & health</p>
              </div>
            </div>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>
        )}

        <Link
          to="/monitoring"
          className="group flex items-center justify-between rounded-xl border border-border/80 bg-card/75 px-4 py-3 text-xs transition-all hover:border-primary/50 hover:bg-primary/10"
        >
          <div className="flex items-center gap-2.5">
            <Gauge className="h-4 w-4 text-primary" />
            <div>
              <p className="font-semibold">Live Telemetry</p>
              <p className="text-[11px] text-muted-foreground">CPU, RAM & quotas</p>
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </Link>

        <Link
          to="/gitops"
          className="group flex items-center justify-between rounded-xl border border-border/80 bg-card/75 px-4 py-3 text-xs transition-all hover:border-primary/50 hover:bg-primary/10"
        >
          <div className="flex items-center gap-2.5">
            <GitBranch className="h-4 w-4 text-primary" />
            <div>
              <p className="font-semibold">GitOps Sync</p>
              <p className="text-[11px] text-muted-foreground">Argo CD & guardrails</p>
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </Link>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BlurFade delayMs={40}>
          <Link to="/cluster" className="block h-full">
            <SpotlightCard className="h-full p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Kubernetes Nodes</span>
                <Server className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold">
                <CountUpValue value={nodes.length} />
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {readyNodes} ready · {unavailableNodes} unavailable
              </p>
            </SpotlightCard>
          </Link>
        </BlurFade>

        <BlurFade delayMs={80}>
          <Link to="/applications" className="block h-full">
            <SpotlightCard className="h-full p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Deployments</span>
                <Layers className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold">
                <CountUpValue value={deployments.length} />
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {healthyDeployments} healthy · {unhealthyDeployments} unhealthy
              </p>
            </SpotlightCard>
          </Link>
        </BlurFade>

        <BlurFade delayMs={120}>
          <Link to="/pods" className="block h-full">
            <SpotlightCard className="h-full p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Pods</span>
                <Box className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold">
                <CountUpValue value={pods.length} />
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {runningPods} running · {failedPods} unready/failed
              </p>
            </SpotlightCard>
          </Link>
        </BlurFade>

        <BlurFade delayMs={160}>
          <SpotlightCard className="h-full p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Desired / Ready Replicas</span>
              <Activity className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold">
              <CountUpValue value={readyReplicas} /> /{" "}
              <CountUpValue value={desiredReplicas} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {warningEvents} warning event{warningEvents === 1 ? "" : "s"}
            </p>
          </SpotlightCard>
        </BlurFade>
      </div>

      {/* Recent Events & Admin Activity */}
      <div className={`grid gap-6 ${isAdmin ? "lg:grid-cols-2" : ""}`}>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <CalendarClock className="h-4 w-4 text-primary" />
                Recent Kubernetes Events
              </CardTitle>
              <CardDescription>Latest events in the workloads namespace</CardDescription>
            </div>
            <Link to="/events" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {events.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No recent Kubernetes events.
              </p>
            ) : (
              <div className="divide-y">
                {events.slice(0, 6).map((evt, idx) => (
                  <div
                    key={`${evt.resource.name}-${evt.reason}-${idx}`}
                    className="flex items-start justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={evt.type} />
                        <span className="font-medium">{evt.reason}</span>
                        <span className="truncate font-mono text-muted-foreground">
                          {evt.resource.kind}/{evt.resource.name}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-muted-foreground">{evt.message}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatRelativeTime(evt.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {isAdmin && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Activity className="h-4 w-4 text-primary" />
                  Recent Activity Logs
                </CardTitle>
                <CardDescription>Administrative audit trail</CardDescription>
              </div>
              <Link
                to="/activity"
                className="text-xs font-medium text-primary hover:underline"
              >
                View all
              </Link>
            </CardHeader>
            <CardContent>
              {activityQuery.isLoading ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Loading activity...
                </p>
              ) : (activityQuery.data?.activities ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No recorded activity yet.
                </p>
              ) : (
                <div className="divide-y">
                  {(activityQuery.data?.activities ?? []).slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={item.status} />
                          <span className="font-mono font-medium">{item.action}</span>
                          <span className="truncate text-muted-foreground">
                            {item.resource}
                          </span>
                        </div>
                        <p className="text-muted-foreground">
                          by <span className="font-medium text-foreground">{item.username}</span>
                          {item.details ? ` — ${item.details}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
