import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { LayoutGrid, List, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { fetchDeployments, scaleDeploymentRequest } from "@/api/endpoints";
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

export function ApplicationsPage() {
  const { hasRole } = useAuth();
  const { selectedClusterId } = useCluster();
  const canScale = hasRole("admin", "developer");
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [viewMode, setViewMode] = React.useState<"cards" | "table">("cards");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [scaleTarget, setScaleTarget] = React.useState<Deployment | null>(null);
  const [desiredReplicas, setDesiredReplicas] = React.useState<number>(1);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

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
          description="Try adjusting your search query or status filter."
        />
      ) : viewMode === "cards" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((dep) => (
            <Card key={dep.name} className="flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/applications/${encodeURIComponent(dep.name)}`}
                    className="font-mono text-sm font-semibold hover:text-primary hover:underline"
                  >
                    {dep.name}
                  </Link>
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
                    {canScale && (
                      <Button
                        size="sm"
                        variant="outline"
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
                          {canScale && (
                            <Button
                              size="sm"
                              variant="outline"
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
