import { useQuery } from "@tanstack/react-query";
import { Network, RefreshCw } from "lucide-react";
import { fetchServices } from "@/api/endpoints";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatRelativeTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";

export function ServicesPage() {
  const { selectedClusterId } = useCluster();
  const servicesQuery = useQuery({
    queryKey: ["services", selectedClusterId],
    queryFn: () => fetchServices(selectedClusterId),
    refetchInterval: 15000,
  });

  if (servicesQuery.isLoading) return <PageLoadingSkeleton rows={3} />;
  if (servicesQuery.error) {
    return (
      <ErrorState
        message={extractApiError(servicesQuery.error, "Failed to load services")}
        onRetry={() => servicesQuery.refetch()}
      />
    );
  }

  const services = servicesQuery.data?.services ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Services</h2>
          <p className="text-sm text-muted-foreground">
            Kubernetes networking services in the{" "}
            <span className="font-mono">workloads</span> namespace
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => servicesQuery.refetch()}
          disabled={servicesQuery.isFetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${servicesQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </div>

      {services.length === 0 ? (
        <EmptyState
          title="No services found"
          description="No Kubernetes services are currently defined in workloads."
        />
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {services.map((svc) => (
              <Card key={svc.name}>
                <CardContent className="space-y-2.5 p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold">
                      <Network className="h-3.5 w-3.5 text-primary" />
                      {svc.name}
                    </span>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {svc.type}
                    </Badge>
                  </div>
                  <p className="font-mono text-muted-foreground">
                    ClusterIP: {svc.cluster_ip ?? "—"} · {formatRelativeTime(svc.created_at)}
                  </p>
                  <p className="font-mono">
                    Ports:{" "}
                    {svc.ports.length === 0
                      ? "—"
                      : svc.ports
                          .map(
                            (p) =>
                              `${p.port}:${p.target_port}/${p.protocol}${
                                p.node_port ? ` (NodePort ${p.node_port})` : ""
                              }`
                          )
                          .join(", ")}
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
                      <th className="px-4 py-3 font-medium">Name</th>
                      <th className="px-4 py-3 font-medium">Type</th>
                      <th className="px-4 py-3 font-medium">Cluster IP</th>
                      <th className="px-4 py-3 font-medium">Ports</th>
                      <th className="px-4 py-3 font-medium">Selectors</th>
                      <th className="px-4 py-3 font-medium">Age</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {services.map((svc) => (
                      <tr key={svc.name} className="hover:bg-muted/40">
                        <td className="px-4 py-3 font-mono text-xs font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            <Network className="h-3.5 w-3.5 text-primary" />
                            {svc.name}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {svc.type}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {svc.cluster_ip ?? "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {svc.ports.length === 0
                            ? "—"
                            : svc.ports
                                .map(
                                  (p) =>
                                    `${p.port}:${p.target_port}/${p.protocol}${
                                      p.node_port ? ` (NodePort ${p.node_port})` : ""
                                    }`
                                )
                                .join(", ")}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {Object.keys(svc.selector).length === 0 ? (
                              <span className="text-xs text-muted-foreground">—</span>
                            ) : (
                              Object.entries(svc.selector).map(([k, v]) => (
                                <Badge
                                  key={k}
                                  variant="secondary"
                                  className="font-mono text-[11px]"
                                >
                                  {k}={v}
                                </Badge>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {formatRelativeTime(svc.created_at)}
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
