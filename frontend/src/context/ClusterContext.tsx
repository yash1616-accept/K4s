import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchClusters } from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import type { ClusterRecord } from "@/types/api";

interface ClusterContextValue {
  clusters: ClusterRecord[];
  selectedClusterId: number | null;
  selectedCluster: ClusterRecord | null;
  setSelectedClusterId: (clusterId: number | null) => void;
  refetchClusters: () => void;
}

const ClusterContext = React.createContext<ClusterContextValue | null>(null);

export function ClusterProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [selectedClusterId, setSelectedClusterId] = React.useState<number | null>(null);

  const clustersQuery = useQuery({
    queryKey: ["clusters"],
    queryFn: fetchClusters,
    enabled: isAuthenticated,
    refetchInterval: 20000,
  });

  const clusters = clustersQuery.data?.clusters ?? [];
  const selectedCluster =
    selectedClusterId != null
      ? clusters.find((c) => c.id === selectedClusterId) ?? null
      : null;

  return (
    <ClusterContext.Provider
      value={{
        clusters,
        selectedClusterId,
        selectedCluster,
        setSelectedClusterId,
        refetchClusters: () => {
          clustersQuery.refetch();
        },
      }}
    >
      {children}
    </ClusterContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCluster() {
  const ctx = React.useContext(ClusterContext);
  if (!ctx) {
    return {
      clusters: [] as ClusterRecord[],
      selectedClusterId: null,
      selectedCluster: null,
      setSelectedClusterId: () => {},
      refetchClusters: () => {},
    };
  }
  return ctx;
}
