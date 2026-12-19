import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import {
  createApplicationRequest,
  fetchDeployments,
  generateAiAppSpecRequest,
  scaleDeploymentRequest,
} from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatRelativeTime } from "@/lib/utils";
import type { Deployment } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  EmptyState,
  ErrorState,
  PageLoadingSkeleton,
} from "@/components/ui/state-views";

function parseEnvLines(raw: string): Array<{ name: string; value: string }> {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf("=");
      if (idx === -1) return { name: line, value: "" };
      return { name: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
    });
}

export function ApplicationsPage() {
  const { hasRole } = useAuth();
  const { selectedClusterId } = useCluster();
  const canOperate = hasRole("admin", "developer");
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [viewMode, setViewMode] = React.useState<"cards" | "table">("cards");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [scaleTarget, setScaleTarget] = React.useState<Deployment | null>(null);
  const [desiredReplicas, setDesiredReplicas] = React.useState<number>(1);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [appName, setAppName] = React.useState("");
  const [appImage, setAppImage] = React.useState("nginxinc/nginx-unprivileged:alpine");
  const [appReplicas, setAppReplicas] = React.useState(1);
  const [appPort, setAppPort] = React.useState(8080);
  const [cpuReq, setCpuReq] = React.useState("50m");
  const [memReq, setMemReq] = React.useState("64Mi");
  const [cpuLim, setCpuLim] = React.useState("250m");
  const [memLim, setMemLim] = React.useState("256Mi");
  const [envText, setEnvText] = React.useState("");
  const [createService, setCreateService] = React.useState(true);
  const [runAsNonRoot, setRunAsNonRoot] = React.useState(true);
  const [aiDraftPrompt, setAiDraftPrompt] = React.useState("");

  const aiDraftMutation = useMutation({
    mutationFn: (prompt: string) => generateAiAppSpecRequest(prompt),
    onSuccess: (res) => {
      const s = res.spec;
      setAppName(s.name);
      setAppImage(s.image);
      setAppReplicas(s.replicas);
      setAppPort(s.port);
      setCpuReq(s.cpu_request);
      setMemReq(s.memory_request);
      setCpuLim(s.cpu_limit);
      setMemLim(s.memory_limit);
      setCreateService(s.create_service);
      setRunAsNonRoot(s.run_as_non_root);
      toast({
        title: "AI drafted workload spec",
        description: res.rationale[0] ?? "Review values below before deploying.",
        variant: "success",
      });
    },
    onError: (err) => {
      toast({
        title: "AI draft failed",
        description: extractApiError(err, "Unable to draft spec"),
        variant: "error",
      });
    },
  });

  const deploymentsQuery = useQuery({
    queryKey: ["deployments", selectedClusterId],
    queryFn: () => fetchDeployments(selectedClusterId),
    refetchInterval: 10000,
  });

  const scaleMutation = useMutation({
    mutationFn: ({ name, replicas }: { name: string; replicas: number }) =>
      scaleDeploymentRequest(name, replicas, selectedClusterId),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "Scaling queued for agent" : "Scaling accepted",
        description: res.job_id
          ? `Job ${res.job_id.slice(0, 8)} queued for ${res.deployment} (${res.desired_replicas} replicas).`
          : `${res.deployment} scaled to ${res.desired_replicas} replica(s).`,
        variant: "success",
      });
      setConfirmOpen(false);
      setScaleTarget(null);
      queryClient.invalidateQueries({ queryKey: ["deployments"] });
      queryClient.invalidateQueries({ queryKey: ["pods"] });
      queryClient.invalidateQueries({ queryKey: ["activity"] });
      queryClient.invalidateQueries({ queryKey: ["operations"] });
    },
    onError: (err) => {
      toast({
        title: "Scaling failed",
        description: extractApiError(err, "Unable to scale deployment"),
        variant: "error",
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createApplicationRequest(
        {
          name: appName.trim(),
          image: appImage.trim(),
          replicas: appReplicas,
          port: appPort,
          cpu_request: cpuReq.trim(),
          memory_request: memReq.trim(),
          cpu_limit: cpuLim.trim(),
          memory_limit: memLim.trim(),
          env: parseEnvLines(envText),
          create_service: createService,
          run_as_non_root: runAsNonRoot,
        },
        selectedClusterId
      ),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "Deploy queued for agent" : "Application deployed",
        description: res.job_id
          ? `Job ${res.job_id.slice(0, 8)} queued for ${res.deployment}.`
          : `${res.deployment} created in namespace ${res.namespace}.`,
        variant: "success",
      });
      setCreateOpen(false);
      setAppName("");
      setEnvText("");
      queryClient.invalidateQueries({ queryKey: ["deployments"] });
      queryClient.invalidateQueries({ queryKey: ["services"] });
      queryClient.invalidateQueries({ queryKey: ["operations"] });
    },
    onError: (err) => {
      toast({
        title: "Deploy failed",
        description: extractApiError(err, "Unable to deploy application"),
        variant: "error",
      });
    },
  });

  if (deploymentsQuery.isLoading) return <PageLoadingSkeleton rows={4} />;
  if (deploymentsQuery.error) {
    return (
      <ErrorState
        message={extractApiError(deploymentsQuery.error, "Failed to load deployments")}
        onRetry={() => deploymentsQuery.refetch()}
      />
    );
  }

  const allDeployments = deploymentsQuery.data?.deployments ?? [];
  const filtered = allDeployments.filter((d) => {
    const matchesSearch =
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      d.images.some((img) => img.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "ALL" || d.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const openScaleDialog = (deployment: Deployment, nextReplicas: number) => {
    setScaleTarget(deployment);
    setDesiredReplicas(Math.max(0, Math.min(10, nextReplicas)));
    setConfirmOpen(true);
  };

  const isScaleLocked = (dep: Deployment) => Boolean(dep.gitops?.managed || dep.hpa);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Applications</h2>
          <p className="text-sm text-muted-foreground">
            Kubernetes deployments in the <span className="font-mono">workloads</span>{" "}
            namespace
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canOperate && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Deploy App
            </Button>
          )}
          <div className="flex rounded-md border bg-card p-0.5">
            <Button
              variant={viewMode === "cards" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("cards")}
              aria-label="Card view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant={viewMode === "table" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("table")}
              aria-label="Table view"
            >
              <List className="h-3.5 w-3.5" />
            </Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => deploymentsQuery.refetch()}
            disabled={deploymentsQuery.isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${deploymentsQuery.isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search deployments or container images..."
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "Healthy", "Progressing", "Degraded", "Stopped"].map((status) => (
            <Button
              key={status}
              variant={statusFilter === status ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter(status)}
            >
              {status}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching applications"
          description="Try adjusting your search query, status filter, or deploy a new application."
        />
      ) : viewMode === "cards" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((dep) => (
            <Card key={dep.name} className="flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <Link
                      to={`/applications/${encodeURIComponent(dep.name)}`}
                      className="font-mono text-sm font-semibold hover:text-primary hover:underline"
                    >
                      {dep.name}
                    </Link>
                    <div className="flex flex-wrap gap-1">
                      {dep.gitops?.managed && (
                        <Badge variant="secondary" className="text-[10px]">
                          Argo CD Managed
                        </Badge>
                      )}
                      {dep.hpa && (
                        <Badge variant="outline" className="text-[10px]">
                          HPA ({dep.hpa.min_replicas}-{dep.hpa.max_replicas})
                        </Badge>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={dep.status} />
                </div>
                <p className="font-mono text-xs text-muted-foreground">
                  {dep.images.join(", ")}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-2 rounded-md border bg-muted/30 p-2.5 text-center text-xs">
                  <div>
                    <p className="text-muted-foreground">Desired</p>
                    <p className="font-mono font-semibold">{dep.replicas.desired}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Ready</p>
                    <p className="font-mono font-semibold">{dep.replicas.ready}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Available</p>
                    <p className="font-mono font-semibold">{dep.replicas.available}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    Created {formatRelativeTime(dep.created_at)}
                  </span>
                  <div className="flex items-center gap-2">
                    {canOperate && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isScaleLocked(dep)}
                        title={
                          dep.gitops?.managed
                            ? "Managed by Argo CD"
                            : dep.hpa
                            ? "Managed by HPA"
                            : undefined
                        }
                        onClick={() => openScaleDialog(dep, dep.replicas.desired)}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Scale
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" asChild>
                      <Link to={`/applications/${encodeURIComponent(dep.name)}`}>
                        Details
                      </Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Images</th>
                    <th className="px-4 py-3 font-medium">Replicas</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map((dep) => (
                    <tr key={dep.name} className="hover:bg-muted/40">
                      <td className="px-4 py-3 font-mono text-xs font-medium">
                        <Link
                          to={`/applications/${encodeURIComponent(dep.name)}`}
                          className="hover:text-primary hover:underline"
                        >
                          {dep.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={dep.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {dep.images.join(", ")}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="font-mono text-xs">
                          {dep.replicas.ready}/{dep.replicas.desired} ready
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {canOperate && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isScaleLocked(dep)}
                              onClick={() => openScaleDialog(dep, dep.replicas.desired)}
                            >
                              Scale
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" asChild>
                            <Link to={`/applications/${encodeURIComponent(dep.name)}`}>
                              Details
                            </Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Deploy Application Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Deploy New Application</DialogTitle>
            <DialogDescription>
              Deploys a non-privileged workload into the{" "}
              <span className="font-mono">workloads</span> namespace with resource bounds.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2 text-xs">
            <div className="rounded-lg border border-primary/35 bg-primary/5 p-2.5 space-y-2">
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                AI Spec Assistant (Optional)
              </div>
              <div className="flex gap-2">
                <Input
                  aria-label="Describe app for AI draft"
                  value={aiDraftPrompt}
                  onChange={(e) => setAiDraftPrompt(e.target.value)}
                  placeholder="e.g. 3 replicas python api named orders-api on port 8000"
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={aiDraftMutation.isPending || aiDraftPrompt.trim().length < 4}
                  onClick={() => aiDraftMutation.mutate(aiDraftPrompt.trim())}
                  className="h-8 shrink-0"
                >
                  {aiDraftMutation.isPending ? "Drafting..." : "AI Draft"}
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="deploy-name">Application Name</Label>
                <Input
                  id="deploy-name"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder="my-web-app"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="deploy-port">Container Port</Label>
                <Input
                  id="deploy-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={appPort}
                  onChange={(e) => setAppPort(Number(e.target.value) || 8080)}
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="deploy-image">Container Image</Label>
              <Input
                id="deploy-image"
                value={appImage}
                onChange={(e) => setAppImage(e.target.value)}
                placeholder="nginxinc/nginx-unprivileged:alpine"
                className="font-mono"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="deploy-replicas">Replicas (0–10)</Label>
                <Input
                  id="deploy-replicas"
                  type="number"
                  min={0}
                  max={10}
                  value={appReplicas}
                  onChange={(e) =>
                    setAppReplicas(Math.max(0, Math.min(10, Number(e.target.value) || 0)))
                  }
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cpu-req">CPU Req / Limit</Label>
                <div className="flex gap-1">
                  <Input
                    id="cpu-req"
                    value={cpuReq}
                    onChange={(e) => setCpuReq(e.target.value)}
                    className="font-mono"
                  />
                  <Input
                    aria-label="CPU Limit"
                    value={cpuLim}
                    onChange={(e) => setCpuLim(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="mem-req">Mem Req / Limit</Label>
                <div className="flex gap-1">
                  <Input
                    id="mem-req"
                    value={memReq}
                    onChange={(e) => setMemReq(e.target.value)}
                    className="font-mono"
                  />
                  <Input
                    aria-label="Memory Limit"
                    value={memLim}
                    onChange={(e) => setMemLim(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="deploy-env">
                Non-Sensitive Environment Variables (KEY=VALUE per line)
              </Label>
              <textarea
                id="deploy-env"
                rows={3}
                value={envText}
                onChange={(e) => setEnvText(e.target.value)}
                placeholder={"APP_ENV=production\nLOG_LEVEL=info"}
                className="w-full rounded-md border bg-background px-3 py-2 font-mono text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-md border p-2.5">
              <div>
                <p className="font-medium">Create ClusterIP Service</p>
                <p className="text-muted-foreground">
                  Exposes the deployment internally on port {appPort}
                </p>
              </div>
              <input
                type="checkbox"
                checked={createService}
                onChange={(e) => setCreateService(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-md border p-2.5">
              <div>
                <p className="font-medium">Enforce runAsNonRoot</p>
                <p className="text-muted-foreground">
                  Recommended pod security baseline
                </p>
              </div>
              <input
                type="checkbox"
                checked={runAsNonRoot}
                onChange={(e) => setRunAsNonRoot(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            </label>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={createMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!appName.trim() || !appImage.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? "Deploying..." : "Deploy Application"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Scale Confirmation Dialog */}
      {scaleTarget && (
        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Scale {scaleTarget.name}</DialogTitle>
              <DialogDescription>
                Choose desired replicas (0–10) for{" "}
                <span className="font-mono">{scaleTarget.name}</span>.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-3 space-y-2">
              <Label htmlFor="scale-replicas-input">Desired Replicas</Label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={desiredReplicas <= 0}
                  onClick={() => setDesiredReplicas((v) => Math.max(0, v - 1))}
                >
                  -
                </Button>
                <Input
                  id="scale-replicas-input"
                  type="number"
                  min={0}
                  max={10}
                  value={desiredReplicas}
                  onChange={(e) =>
                    setDesiredReplicas(
                      Math.max(0, Math.min(10, Number(e.target.value) || 0))
                    )
                  }
                  className="text-center font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={desiredReplicas >= 10}
                  onClick={() => setDesiredReplicas((v) => Math.min(10, v + 1))}
                >
                  +
                </Button>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmOpen(false)}
                disabled={scaleMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={scaleMutation.isPending}
                onClick={() =>
                  scaleMutation.mutate({
                    name: scaleTarget.name,
                    replicas: desiredReplicas,
                  })
                }
              >
                {scaleMutation.isPending
                  ? "Scaling..."
                  : `Confirm Scale (${desiredReplicas})`}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
