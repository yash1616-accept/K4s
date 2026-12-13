import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { History, RefreshCw } from "lucide-react";
import { fetchOperations } from "@/api/endpoints";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState, ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";

export function OperationsPage() {
  const { selectedClusterId } = useCluster();
  const [statusFilter, setStatusFilter] = React.useState("ALL");

  const opsQuery = useQuery({
    queryKey: ["operations", selectedClusterId],
    queryFn: () => fetchOperations(selectedClusterId, 100),
    refetchInterval: 5000,
  });

  if (opsQuery.isLoading) return <PageLoadingSkeleton rows={4} />;
  if (opsQuery.error) {
    return (
      <ErrorState
        message={extractApiError(opsQuery.error, "Failed to load operation history")}
        onRetry={() => opsQuery.refetch()}
      />
    );
  }

  const operations = opsQuery.data?.operations ?? [];
  const filtered = operations.filter(
    (op) => statusFilter === "ALL" || op.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Operation History</h2>
          <p className="text-sm text-muted-foreground">
            PostgreSQL-backed asynchronous remote agent jobs with leases and expiration
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => opsQuery.refetch()}
          disabled={opsQuery.isFetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${opsQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {["ALL", "pending", "claimed", "succeeded", "failed", "expired", "uncertain"].map(
          (st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "default" : "outline"}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </Button>
          )
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No remote operations recorded"
          description="Scale or log operations queued for agent-managed clusters will appear here."
        />
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {filtered.map((op) => (
              <Card key={op.id}>
                <CardContent className="space-y-2 p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold">
                      <History className="h-3.5 w-3.5 text-primary" />
                      {op.operation_type}
                    </span>
                    <StatusBadge
                      status={
                        op.status === "succeeded"
                          ? "SUCCESS"
                          : op.status === "failed" || op.status === "uncertain"
                          ? "FAILED"
                          : op.status === "expired"
                          ? "Warning"
                          : "Progressing"
                      }
                    />
                  </div>
                  <p className="text-muted-foreground">
                    Cluster: <span className="font-mono">{op.cluster_name ?? op.cluster_id}</span> ·
                    Attempts: {op.attempt_count}/{op.max_attempts}
                  </p>
                  <p className="break-all font-mono text-[11px] text-muted-foreground">
                    {JSON.stringify(op.payload)}
                  </p>
                  {op.error_message && (
                    <p className="text-destructive">{op.error_message}</p>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Created {formatDateTime(op.created_at)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="hidden md:block">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Operation</th>
                      <th className="px-4 py-3 font-medium">Cluster</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Attempts</th>
                      <th className="px-4 py-3 font-medium">Payload</th>
                      <th className="px-4 py-3 font-medium">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filtered.map((op) => (
                      <tr key={op.id} className="hover:bg-muted/40">
                        <td className="px-4 py-3 font-mono text-xs font-medium">
                          {op.operation_type}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {op.cluster_name ?? `#${op.cluster_id}`}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {op.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {op.attempt_count}/{op.max_attempts}
                        </td>
                        <td className="max-w-xs truncate px-4 py-3 font-mono text-xs text-muted-foreground">
                          {op.error_message ? op.error_message : JSON.stringify(op.payload)}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateTime(op.created_at)}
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
