import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Box,
  CalendarClock,
  Edit3,
  History,
  Layers,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
  Trash2,
} from "lucide-react";
import {
  analyzeAiDeploymentRequest,
  deleteApplicationRequest,
  fetchDeployment,
  fetchDeploymentDiagnostics,
  fetchDeploymentRevisions,
  fetchEvents,
  fetchPods,
  restartApplicationRequest,
  rollbackApplicationRequest,
  scaleDeploymentRequest,
  updateApplicationRequest,
} from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatDateTime, formatRelativeTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import {
  ConfirmDialog,
  ErrorState,
  PageLoadingSkeleton,
} from "@/components/ui/state-views";

export function ApplicationDetailPage() {
  const { name = "" } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const { selectedClusterId } = useCluster();
  const canOperate = hasRole("admin", "developer");
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [replicasInput, setReplicasInput] = React.useState<number>(1);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [restartOpen, setRestartOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("");
  const [editOpen, setEditOpen] = React.useState(false);
  const [editImage, setEditImage] = React.useState("");
  const [editPort, setEditPort] = React.useState(8080);
  const [editCpuReq, setEditCpuReq] = React.useState("50m");
  const [editMemReq, setEditMemReq] = React.useState("64Mi");
  const [editCpuLim, setEditCpuLim] = React.useState("250m");
  const [editMemLim, setEditMemLim] = React.useState("256Mi");
  const [aiAnalysis, setAiAnalysis] = React.useState<
    import("@/types/api").AIAnalyzeResponse | null
  >(null);

  const aiAnalyzeMutation = useMutation({
    mutationFn: () => analyzeAiDeploymentRequest(name, selectedClusterId),
    onSuccess: (res) => setAiAnalysis(res),
    onError: (err) => {
      toast({
        title: "AI analysis failed",
        description: extractApiError(err, "Unable to analyze deployment"),
        variant: "error",
      });
    },
  });

  const deploymentQuery = useQuery({
    queryKey: ["deployment", name, selectedClusterId],
    queryFn: () => fetchDeployment(name, selectedClusterId),
    enabled: Boolean(name),
    refetchInterval: 8000,
  });

  const revisionsQuery = useQuery({
    queryKey: ["deployment-revisions", name, selectedClusterId],
    queryFn: () => fetchDeploymentRevisions(name, selectedClusterId),
    enabled: Boolean(name),
    refetchInterval: 15000,
  });

  const diagnosticsQuery = useQuery({
    queryKey: ["deployment-diagnostics", name, selectedClusterId],
    queryFn: () => fetchDeploymentDiagnostics(name, selectedClusterId),
    enabled: Boolean(name),
    refetchInterval: 10000,
  });

  React.useEffect(() => {
    if (deploymentQuery.data) {
      const d = deploymentQuery.data;
      setReplicasInput(d.replicas.desired);
      setEditImage(d.images[0] ?? "");
      setEditPort(d.ports?.[0] ?? 8080);
      setEditCpuReq(d.resources?.requests?.cpu ?? "50m");
      setEditMemReq(d.resources?.requests?.memory ?? "64Mi");
      setEditCpuLim(d.resources?.limits?.cpu ?? "250m");
      setEditMemLim(d.resources?.limits?.memory ?? "256Mi");
    }
  }, [deploymentQuery.data]);

  const podsQuery = useQuery({
    queryKey: ["pods", selectedClusterId],
    queryFn: () => fetchPods(undefined, selectedClusterId),
    refetchInterval: 8000,
  });

  const eventsQuery = useQuery({
    queryKey: ["events", selectedClusterId],
    queryFn: () => fetchEvents(selectedClusterId),
    refetchInterval: 10000,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["deployment", name] });
    queryClient.invalidateQueries({ queryKey: ["deployment-revisions", name] });
    queryClient.invalidateQueries({ queryKey: ["deployment-diagnostics", name] });
    queryClient.invalidateQueries({ queryKey: ["deployments"] });
    queryClient.invalidateQueries({ queryKey: ["pods"] });
    queryClient.invalidateQueries({ queryKey: ["activity"] });
    queryClient.invalidateQueries({ queryKey: ["operations"] });
  };

  const scaleMutation = useMutation({
    mutationFn: (replicas: number) =>
      scaleDeploymentRequest(name, replicas, selectedClusterId),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "Scaling queued for agent" : "Scaling accepted",
        description: res.message,
        variant: "success",
      });
      setConfirmOpen(false);
      invalidateAll();
    },
    onError: (err) => {
      toast({
        title: "Scaling failed",
        description: extractApiError(err, "Unable to scale deployment"),
        variant: "error",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      updateApplicationRequest(
        name,
        {
          image: editImage.trim() || undefined,
          port: editPort,
          cpu_request: editCpuReq.trim(),
          memory_request: editMemReq.trim(),
          cpu_limit: editCpuLim.trim(),
          memory_limit: editMemLim.trim(),
        },
        selectedClusterId
      ),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "Update queued for agent" : "Application updated",
        description: res.message,
        variant: "success",
      });
      setEditOpen(false);
      invalidateAll();
    },
    onError: (err) => {
      toast({
        title: "Update failed",
        description: extractApiError(err, "Unable to update deployment"),
        variant: "error",
      });
    },
  });

  const restartMutation = useMutation({
    mutationFn: () => restartApplicationRequest(name, selectedClusterId),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "Restart queued for agent" : "Rolling restart triggered",
        description: res.message,
        variant: "success",
      });
      setRestartOpen(false);
      invalidateAll();
    },
    onError: (err) => {
      toast({
        title: "Restart failed",
        description: extractApiError(err, "Unable to restart deployment"),
        variant: "error",
      });
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: (revision?: number) =>
      rollbackApplicationRequest(name, revision, selectedClusterId),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "Rollback queued for agent" : "Rollback initiated",
        description: res.message,
        variant: "success",
      });
      invalidateAll();
    },
    onError: (err) => {
      toast({
        title: "Rollback failed",
        description: extractApiError(err, "Unable to roll back deployment"),
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteApplicationRequest(name, selectedClusterId, true),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "Deletion queued for agent" : "Application deleted",
        description: res.message,
        variant: "success",
      });
      setDeleteOpen(false);
      invalidateAll();
      navigate("/applications");
    },
    onError: (err) => {
      toast({
        title: "Delete failed",
        description: extractApiError(err, "Unable to delete application"),
        variant: "error",
      });
    },
  });

  if (deploymentQuery.isLoading) return <PageLoadingSkeleton rows={4} />;
  if (deploymentQuery.error || !deploymentQuery.data) {
    return (
      <ErrorState
        message={extractApiError(deploymentQuery.error, "Deployment not found")}
        onRetry={() => deploymentQuery.refetch()}
      />
    );
  }

  const dep = deploymentQuery.data;
  const isGitOpsManaged = Boolean(dep.gitops?.managed);
  const isHpaManaged = Boolean(dep.hpa);
  const relatedPods = (podsQuery.data?.pods ?? []).filter((pod) =>
    pod.name.startsWith(`${dep.name}-`)
  );
  const relatedEvents = (eventsQuery.data?.events ?? []).filter(
    (evt) =>
      evt.resource.name === dep.name ||
      evt.resource.name.startsWith(`${dep.name}-`)
  );
  const revisions = revisionsQuery.data?.revisions ?? [];
  const findings = diagnosticsQuery.data?.findings ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            to="/applications"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Applications
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-mono text-xl font-semibold">{dep.name}</h2>
            <StatusBadge status={dep.status} />
            {dep.revision != null && (
              <Badge variant="outline" className="font-mono text-xs">
                Rev {dep.revision}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Namespace <span className="font-mono">{dep.namespace}</span> · Created{" "}
            {formatDateTime(dep.created_at)}
          </p>
        </div>

        {canOperate && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={isGitOpsManaged}
              onClick={() => setEditOpen(true)}
            >
              <Edit3 className="h-3.5 w-3.5" />
              Update
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isGitOpsManaged}
              onClick={() => setRestartOpen(true)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Restart
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isGitOpsManaged || revisions.length < 2 || rollbackMutation.isPending}
              onClick={() => rollbackMutation.mutate(undefined)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Rollback
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={isGitOpsManaged}
              onClick={() => {
                setDeleteConfirmText("");
                setDeleteOpen(true);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          </div>
        )}
      </div>

      {(isGitOpsManaged || isHpaManaged) && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="space-y-0.5">
            {isGitOpsManaged && (
              <p>
                <strong>Managed by Argo CD ({dep.gitops?.application ?? dep.name}):</strong>{" "}
                Direct Kubernetes edits, restarts, scaling, and deletion are disabled so Git
                remains the source of truth. Use the{" "}
                <Link to="/gitops" className="underline">
                  GitOps page
                </Link>{" "}
                to sync or roll back.
              </p>
            )}
            {isHpaManaged && dep.hpa && (
              <p>
                <strong>Autoscaled by HPA ({dep.hpa.name}):</strong> Replicas are managed
                between {dep.hpa.min_replicas} and {dep.hpa.max_replicas}. Manual scaling is
                locked.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Deployment Metadata */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Layers className="h-4 w-4 text-primary" />
              Deployment Specification
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Desired</p>
                <p className="mt-1 font-mono text-lg font-semibold">
                  {dep.replicas.desired}
                </p>
              </div>
              <div className="rounded-md border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Ready</p>
                <p className="mt-1 font-mono text-lg font-semibold">
                  {dep.replicas.ready}
                </p>
              </div>
              <div className="rounded-md border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Available</p>
                <p className="mt-1 font-mono text-lg font-semibold">
                  {dep.replicas.available}
                </p>
              </div>
              <div className="rounded-md border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Updated</p>
                <p className="mt-1 font-mono text-lg font-semibold">
                  {dep.replicas.updated}
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                Container Images
              </p>
              <div className="flex flex-wrap gap-2">
                {dep.images.map((img) => (
                  <Badge key={img} variant="outline" className="font-mono text-xs">
                    {img}
                  </Badge>
                ))}
              </div>
            </div>

            {dep.resources && (
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Requests</p>
                  <p className="mt-0.5 font-mono">
                    CPU {dep.resources.requests?.cpu ?? "—"} · Memory{" "}
                    {dep.resources.requests?.memory ?? "—"}
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Limits</p>
                  <p className="mt-0.5 font-mono">
                    CPU {dep.resources.limits?.cpu ?? "—"} · Memory{" "}
                    {dep.resources.limits?.memory ?? "—"}
                  </p>
                </div>
              </div>
            )}

            {Object.keys(dep.labels).length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                  Labels
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(dep.labels).map(([k, v]) => (
                    <Badge key={k} variant="secondary" className="font-mono text-[11px]">
                      {k}={v}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Scaling Controls */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              Scaling Controls
            </CardTitle>
            <CardDescription>
              {isGitOpsManaged || isHpaManaged
                ? "Locked by external controller."
                : canOperate
                ? "Scale desired replicas between 0 and 10."
                : "Viewer role has read-only access."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="replicas">Desired Replicas</Label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    !canOperate || isGitOpsManaged || isHpaManaged || replicasInput <= 0
                  }
                  onClick={() => setReplicasInput((v) => Math.max(0, v - 1))}
                >
                  -
                </Button>
                <Input
                  id="replicas"
                  type="number"
                  min={0}
                  max={10}
                  disabled={!canOperate || isGitOpsManaged || isHpaManaged}
                  value={replicasInput}
                  onChange={(e) =>
                    setReplicasInput(
                      Math.max(0, Math.min(10, Number(e.target.value) || 0))
                    )
                  }
                  className="text-center font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    !canOperate || isGitOpsManaged || isHpaManaged || replicasInput >= 10
                  }
                  onClick={() => setReplicasInput((v) => Math.min(10, v + 1))}
                >
                  +
                </Button>
              </div>
            </div>

            <Button
              className="w-full"
              disabled={
                !canOperate ||
                isGitOpsManaged ||
                isHpaManaged ||
                scaleMutation.isPending
              }
              onClick={() => setConfirmOpen(true)}
            >
              Apply Scale ({replicasInput})
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Health Diagnostics & Revision History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Stethoscope className="h-4 w-4 text-primary" />
              Health Diagnostics
            </CardTitle>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => aiAnalyzeMutation.mutate()}
              disabled={aiAnalyzeMutation.isPending}
              className="h-7 gap-1 text-xs"
            >
              <Sparkles className="h-3 w-3 text-primary" />
              {aiAnalyzeMutation.isPending ? "Analyzing..." : "AI Diagnose"}
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {aiAnalysis && (
              <div className="rounded-lg border border-primary/35 bg-primary/8 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase text-primary">
                    ML &amp; AI Triage ({aiAnalysis.engine_mode})
                  </span>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {aiAnalysis.ml_classification} (
                    {Math.round(aiAnalysis.ml_confidence * 100)}%)
                  </Badge>
                </div>
                <p className="text-foreground">{aiAnalysis.summary}</p>
                {aiAnalysis.recommendations.length > 0 && (
                  <p className="text-muted-foreground">
                    <span className="font-mono text-primary">Next:</span>{" "}
                    {aiAnalysis.recommendations[0]}
                  </p>
                )}
              </div>
            )}
            {findings.length === 0 ? (
              <p className="py-4 text-center text-muted-foreground">
                Loading diagnostics...
              </p>
            ) : (
              findings.map((f, idx) => (
                <div
                  key={`${f.title}-${idx}`}
                  className="rounded-md border bg-muted/20 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{f.title}</span>
                    <Badge
                      variant={
                        f.severity === "error"
                          ? "danger"
                          : f.severity === "warning"
                          ? "outline"
                          : "secondary"
                      }
                      className="uppercase text-[10px]"
                    >
                      {f.severity}
                    </Badge>
                  </div>
                  <p className="mt-1 text-muted-foreground">{f.detail}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <History className="h-4 w-4 text-primary" />
              Revision History ({revisions.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {revisions.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No ReplicaSet revisions recorded yet.
              </p>
            ) : (
              <div className="divide-y text-xs">
                {revisions.slice(0, 6).map((rev) => (
                  <div
                    key={rev.replicaset}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">
                          Revision {rev.revision}
                        </span>
                        {rev.current && <Badge variant="secondary">Current</Badge>}
                      </div>
                      <p className="truncate font-mono text-muted-foreground">
                        {rev.images.join(", ")}
                      </p>
                    </div>
                    {canOperate && !rev.current && !isGitOpsManaged && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={rollbackMutation.isPending}
                        onClick={() => rollbackMutation.mutate(rev.revision)}
                      >
                        Rollback
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Related Pods */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Box className="h-4 w-4 text-primary" />
            Related Pods ({relatedPods.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {relatedPods.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No pods currently running for this deployment.
            </p>
          ) : (
            <div className="divide-y">
              {relatedPods.map((pod) => (
                <div
                  key={pod.name}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <Link
                      to={`/pods/${encodeURIComponent(pod.name)}`}
                      className="font-mono text-xs font-medium hover:text-primary hover:underline"
                    >
                      {pod.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      Node: <span className="font-mono">{pod.node ?? "—"}</span> · IP:{" "}
                      <span className="font-mono">{pod.pod_ip ?? "—"}</span> · Restarts:{" "}
                      {pod.restart_count}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={pod.status} />
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/pods/${encodeURIComponent(pod.name)}`}>
                        Logs & Details
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Related Events */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <CalendarClock className="h-4 w-4 text-primary" />
            Related Events ({relatedEvents.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {relatedEvents.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No recent events associated with this deployment.
            </p>
          ) : (
            <div className="divide-y">
              {relatedEvents.map((evt, idx) => (
                <div
                  key={`${evt.reason}-${idx}`}
                  className="flex items-start justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={evt.type} />
                      <span className="font-medium">{evt.reason}</span>
                      <span className="font-mono text-muted-foreground">
                        {evt.resource.kind}/{evt.resource.name}
                      </span>
                    </div>
                    <p className="text-muted-foreground">{evt.message}</p>
                  </div>
                  <span className="shrink-0 text-muted-foreground">
                    {formatRelativeTime(evt.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Update Configuration Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update {dep.name}</DialogTitle>
            <DialogDescription>
              Triggers a rolling update for container image, port, or resource limits.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label htmlFor="edit-image">Container Image</Label>
              <Input
                id="edit-image"
                value={editImage}
                onChange={(e) => setEditImage(e.target.value)}
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-port">Container Port</Label>
              <Input
                id="edit-port"
                type="number"
                value={editPort}
                onChange={(e) => setEditPort(Number(e.target.value) || 8080)}
                className="font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="edit-cpu-req">CPU Req / Limit</Label>
                <div className="flex gap-1">
                  <Input
                    id="edit-cpu-req"
                    value={editCpuReq}
                    onChange={(e) => setEditCpuReq(e.target.value)}
                    className="font-mono"
                  />
                  <Input
                    value={editCpuLim}
                    onChange={(e) => setEditCpuLim(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-mem-req">Mem Req / Limit</Label>
                <div className="flex gap-1">
                  <Input
                    id="edit-mem-req"
                    value={editMemReq}
                    onChange={(e) => setEditMemReq(e.target.value)}
                    className="font-mono"
                  />
                  <Input
                    value={editMemLim}
                    onChange={(e) => setEditMemLim(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
            >
              {updateMutation.isPending ? "Updating..." : "Apply Update"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Typed-Name Delete Confirmation Modal */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {dep.name}?</DialogTitle>
            <DialogDescription>
              This permanently removes the Deployment and its matching Service. Type{" "}
              <span className="font-mono font-semibold">{dep.name}</span> to confirm.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label htmlFor="confirm-delete-name">Deployment Name</Label>
            <Input
              id="confirm-delete-name"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={dep.name}
              className="font-mono"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteConfirmText !== dep.name || deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              {deleteMutation.isPending ? "Deleting..." : "Confirm Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={restartOpen}
        onOpenChange={setRestartOpen}
        title={`Rolling Restart ${dep.name}?`}
        description="Triggers a zero-downtime rolling restart by updating the pod template annotation."
        confirmLabel="Confirm Restart"
        loading={restartMutation.isPending}
        onConfirm={() => restartMutation.mutate()}
      />

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Scale ${dep.name}?`}
        description={`This will change ${dep.name} from ${dep.replicas.desired} to ${replicasInput} replica(s) and record an audit log entry.`}
        confirmLabel="Confirm Scale"
        loading={scaleMutation.isPending}
        onConfirm={() => scaleMutation.mutate(replicasInput)}
      />
    </div>
  );
}
