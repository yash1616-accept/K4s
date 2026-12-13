import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import { fetchEvents } from "@/api/endpoints";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError, formatDateTime, formatRelativeTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState, ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";

export function EventsPage() {
  const { selectedClusterId } = useCluster();
  const [typeFilter, setTypeFilter] = React.useState<"ALL" | "Normal" | "Warning">("ALL");
  const [search, setSearch] = React.useState("");

  const eventsQuery = useQuery({
    queryKey: ["events", selectedClusterId],
    queryFn: () => fetchEvents(selectedClusterId),
    refetchInterval: 10000,
  });

  if (eventsQuery.isLoading) return <PageLoadingSkeleton rows={5} />;
  if (eventsQuery.error) {
    return (
      <ErrorState
        message={extractApiError(eventsQuery.error, "Failed to load events")}
        onRetry={() => eventsQuery.refetch()}
      />
    );
  }

  const events = eventsQuery.data?.events ?? [];
  const filtered = events.filter((evt) => {
    const matchesType = typeFilter === "ALL" || evt.type === typeFilter;
    const matchesSearch =
      evt.reason.toLowerCase().includes(search.toLowerCase()) ||
      evt.message.toLowerCase().includes(search.toLowerCase()) ||
      evt.resource.name.toLowerCase().includes(search.toLowerCase());
    return matchesType && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Kubernetes Events</h2>
          <p className="text-sm text-muted-foreground">
            Timeline of cluster events in the{" "}
            <span className="font-mono">workloads</span> namespace
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => eventsQuery.refetch()}
          disabled={eventsQuery.isFetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${eventsQuery.isFetching ? "animate-spin" : ""}`}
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
            placeholder="Search reason, resource, or event message..."
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5">
          {(["ALL", "Normal", "Warning"] as const).map((t) => (
            <Button
              key={t}
              size="sm"
              variant={typeFilter === t ? "default" : "outline"}
              onClick={() => setTypeFilter(t)}
            >
              {t}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching events"
          description="No Kubernetes events matched your current filter."
        />
      ) : (
        <Card>
          <CardContent className="divide-y p-0">
            {filtered.map((evt, idx) => (
              <div
                key={`${evt.resource.kind}-${evt.resource.name}-${evt.reason}-${idx}`}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={evt.type} />
                    <span className="text-sm font-medium">{evt.reason}</span>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {evt.resource.kind}/{evt.resource.name}
                    </Badge>
                    {evt.count > 1 && (
                      <Badge variant="secondary" className="text-[11px]">
                        x{evt.count}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{evt.message}</p>
                </div>
                <div className="shrink-0 text-right text-xs text-muted-foreground">
                  <p>{formatRelativeTime(evt.timestamp)}</p>
                  <p className="text-[11px]">{formatDateTime(evt.timestamp)}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
