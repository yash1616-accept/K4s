import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Copy,
  Cpu,
  HardDrive,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Server,
  ShieldOff,
  Terminal,
} from "lucide-react";
import {
  fetchNodes,
  issueEnrollmentTokenRequest,
  registerClusterRequest,
  revokeClusterRequest,
  rotateCredentialRequest,
} from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { cn, extractApiError, formatRelativeTime } from "@/lib/utils";
import type { ClusterNode, ClusterRecord } from "@/types/api";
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
import { BlurFade, SpotlightCard } from "@/components/ui/react-bits";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageLoadingSkeleton,
} from "@/components/ui/state-views";

const registerSchema = z.object({
  name: z
    .string()
    .min(2, "Minimum 2 characters")
    .max(100)
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, "Alphanumeric, ., _, - only"),
  mode: z.enum(["agent", "direct"]),
  namespace: z.string().min(1, "Namespace required").max(100),
  description: z.string().max(255).optional(),
});

type RegisterValues = z.infer<typeof registerSchema>;

function buildAgentCommand(
  method: "cli" | "helm" | "docker",
  origin: string,
  token: string,
  namespace = "workloads"
): string {
  const safeToken = token || "<ENROLLMENT_TOKEN>";
  const dockerOrigin = origin.replace(
    /^(https?:\/\/)(localhost|127\.0\.0\.1)(:\d+)?/i,
    "$1host.docker.internal$3"
  );
  if (method === "cli") {
    return `python kubedeploy.py connect-agent --token ${safeToken} --url ${dockerOrigin} --namespace ${namespace}`;
  }
  if (method === "helm") {
    return [
      "helm upgrade --install kubedeploy-agent oci://ghcr.io/yash1616-accept/charts/kubedeploy-agent \\",
      "  --namespace kubedeploy-agent --create-namespace \\",
      `  --set controlPlaneUrl="${origin}" \\`,
      `  --set workloadsNamespace="${namespace}" \\`,
      `  --set enrollmentToken="${safeToken}"`,
    ].join("\n");
  }
  return [
    "docker run --rm --name kubedeploy-agent --add-host host.docker.internal:host-gateway \\",
    `  -e CONTROL_PLANE_URL=${dockerOrigin} \\`,
    `  -e ENROLLMENT_TOKEN=${safeToken} \\`,
    `  -e CLUSTER_NAMESPACE=${namespace} \\`,
    "  -e K8S_IN_CLUSTER=false \\",
    "  -e KUBECONFIG=/tmp/kubeconfig \\",
    "  -v ~/.kube/config:/tmp/kubeconfig:ro \\",
    "  ghcr.io/yash1616-accept/kubedeploy-agent:0.5.0",
  ].join("\n");
}

