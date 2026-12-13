import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Box, CalendarClock, Layers, SlidersHorizontal } from "lucide-react";
import {
  fetchDeployment,
  fetchEvents,
  fetchPods,
  scaleDeploymentRequest,
} from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatDateTime, formatRelativeTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  const { hasRole } = useAuth();
  const { selectedClusterId } = useCluster();
  const canScale = hasRole("admin", "developer");
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [replicasInput, setReplicasInput] = React.useState<number>(1);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const deploymentQuery = useQuery({
    queryKey: ["deployment", name, selectedClusterId],
    queryFn: () => fetchDeployment(name, selectedClusterId),
    enabled: Boolean(name),
    refetchInterval: 8000,
  });

  React.useEffect(() => {
    if (deploymentQuery.data) {
      setReplicasInput(deploymentQuery.data.replicas.desired);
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

  const scaleMutation = useMutation({
    mutationFn: (replicas: number) =>
      scaleDeploymentRequest(name, replicas, selectedClusterId),
    onSuccess: (res) => {
      toast({
        title: res.job_id ? "Scaling queued for agent" : "Scaling accepted",
        description: res.job_id
          ? `Job ${res.job_id.slice(0, 8)} queued for ${res.deployment}.`
          : `${res.deployment} scaled to ${res.desired_replicas} replica(s).`,
        variant: "success",
      });
      setConfirmOpen(false);
      queryClient.invalidateQueries({ queryKey: ["deployment", name] });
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
  const relatedPods = (podsQuery.data?.pods ?? []).filter((pod) =>
    pod.name.startsWith(`${dep.name}-`)
  );
  const relatedEvents = (eventsQuery.data?.events ?? []).filter(
    (evt) =>
      evt.resource.name === dep.name ||
      evt.resource.name.startsWith(`${dep.name}-`)
  );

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
          <div className="flex items-center gap-3">
            <h2 className="font-mono text-xl font-semibold">{dep.name}</h2>
            <StatusBadge status={dep.status} />
          </div>
          <p className="text-xs text-muted-foreground">
            Namespace <span className="font-mono">{dep.namespace}</span> · Created{" "}
            {formatDateTime(dep.created_at)}
          </p>
        </div>
      </div>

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
              {canScale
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
                  disabled={!canScale || replicasInput <= 0}
                  onClick={() => setReplicasInput((v) => Math.max(0, v - 1))}
                >
                  -
                </Button>
                <Input
                  id="replicas"
                  type="number"
                  min={0}
                  max={10}
                  disabled={!canScale}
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
                  disabled={!canScale || replicasInput >= 10}
                  onClick={() => setReplicasInput((v) => Math.min(10, v + 1))}
                >
                  +
                </Button>
              </div>
            </div>

            <Button
              className="w-full"
              disabled={!canScale || scaleMutation.isPending}
              onClick={() => setConfirmOpen(true)}
            >
              Apply Scale ({replicasInput})
            </Button>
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
