import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  Box,
  CalendarClock,
  CheckCircle2,
  Layers,
  Server,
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
      <Card>
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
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
          <div className="flex items-center gap-2">
            <StatusBadge status={clusterHealthy ? "Healthy" : "Degraded"} />
            {warningEvents > 0 && (
              <StatusBadge status="Warning" />
            )}
          </div>
        </CardContent>
      </Card>

      {/* Summary Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/cluster" className="block">
          <Card className="transition-colors hover:border-primary/40">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Kubernetes Nodes</span>
                <Server className="h-4 w-4" />
              </div>
              <p className="mt-2 text-2xl font-semibold">{nodes.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {readyNodes} ready · {unavailableNodes} unavailable
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link to="/applications" className="block">
          <Card className="transition-colors hover:border-primary/40">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Deployments</span>
                <Layers className="h-4 w-4" />
              </div>
              <p className="mt-2 text-2xl font-semibold">{deployments.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {healthyDeployments} healthy · {unhealthyDeployments} unhealthy
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link to="/pods" className="block">
          <Card className="transition-colors hover:border-primary/40">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Pods</span>
                <Box className="h-4 w-4" />
              </div>
              <p className="mt-2 text-2xl font-semibold">{pods.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {runningPods} running · {failedPods} unready/failed
              </p>
            </CardContent>
          </Card>
        </Link>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Desired / Ready Replicas</span>
              <Activity className="h-4 w-4" />
            </div>
            <p className="mt-2 text-2xl font-semibold">
              {readyReplicas} / {desiredReplicas}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {warningEvents} warning event{warningEvents === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>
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
                      <div className="flex items-center gap-2">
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
                        <div className="flex items-center gap-2">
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