export function ClusterPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("admin");
  const {
    clusters,
    selectedClusterId,
    setSelectedClusterId,
    refetchClusters,
  } = useCluster();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedNode, setSelectedNode] = React.useState<ClusterNode | null>(null);
  const [onboardOpen, setOnboardOpen] = React.useState(false);
  const [connectMethod, setConnectMethod] = React.useState<"helm" | "cli" | "docker">(
    "helm"
  );
  const [issuedSecret, setIssuedSecret] = React.useState<{
    title: string;
    token: string;
    label: string;
    namespace?: string;
    isEnrollmentToken?: boolean;
  } | null>(null);
  const [revokeTarget, setRevokeTarget] = React.useState<ClusterRecord | null>(null);

  React.useEffect(() => {
    if (searchParams.get("connect") === "1" && isAdmin) {
      setOnboardOpen(true);
      searchParams.delete("connect");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, isAdmin]);

  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "http://localhost:8080";

  const nodesQuery = useQuery({
    queryKey: ["nodes", selectedClusterId],
    queryFn: () => fetchNodes(selectedClusterId),
    refetchInterval: 15000,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      mode: "agent",
      namespace: "workloads",
      description: "",
    },
  });

  const registerMutation = useMutation({
    mutationFn: (values: RegisterValues) => registerClusterRequest(values),
    onSuccess: (res) => {
      toast({
        title: "Cluster registered",
        description: `${res.cluster.name} (${res.cluster.mode}) is ready.`,
        variant: "success",
      });
      setOnboardOpen(false);
      reset();
      refetchClusters();
      queryClient.invalidateQueries({ queryKey: ["clusters"] });
      if (res.enrollment_token) {
        setIssuedSecret({
          title: `Enrollment Token for ${res.cluster.name}`,
          token: res.enrollment_token,
          label: "One-time enrollment token (expires in 15m)",
          namespace: res.cluster.namespace,
          isEnrollmentToken: true,
        });
      }
    },
    onError: (err) => {
      toast({
        title: "Registration failed",
        description: extractApiError(err, "Unable to register cluster"),
        variant: "error",
      });
    },
  });

  const tokenMutation = useMutation({
    mutationFn: (clusterId: number) => issueEnrollmentTokenRequest(clusterId),
    onSuccess: (res) => {
      setIssuedSecret({
        title: "New Enrollment Token",
        token: res.enrollment_token,
        label: "One-time enrollment token",
        isEnrollmentToken: true,
      });
    },
    onError: (err) => {
      toast({
        title: "Token issue failed",
        description: extractApiError(err),
        variant: "error",
      });
    },
  });

  const rotateMutation = useMutation({
    mutationFn: (clusterId: number) => rotateCredentialRequest(clusterId),
    onSuccess: (res) => {
      setIssuedSecret({
        title: "Rotated Agent Credential",
        token: res.agent_token,
        label: `Scoped agent token (prefix ${res.token_prefix})`,
        isEnrollmentToken: false,
      });
      refetchClusters();
    },
    onError: (err) => {
      toast({
        title: "Rotation failed",
        description: extractApiError(err),
        variant: "error",
      });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (clusterId: number) => revokeClusterRequest(clusterId),
    onSuccess: (res) => {
      toast({
        title: "Agent revoked",
        description: `${res.name} credentials have been deactivated.`,
        variant: "success",
      });
      setRevokeTarget(null);
      refetchClusters();
    },
    onError: (err) => {
      toast({
        title: "Revocation failed",
        description: extractApiError(err),
        variant: "error",
      });
      setRevokeTarget(null);
    },
  });

  if (nodesQuery.isLoading) return <PageLoadingSkeleton rows={3} />;
  if (nodesQuery.error) {
    return (
      <ErrorState
        message={extractApiError(nodesQuery.error, "Failed to load cluster nodes")}
        onRetry={() => nodesQuery.refetch()}
      />
    );
  }

  const nodes = nodesQuery.data?.nodes ?? [];
  const activeNode =
    selectedNode && nodes.find((n) => n.name === selectedNode.name)
      ? nodes.find((n) => n.name === selectedNode.name)!
      : nodes[0] ?? null;

  const sampleCommand = buildAgentCommand(
    connectMethod,
    origin,
    issuedSecret?.isEnrollmentToken ? issuedSecret.token : "<ENROLLMENT_TOKEN>",
    issuedSecret?.namespace ?? "workloads"
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Cluster Management</h2>
          <p className="text-sm text-muted-foreground">
            {nodesQuery.data?.ready ?? 0} of {nodes.length} nodes Ready
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button size="sm" onClick={() => setOnboardOpen(true)}>
              <Plus className="h-4 w-4" />
              Onboard Cluster
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              nodesQuery.refetch();
              refetchClusters();
            }}
            disabled={nodesQuery.isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${nodesQuery.isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* Cluster Connection Section */}
      <BlurFade>
        <SpotlightCard>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Link2 className="h-4 w-4 text-primary" />
                  Cluster Connection Center
                </CardTitle>
                <CardDescription className="text-xs">
                  Connect any Kubernetes cluster (Kind, EKS, GKE, AKS, k3s, or bare-metal)
                  over outbound HTTPS without exposing its Kubernetes API publicly.
                </CardDescription>
              </div>
              {isAdmin && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setOnboardOpen(true)}
                  className="shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Connect New Cluster
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="font-semibold text-foreground">
                  1. Register & Mint Token
                </p>
                <p className="mt-1 text-muted-foreground">
                  {isAdmin
                    ? "Click Onboard Cluster (Agent Mode) to generate a one-time 15-minute kde_ enrollment token."
                    : "Ask a KubeDeploy Admin to register a cluster and share an enrollment token."}
                </p>
              </div>
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="font-semibold text-foreground">
                  2. Start Cluster Agent
                </p>
                <p className="mt-1 text-muted-foreground">
                  Deploy <span className="font-mono">kubedeploy-agent</span> inside the
                  target cluster via Helm, CLI, or Docker. It dials home outbound only.
                </p>
              </div>
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="font-semibold text-foreground">
                  3. Select & Operate
                </p>
                <p className="mt-1 text-muted-foreground">
                  Once status turns{" "}
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> online
                  </span>
                  , switch clusters from the header selector anytime.
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/25 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Terminal className="h-3.5 w-3.5 text-primary" />
                  <span>Agent Installation Command</span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ["helm", "Helm Chart"],
                      ["cli", "CLI Launcher"],
                      ["docker", "Docker"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setConnectMethod(key)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                        connectMethod === key
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-[11px]"
                    onClick={async () => {
                      await navigator.clipboard.writeText(sampleCommand);
                      toast({ title: "Copied command to clipboard", variant: "success" });
                    }}
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </Button>
                </div>
              </div>
              <pre className="overflow-x-auto rounded-md border bg-background/90 p-2.5 font-mono text-[11px] leading-relaxed">
                {sampleCommand}
              </pre>
            </div>
          </CardContent>
        </SpotlightCard>
      </BlurFade>

      {/* Managed Clusters & Agent Onboarding */}
      {clusters.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Registered Clusters ({clusters.length})</CardTitle>
            <CardDescription>
              Select a cluster to inspect its live or snapshot state
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {clusters.map((c) => (
              <div
                key={c.id}
                className="flex flex-col gap-3 rounded-lg border p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedClusterId(c.id)}
                      className="font-mono font-semibold hover:text-primary hover:underline"
                    >
                      {c.name}
                    </button>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {c.mode}
                    </Badge>
                    <StatusBadge
                      status={
                        c.effective_status === "online"
                          ? "Healthy"
                          : c.effective_status === "offline" || c.effective_status === "revoked"
                          ? "Degraded"
                          : "Pending"
                      }
                    />
                    {selectedClusterId === c.id && (
                      <Badge variant="default" className="text-[10px]">
                        Active
                      </Badge>
                    )}
                  </div>
                  <p className="text-muted-foreground">
                    Namespace: <span className="font-mono">{c.namespace}</span> · Heartbeat:{" "}
                    {formatRelativeTime(c.last_heartbeat_at)}
                    {c.agent_version ? ` · Agent v${c.agent_version}` : ""}
                  </p>
                </div>

                {isAdmin && c.mode === "agent" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => tokenMutation.mutate(c.id)}
                      disabled={c.status === "revoked"}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      New Token
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => rotateMutation.mutate(c.id)}
                      disabled={c.status === "revoked"}
                    >
                      Rotate Key
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setRevokeTarget(c)}
                      disabled={c.status === "revoked"}
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      Revoke
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Nodes List */}
      {nodes.length === 0 ? (
        <EmptyState
          title="No cluster nodes found"
          description="If you selected a newly onboarded agent cluster, start the agent to push its initial snapshot."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            {/* Mobile Cards */}
            <div className="space-y-3 md:hidden">
              {nodes.map((node) => {
                const selected = activeNode?.name === node.name;
                return (
                  <Card
                    key={node.name}
                    onClick={() => setSelectedNode(node)}
                    className={`cursor-pointer transition-colors ${
                      selected ? "border-primary bg-primary/5" : ""
                    }`}
                  >
                    <CardContent className="space-y-2 p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono font-semibold">
                          {node.name}
                        </span>
                        <StatusBadge status={node.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {node.role}
                        </Badge>
                        <span className="font-mono">{node.kubernetes_version}</span>
                        <span>
                          {node.cpu} CPU · {node.memory}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Desktop Table */}
            <Card className="hidden md:block">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-medium">Node</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Role</th>
                        <th className="px-4 py-3 font-medium">Version</th>
                        <th className="px-4 py-3 font-medium">Capacity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {nodes.map((node) => {
                        const selected = activeNode?.name === node.name;
                        return (
                          <tr
                            key={node.name}
                            onClick={() => setSelectedNode(node)}
                            className={`cursor-pointer transition-colors hover:bg-muted/40 ${
                              selected ? "bg-primary/5" : ""
                            }`}
                          >
                            <td className="px-4 py-3 font-mono text-xs font-medium">
                              {node.name}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={node.status} />
                            </td>
                            <td className="px-4 py-3">
                              <Badge variant="outline" className="font-mono text-[11px]">
                                {node.role}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                              {node.kubernetes_version}
                            </td>
                            <td className="px-4 py-3 text-xs text-muted-foreground">
                              {node.cpu} CPU · {node.memory}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>

          {activeNode && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Server className="h-4 w-4 text-primary" />
                  Node Details
                </CardTitle>
                <CardDescription className="font-mono text-xs">
                  {activeNode.name}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge status={activeNode.status} />
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Role</span>
                  <span className="font-mono">{activeNode.role}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Kubelet Version</span>
                  <span className="font-mono">{activeNode.kubernetes_version}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Architecture</span>
                  <span className="font-mono">{activeNode.architecture}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">OS Image</span>
                  <span className="text-right font-mono">{activeNode.os}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-md border bg-muted/30 p-2.5">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Cpu className="h-3.5 w-3.5" />
                      <span>CPU</span>
                    </div>
                    <p className="mt-1 font-mono text-sm font-semibold">
                      {activeNode.cpu}
                    </p>
                  </div>
                  <div className="rounded-md border bg-muted/30 p-2.5">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <HardDrive className="h-3.5 w-3.5" />
                      <span>Memory</span>
                    </div>
                    <p className="mt-1 font-mono text-sm font-semibold">
                      {activeNode.memory}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Onboard Cluster Modal */}
      <Dialog open={onboardOpen} onOpenChange={setOnboardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Onboard Kubernetes Cluster</DialogTitle>
            <DialogDescription>
              Register a remote agent-connected cluster or direct local cluster.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={handleSubmit((vals) => registerMutation.mutate(vals))}
            className="mt-3 space-y-3"
            noValidate
          >
            <div className="space-y-1">
              <Label htmlFor="cluster-name">Cluster Name</Label>
              <Input id="cluster-name" placeholder="prod-eu-west" {...register("name")} />
              {errors.name && (
                <p className="text-xs text-destructive">{errors.name.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="cluster-mode">Connectivity Mode</Label>
              <select
                id="cluster-mode"
                {...register("mode")}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="agent">agent (Outbound agent connection)</option>
                <option value="direct">direct (Local kubeconfig / in-cluster)</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cluster-ns">Managed Namespace</Label>
              <Input id="cluster-ns" {...register("namespace")} />
              {errors.namespace && (
                <p className="text-xs text-destructive">{errors.namespace.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="cluster-desc">Description (optional)</Label>
              <Input id="cluster-desc" {...register("description")} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOnboardOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={registerMutation.isPending}>
                {registerMutation.isPending ? "Registering..." : "Register Cluster"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Issued Token Display */}
      {issuedSecret && (
        <Dialog open={Boolean(issuedSecret)} onOpenChange={() => setIssuedSecret(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{issuedSecret.title}</DialogTitle>
              <DialogDescription>
                {issuedSecret.label}. Copy this now—it will not be shown again.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-3 space-y-3 text-xs">
              <div className="rounded-md border bg-muted/40 p-3 font-mono break-all">
                {issuedSecret.token}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(issuedSecret.token);
                  toast({ title: "Copied token to clipboard", variant: "success" });
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Token
              </Button>

              {issuedSecret.isEnrollmentToken && (
                <div className="space-y-1.5 border-t pt-3">
                  <p className="font-medium text-foreground">
                    Quick Connect Command ({connectMethod.toUpperCase()})
                  </p>
                  <pre className="overflow-x-auto rounded-md border bg-muted/30 p-2.5 font-mono text-[11px] leading-relaxed">
                    {buildAgentCommand(
                      connectMethod,
                      origin,
                      issuedSecret.token,
                      issuedSecret.namespace ?? "workloads"
                    )}
                  </pre>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(
                        buildAgentCommand(
                          connectMethod,
                          origin,
                          issuedSecret.token,
                          issuedSecret.namespace ?? "workloads"
                        )
                      );
                      toast({ title: "Copied connect command", variant: "success" });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Connect Command
                  </Button>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => setIssuedSecret(null)}>
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Revoke Agent Confirmation */}
      {revokeTarget && (
        <ConfirmDialog
          open={Boolean(revokeTarget)}
          onOpenChange={(open) => {
            if (!open) setRevokeTarget(null);
          }}
          title={`Revoke ${revokeTarget.name}?`}
          description="This immediately invalidates all active agent credentials for this cluster."
          confirmLabel="Revoke Agent"
          destructive
          loading={revokeMutation.isPending}
          onConfirm={() => revokeMutation.mutate(revokeTarget.id)}
        />
      )}
    </div>
  );
}
