import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GitBranch,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import {
  fetchGitOpsApplications,
  rollbackGitOpsApplicationRequest,
  syncGitOpsApplicationRequest,
} from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatRelativeTime } from "@/lib/utils";
import type { GitOpsApplication } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import {
  EmptyState,
  ErrorState,
  PageLoadingSkeleton,
} from "@/components/ui/state-views";
import { useToast } from "@/components/ui/toast";

export function GitOpsPage() {
  const { hasRole } = useAuth();
  const { selectedClusterId } = useCluster();
  const canOperate = hasRole("admin", "developer");
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [rollbackTarget, setRollbackTarget] =
    React.useState<GitOpsApplication | null>(null);
  const [rollbackRevision, setRollbackRevision] = React.useState("");

  const gitopsQuery = useQuery({
    queryKey: ["gitops-apps", selectedClusterId],
    queryFn: () => fetchGitOpsApplications(selectedClusterId),
    refetchInterval: 15000,
  });

  const syncMutation = useMutation({
    mutationFn: (name: string) =>
      syncGitOpsApplicationRequest(name, undefined, selectedClusterId),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "GitOps sync queued" : "Argo CD sync initiated",
        description: res.message,
        variant: "success",
      });
      queryClient.invalidateQueries({ queryKey: ["gitops-apps"] });
      queryClient.invalidateQueries({ queryKey: ["operations"] });
    },
    onError: (err) => {
      toast({
        title: "GitOps sync failed",
        description: extractApiError(err, "Unable to trigger Argo CD sync"),
        variant: "error",
      });
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: ({ name, revision }: { name: string; revision: string }) =>
      rollbackGitOpsApplicationRequest(name, revision, selectedClusterId),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "GitOps rollback queued" : "Argo CD rollback initiated",
        description: res.message,
        variant: "success",
      });
      setRollbackTarget(null);
      setRollbackRevision("");
      queryClient.invalidateQueries({ queryKey: ["gitops-apps"] });
      queryClient.invalidateQueries({ queryKey: ["operations"] });
    },
    onError: (err) => {
      toast({
        title: "GitOps rollback failed",
        description: extractApiError(err, "Unable to trigger GitOps rollback"),
        variant: "error",
      });
    },
  });

  if (gitopsQuery.isLoading) return <PageLoadingSkeleton rows={4} />;
  if (gitopsQuery.error || !gitopsQuery.data) {
    return (
      <ErrorState
        message={extractApiError(gitopsQuery.error, "Failed to load GitOps status")}
        onRetry={() => gitopsQuery.refetch()}
      />
    );
  }

  const data = gitopsQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            GitOps & Argo CD Integration
          </h2>
          <p className="text-sm text-muted-foreground">
            Optional Argo CD sync visibility, drift detection, and Git-based rollbacks
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => gitopsQuery.refetch()}
          disabled={gitopsQuery.isFetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${gitopsQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border bg-card px-4 py-3 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div>
          <span className="font-medium text-foreground">Git Source-of-Truth Protection:</span>{" "}
          Deployments tagged with Argo CD tracking annotations automatically block
          conflicting direct Kubernetes mutations in KubeDeploy so Git remains authoritative.
        </div>
      </div>

      {!data.enabled || !data.installed ? (
        <EmptyState
          title={
            !data.enabled
              ? "Argo CD integration is disabled (optional)"
              : "No Argo CD installation detected"
          }
          description={`Argo CD is not required for core KubeDeploy features. To enable it, install Argo CD in namespace '${data.namespace}' and set ARGOCD_ENABLED=true (or gitops.argocd.enabled=true in Helm).`}
        />
      ) : data.applications.length === 0 ? (
        <EmptyState
          title="No Argo CD Applications found"
          description={`No Argo CD Application resources exist in namespace '${data.namespace}'.`}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.applications.map((app) => (
            <Card key={app.name}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 font-mono text-sm">
                      <GitBranch className="h-4 w-4 text-primary" />
                      {app.name}
                    </CardTitle>
                    <CardDescription className="mt-1 font-mono text-xs">
                      {app.repo_url} ({app.target_revision} · {app.path || "/"})
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge
                      variant={app.sync_status === "Synced" ? "secondary" : "danger"}
                    >
                      {app.sync_status}
                    </Badge>
                    <StatusBadge status={app.health_status} />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/30 p-2.5">
                  <div>
                    <span className="text-muted-foreground">Destination:</span>{" "}
                    <span className="font-mono">{app.dest_namespace}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Revision:</span>{" "}
                    <span className="font-mono">
                      {app.revision ? app.revision.slice(0, 10) : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Drift items:</span>{" "}
                    <span className="font-mono">{app.drift_count}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Reconciled:</span>{" "}
                    {formatRelativeTime(app.reconciled_at)}
                  </div>
                </div>

                {app.drift_resources.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-medium text-destructive">Detected Drift</p>
                    <div className="space-y-1">
                      {app.drift_resources.slice(0, 5).map((r, i) => (
                        <div
                          key={`${r.kind}-${r.name}-${i}`}
                          className="flex items-center justify-between rounded border px-2 py-1 font-mono"
                        >
                          <span>
                            {r.kind}/{r.name}
                          </span>
                          <span>{r.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {app.history.length > 0 && (
                  <div className="space-y-1">
                    <p className="flex items-center gap-1 font-medium text-muted-foreground">
                      <History className="h-3.5 w-3.5" /> Recent Git Revisions
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {app.history.slice(0, 4).map((h, i) => (
                        <Badge
                          key={`${h.id ?? i}-${h.revision}`}
                          variant="outline"
                          className="font-mono text-[11px]"
                        >
                          {h.revision?.slice(0, 8)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {canOperate && (
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={syncMutation.isPending}
                      onClick={() => syncMutation.mutate(app.name)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sync
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setRollbackTarget(app);
                        setRollbackRevision(app.history[1]?.revision ?? "");
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Git Rollback
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {rollbackTarget && (
        <Dialog
          open={Boolean(rollbackTarget)}
          onOpenChange={(open) => !open && setRollbackTarget(null)}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Git Rollback: {rollbackTarget.name}</DialogTitle>
              <DialogDescription>
                Specify the target Git commit SHA or tag from Argo CD history to reconcile.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="gitops-rev-input">Target Git Revision</Label>
                <Input
                  id="gitops-rev-input"
                  value={rollbackRevision}
                  onChange={(e) => setRollbackRevision(e.target.value)}
                  placeholder="Commit SHA or tag"
                  className="font-mono"
                />
              </div>
              {rollbackTarget.history.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {rollbackTarget.history.map((h, idx) =>
                    h.revision ? (
                      <Button
                        key={`${h.id ?? idx}-${h.revision}`}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="font-mono text-xs"
                        onClick={() => setRollbackRevision(h.revision ?? "")}
                      >
                        {h.revision.slice(0, 10)}
                      </Button>
                    ) : null
                  )}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRollbackTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!rollbackRevision.trim() || rollbackMutation.isPending}
                onClick={() =>
                  rollbackMutation.mutate({
                    name: rollbackTarget.name,
                    revision: rollbackRevision.trim(),
                  })
                }
              >
                {rollbackMutation.isPending ? "Rolling back..." : "Confirm Git Rollback"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
