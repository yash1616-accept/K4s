import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Cpu,
  ExternalLink,
  Gauge,
  HardDrive,
  RefreshCw,
  Scale,
  ServerCrash,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchMonitoringSummary } from "@/api/endpoints";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatRelativeTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";

export function MonitoringPage() {
  const { selectedClusterId } = useCluster();

  const monQuery = useQuery({
    queryKey: ["monitoring-summary", selectedClusterId],
    queryFn: () => fetchMonitoringSummary(selectedClusterId),
    refetchInterval: 15000,
  });

  if (monQuery.isLoading) return <PageLoadingSkeleton rows={5} />;
  if (monQuery.error || !monQuery.data) {
    return (
      <ErrorState
        message={extractApiError(monQuery.error, "Failed to load monitoring data")}
        onRetry={() => monQuery.refetch()}
      />
    );
  }

  const data = monQuery.data;
  const chartData = data.history.map((pt) => ({
    time: new Date(pt.collected_at).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
    latencyMs: pt.api_avg_latency_ms,
    errorPct: pt.api_error_rate_pct,
    cpuPct: pt.cpu_utilization_pct ?? undefined,
    memPct: pt.memory_utilization_pct ?? undefined,
    podsRunning: pt.pods_running,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Monitoring & Observability
          </h2>
          <p className="text-sm text-muted-foreground">
            Live Kubernetes health, Metrics Server telemetry, HPA status, and API metrics
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.prometheus.configured && (
            <Badge variant={data.prometheus.reachable ? "secondary" : "danger"}>
              Prometheus: {data.prometheus.reachable ? "Connected" : "Unreachable"}
              {data.prometheus.targets_up != null
                ? ` (${data.prometheus.targets_up} up)`
                : ""}
            </Badge>
          )}
          {data.grafana_url && (
            <Button variant="outline" size="sm" asChild>
              <a href={data.grafana_url} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                Open Grafana
              </a>
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => monQuery.refetch()}
            disabled={monQuery.isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${monQuery.isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
      </div>

      {!data.metrics_server_available && (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 px-4 py-3 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Metrics Server not detected:</span>{" "}
          Real-time CPU and memory utilization percentages require Kubernetes{" "}
          <span className="font-mono">metrics-server</span>. KubeDeploy never fabricates
          utilization values; node health, restarts, API latency, and quotas below remain
          100% live.
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>CPU Utilization</span>
              <Cpu className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-semibold">
              {data.cpu_utilization_pct != null ? `${data.cpu_utilization_pct}%` : "N/A"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {data.metrics_server_available
                ? `${data.node_metrics.length} node(s) sampled`
                : "Requires Metrics Server"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Memory Utilization</span>
              <HardDrive className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-semibold">
              {data.memory_utilization_pct != null
                ? `${data.memory_utilization_pct}%`
                : "N/A"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {data.health.nodes_ready}/{data.health.nodes_total} nodes Ready
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Replicas & Restarts</span>
              <ServerCrash className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-semibold">
              {data.health.replicas_ready}/{data.health.replicas_desired}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {data.health.pods_running}/{data.health.pods_total} running ·{" "}
              {data.health.restarts_total} restart(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>API Latency & Error Rate</span>
              <Gauge className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-semibold">
              {data.api_metrics.avg_latency_ms} ms
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {data.api_metrics.error_rate_pct}% 5xx ({data.api_metrics.total_requests}{" "}
              requests)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Bounded History Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Activity className="h-4 w-4 text-primary" />
            Bounded Telemetry History
          </CardTitle>
          <CardDescription>
            Last {data.history.length} bounded monitoring sample(s) · Last updated{" "}
            {formatRelativeTime(data.collected_at)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              Collecting initial monitoring samples...
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="latencyMs"
                    name="API Latency (ms)"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="podsRunning"
                    name="Running Pods"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={false}
                  />
                  {data.metrics_server_available && (
                    <Line
                      type="monotone"
                      dataKey="cpuPct"
                      name="CPU %"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* HorizontalPodAutoscalers */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Scale className="h-4 w-4 text-primary" />
              Horizontal Pod Autoscalers ({data.hpas.length})
            </CardTitle>
            <CardDescription>
              HPA-managed deployments have manual replica scaling locked
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.hpas.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No HPAs active in the target workloads namespace.
              </p>
            ) : (
              <div className="divide-y text-xs">
                {data.hpas.map((hpa) => (
                  <div
                    key={hpa.name}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div>
                      <p className="font-mono font-medium">{hpa.name}</p>
                      <p className="text-muted-foreground">
                        Target: {hpa.target_kind}/{hpa.target_name} · Range{" "}
                        {hpa.min_replicas}–{hpa.max_replicas}
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <Badge variant="outline">
                        {hpa.current_replicas ?? 0}/{hpa.desired_replicas ?? 0} replicas
                      </Badge>
                      {hpa.target_cpu_pct != null && (
                        <p className="mt-1 text-muted-foreground">
                          CPU {hpa.current_cpu_pct ?? "—"}% / {hpa.target_cpu_pct}%
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Namespace ResourceQuota */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Namespace ResourceQuota</CardTitle>
            <CardDescription>
              {data.quota
                ? `Active quota: ${data.quota.name}`
                : "No ResourceQuota applied to workloads namespace"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data.quota ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Apply <span className="font-mono">workloads-guardrails.yaml</span> to
                enforce CPU, memory, and pod ceilings.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {Object.entries(data.quota.hard).map(([key, hardVal]) => (
                  <div key={key} className="rounded-md border bg-muted/30 p-2.5">
                    <p className="font-mono text-muted-foreground">{key}</p>
                    <p className="mt-0.5 font-mono font-semibold">
                      {data.quota?.used[key] ?? "0"} / {hardVal}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Node Metrics Table if Metrics Server available */}
      {data.metrics_server_available && data.node_metrics.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Node Resource Utilization</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Node</th>
                    <th className="px-4 py-2.5 font-medium">CPU Usage</th>
                    <th className="px-4 py-2.5 font-medium">Memory Usage</th>
                  </tr>
                </thead>
                <tbody className="divide-y font-mono">
                  {data.node_metrics.map((nm) => (
                    <tr key={nm.name}>
                      <td className="px-4 py-2.5">{nm.name}</td>
                      <td className="px-4 py-2.5">
                        {nm.cpu_millicores}m ({nm.cpu_pct ?? "—"}%)
                      </td>
                      <td className="px-4 py-2.5">
                        {nm.memory_mib} MiB ({nm.memory_pct ?? "—"}%)
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
