import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Box,
  Copy,
  Download,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
} from "lucide-react";
import {
  analyzeAiPodRequest,
  fetchOperation,
  fetchPod,
  fetchPodLogs,
} from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";

export function PodDetailPage() {
  const { name = "" } = useParams();
  const { hasRole } = useAuth();
  const { selectedClusterId } = useCluster();
  const canReadLogs = hasRole("admin", "developer");
  const { toast } = useToast();

  const [selectedContainer, setSelectedContainer] = React.useState<string>("");
  const [tailLines, setTailLines] = React.useState<number>(100);
  const [previous, setPrevious] = React.useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = React.useState<boolean>(false);
  const [logSearch, setLogSearch] = React.useState<string>("");
  const [aiReport, setAiReport] = React.useState<
    import("@/types/api").AIAnalyzeResponse | null
  >(null);
  const [aiBusy, setAiBusy] = React.useState<boolean>(false);

  const runAiPodTriage = async () => {
    setAiBusy(true);
    try {
      const res = await analyzeAiPodRequest(name, selectedClusterId);
      setAiReport(res);
    } catch (err) {
      toast({
        title: "AI pod analysis failed",
        description: extractApiError(err, "Unable to triage pod"),
        variant: "error",
      });
    } finally {
      setAiBusy(false);
    }
  };

  const podQuery = useQuery({
    queryKey: ["pod", name, selectedClusterId],
    queryFn: () => fetchPod(name, selectedClusterId),
    enabled: Boolean(name),
    refetchInterval: 10000,
  });

  React.useEffect(() => {
    const containers = podQuery.data?.containers ?? [];
    if (containers.length > 0 && !selectedContainer) {
      setSelectedContainer(containers[0].name);
    }
  }, [podQuery.data, selectedContainer]);

  const logsQuery = useQuery({
    queryKey: [
      "pod-logs",
      name,
      selectedClusterId,
      selectedContainer,
      tailLines,
      previous,
    ],
    queryFn: () =>
      fetchPodLogs(name, {
        tailLines,
        container: selectedContainer || undefined,
        previous,
        clusterId: selectedClusterId,
      }),
    enabled: Boolean(name) && canReadLogs,
    refetchInterval: autoRefresh ? 5000 : false,
  });

  const remoteJobId = logsQuery.data?.job_id;
  const remoteLogJobQuery = useQuery({
    queryKey: ["operation", remoteJobId],
    queryFn: () => fetchOperation(remoteJobId!),
    enabled: Boolean(remoteJobId),
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return st === "pending" || st === "claimed" || !st ? 1500 : false;
    },
  });

  if (podQuery.isLoading) return <PageLoadingSkeleton rows={4} />;
  if (podQuery.error || !podQuery.data) {
    return (
      <ErrorState
        message={extractApiError(podQuery.error, "Pod not found")}
        onRetry={() => podQuery.refetch()}
      />
    );
  }

  const pod = podQuery.data;
  const remoteLogsResult = remoteLogJobQuery.data?.result?.logs;
  const rawLogs =
    typeof remoteLogsResult === "string"
      ? remoteLogsResult
      : logsQuery.data?.logs ?? "";
  const logLines = rawLogs ? rawLogs.split("\n") : [];
  const filteredLines = logSearch
    ? logLines.filter((line) =>
        line.toLowerCase().includes(logSearch.toLowerCase())
      )
    : logLines;
  const displayedLogs = filteredLines.join("\n");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayedLogs);
      toast({ title: "Logs copied to clipboard", variant: "success" });
    } catch {
      toast({ title: "Clipboard copy failed", variant: "error" });
    }
  };

  const handleDownload = () => {
    const blob = new Blob([displayedLogs], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${pod.name}-${selectedContainer || "logs"}.log`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/pods"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Pods
        </Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-mono text-xl font-semibold">{pod.name}</h2>
            <StatusBadge status={pod.status} />
            <Badge variant="outline" className="font-mono text-xs">
              {pod.ready ? "Ready" : "NotReady"}
            </Badge>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={runAiPodTriage}
            disabled={aiBusy}
            className="gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            {aiBusy ? "Diagnosing..." : "AI Diagnose Pod"}
          </Button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Node: <span className="font-mono">{pod.node ?? "—"}</span> · Pod IP:{" "}
          <span className="font-mono">{pod.pod_ip ?? "—"}</span> · Created{" "}
          {formatDateTime(pod.created_at)}
        </p>
      </div>

      {/* Containers */}
      {aiReport && (
        <Card className="border-primary/40 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm text-primary">
              <span className="flex items-center gap-2">
                <Sparkles className="h-4 w-4" />
                ML &amp; AI Pod Triage ({aiReport.engine_mode})
              </span>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {aiReport.ml_classification} ({Math.round(aiReport.ml_confidence * 100)}%)
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p className="font-medium text-foreground">{aiReport.summary}</p>
            {aiReport.recommendations.length > 0 && (
              <p className="text-muted-foreground">
                <span className="font-mono text-primary">Recommended action:</span>{" "}
                {aiReport.recommendations.join(" · ")}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Box className="h-4 w-4 text-primary" />
            Containers ({pod.containers.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-2">
            {pod.containers.map((c) => (
              <div key={c.name} className="rounded-md border bg-muted/25 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold">{c.name}</span>
                  <StatusBadge status={c.state} />
                </div>
                <p className="mt-1.5 truncate font-mono text-muted-foreground">
                  {c.image}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Ready: {c.ready ? "Yes" : "No"} · Restarts: {c.restart_count}
                  {c.reason ? ` · Reason: ${c.reason}` : ""}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Container Log Explorer */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Terminal className="h-4 w-4 text-primary" />
                Container Log Explorer
              </CardTitle>
              <CardDescription>
                Safe plain-text container logs from Kubernetes
              </CardDescription>
            </div>
            {canReadLogs && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={autoRefresh ? "default" : "outline"}
                  onClick={() => setAutoRefresh((v) => !v)}
                >
                  Auto-refresh: {autoRefresh ? "ON" : "OFF"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => logsQuery.refetch()}
                  disabled={logsQuery.isFetching}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      logsQuery.isFetching ? "animate-spin" : ""
                    }`}
                  />
                  Refresh
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleCopy}
                  disabled={!displayedLogs}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleDownload}
                  disabled={!displayedLogs}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {!canReadLogs ? (
            <div className="rounded-md border bg-muted/30 p-6 text-center text-xs text-muted-foreground">
              Container log access requires the <span className="font-mono">admin</span>{" "}
              or <span className="font-mono">developer</span> role.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {pod.containers.length > 0 && (
                  <select
                    aria-label="Select container"
                    value={selectedContainer}
                    onChange={(e) => setSelectedContainer(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono sm:w-auto"
                  >
                    {pod.containers.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Tail lines"
                  value={tailLines}
                  onChange={(e) => setTailLines(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs sm:w-auto"
                >
                  {[50, 100, 250, 500, 1000].map((n) => (
                    <option key={n} value={n}>
                      Last {n} lines
                    </option>
                  ))}
                </select>

                <Button
                  size="sm"
                  variant={previous ? "default" : "outline"}
                  onClick={() => setPrevious((v) => !v)}
                >
                  Previous container
                </Button>

                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Filter log lines..."
                    className="h-9 pl-8 text-xs"
                  />
                </div>
              </div>

              {logsQuery.error ? (
                <ErrorState
                  title="Failed to fetch logs"
                  message={extractApiError(logsQuery.error, "Unable to read pod logs")}
                  onRetry={() => logsQuery.refetch()}
                />
              ) : (
                <pre className="max-h-[55vh] overflow-auto rounded-md border bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-100 whitespace-pre-wrap break-all sm:max-h-[460px] sm:p-4">
                  {logsQuery.isLoading
                    ? "Loading container logs..."
                    : displayedLogs || "No log output matching the current filter."}
                </pre>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
