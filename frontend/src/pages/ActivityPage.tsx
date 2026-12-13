import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import { fetchActivity } from "@/api/endpoints";
import { extractApiError, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState, ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";

export function ActivityPage() {
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");

  const activityQuery = useQuery({
    queryKey: ["activity", 100],
    queryFn: () => fetchActivity(100),
    refetchInterval: 15000,
  });

  if (activityQuery.isLoading) return <PageLoadingSkeleton rows={5} />;
  if (activityQuery.error) {
    return (
      <ErrorState
        message={extractApiError(activityQuery.error, "Failed to load activity logs")}
        onRetry={() => activityQuery.refetch()}
      />
    );
  }

  const logs = activityQuery.data?.activities ?? [];
  const filtered = logs.filter((item) => {
    const matchesSearch =
      item.username.toLowerCase().includes(search.toLowerCase()) ||
      item.action.toLowerCase().includes(search.toLowerCase()) ||
      item.resource.toLowerCase().includes(search.toLowerCase()) ||
      (item.details ?? "").toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "ALL" || item.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Activity Logs</h2>
          <p className="text-sm text-muted-foreground">
            Administrator audit log of platform mutations
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => activityQuery.refetch()}
          disabled={activityQuery.isFetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${activityQuery.isFetching ? "animate-spin" : ""}`}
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
            placeholder="Search user, action, resource, or details..."
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "ACCEPTED", "SUCCESS", "FAILED"].map((status) => (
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
          title="No matching activity logs"
          description="Platform mutations such as scaling or user changes will appear here."
        />
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {filtered.map((item) => (
              <Card key={item.id}>
                <CardContent className="space-y-2 p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold">{item.action}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">{item.username}</span>{" "}
                    on <span className="font-mono">{item.resource}</span>
                  </p>
                  {item.details && (
                    <p className="text-muted-foreground">{item.details}</p>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    {formatDateTime(item.created_at)}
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
                      <th className="px-4 py-3 font-medium">Time</th>
                      <th className="px-4 py-3 font-medium">User</th>
                      <th className="px-4 py-3 font-medium">Action</th>
                      <th className="px-4 py-3 font-medium">Resource</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filtered.map((item) => (
                      <tr key={item.id} className="hover:bg-muted/40">
                        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateTime(item.created_at)}
                        </td>
                        <td className="px-4 py-3 font-medium text-xs">{item.username}</td>
                        <td className="px-4 py-3 font-mono text-xs">{item.action}</td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {item.resource}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={item.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {item.details ?? "—"}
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
