import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { RefreshCw, Search } from "lucide-react";
import { fetchPods } from "@/api/endpoints";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState, ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";

export function PodsPage() {
  const { selectedClusterId } = useCluster();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");

  const podsQuery = useQuery({
    queryKey: ["pods", selectedClusterId],
    queryFn: () => fetchPods(undefined, selectedClusterId),
    refetchInterval: 10000,
  });

  if (podsQuery.isLoading) return <PageLoadingSkeleton rows={5} />;
  if (podsQuery.error) {
    return (
      <ErrorState
        message={extractApiError(podsQuery.error, "Failed to load pods")}
        onRetry={() => podsQuery.refetch()}
      />
    );
  }

  const pods = podsQuery.data?.pods ?? [];
  const filtered = pods.filter((pod) => {
    const matchesSearch =
      pod.name.toLowerCase().includes(search.toLowerCase()) ||
      (pod.node ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (pod.pod_ip ?? "").toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "ALL" || pod.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Pods</h2>
          <p className="text-sm text-muted-foreground">
            {pods.length} pod(s) running in the{" "}
            <span className="font-mono">workloads</span> namespace
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => podsQuery.refetch()}
          disabled={podsQuery.isFetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${podsQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pod name, node, or Pod IP..."
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "Running", "Pending", "Failed"].map((status) => (
            <Button
              key={status}
              size="sm"
              variant={statusFilter === status ? "default" : "outline"}
              onClick={() => setStatusFilter(status)}
            >
              {status}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching pods"
          description="No pods matched the current search or status filter."
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((pod) => (
              <Card key={pod.name}>
                <CardContent className="space-y-3 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/pods/${encodeURIComponent(pod.name)}`}
                      className="break-all font-mono font-semibold hover:text-primary hover:underline"
                    >
                      {pod.name}
                    </Link>
                    <StatusBadge status={pod.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                    <span>Ready: {pod.ready ? "Yes" : "No"}</span>
                    <span>Restarts: {pod.restart_count}</span>
                    <span className="truncate font-mono">
                      Node: {pod.node ?? "—"}
                    </span>
                    <span className="truncate font-mono">
                      IP: {pod.pod_ip ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-1">
                      {pod.containers.map((c) => (
                        <StatusBadge key={c.name} status={c.state} />
                      ))}
                    </div>
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/pods/${encodeURIComponent(pod.name)}`}>
                        Logs & Details
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Desktop Table */}
          <Card className="hidden md:block">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Pod</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Ready</th>
                      <th className="px-4 py-3 font-medium">Containers</th>
                      <th className="px-4 py-3 font-medium">Restarts</th>
                      <th className="px-4 py-3 font-medium">Node</th>
                      <th className="px-4 py-3 font-medium">Pod IP</th>
                      <th className="px-4 py-3 font-medium text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filtered.map((pod) => (
                      <tr key={pod.name} className="hover:bg-muted/40">
                        <td className="px-4 py-3 font-mono text-xs font-medium">
                          <Link
                            to={`/pods/${encodeURIComponent(pod.name)}`}
                            className="hover:text-primary hover:underline"
                          >
                            {pod.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={pod.status} />
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {pod.ready ? "Yes" : "No"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {pod.containers.map((c) => (
                              <StatusBadge key={c.name} status={c.state} />
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {pod.restart_count}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {pod.node ?? "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {pod.pod_ip ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button size="sm" variant="outline" asChild>
                            <Link to={`/pods/${encodeURIComponent(pod.name)}`}>
                              Logs & Details
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
