import { apiClient } from "./client";
import type {
  ActivityResponse,
  ClusterCreateResponse,
  ClusterInfo,
  ClusterRecord,
  ClustersResponse,
  CredentialRotateResponse,
  Deployment,
  DeploymentsResponse,
  EnrollmentTokenResponse,
  EventsResponse,
  HealthResponse,
  NodesResponse,
  OperationJob,
  OperationsResponse,
  Pod,
  PodLogsResponse,
  PodsResponse,
  ScaleDeploymentResponse,
  ServicesResponse,
  TokenResponse,
  User,
  UserRole,
  UsersResponse,
} from "@/types/api";

function clusterParams(clusterId?: number | null) {
  return clusterId != null ? { cluster_id: clusterId } : undefined;
}

export async function loginRequest(username: string, password: string): Promise<TokenResponse> {
  const params = new URLSearchParams();
  params.append("username", username);
  params.append("password", password);
  const { data } = await apiClient.post<TokenResponse>("/api/auth/login", params, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  return data;
}

export async function fetchCurrentUser(): Promise<User> {
  const { data } = await apiClient.get<User>("/api/auth/me");
  return data;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const { data } = await apiClient.get<HealthResponse>("/api/health");
  return data;
}

export async function fetchClusterInfo(): Promise<ClusterInfo> {
  const { data } = await apiClient.get<ClusterInfo>("/api/cluster/info");
  return data;
}

export async function fetchNodes(clusterId?: number | null): Promise<NodesResponse> {
  const { data } = await apiClient.get<NodesResponse>("/api/cluster/nodes", {
    params: clusterParams(clusterId),
  });
  return data;
}

export async function fetchDeployments(
  clusterId?: number | null
): Promise<DeploymentsResponse> {
  const { data } = await apiClient.get<DeploymentsResponse>("/api/deployments", {
    params: clusterParams(clusterId),
  });
  return data;
}

export async function fetchDeployment(
  name: string,
  clusterId?: number | null
): Promise<Deployment> {
  const { data } = await apiClient.get<Deployment>(
    `/api/deployments/${encodeURIComponent(name)}`,
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function scaleDeploymentRequest(
  name: string,
  replicas: number,
  clusterId?: number | null
): Promise<ScaleDeploymentResponse> {
  const { data } = await apiClient.post<ScaleDeploymentResponse>(
    `/api/deployments/${encodeURIComponent(name)}/scale`,
    { replicas },
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function fetchPods(
  labelSelector?: string,
  clusterId?: number | null
): Promise<PodsResponse> {
  const { data } = await apiClient.get<PodsResponse>("/api/pods", {
    params: {
      ...(labelSelector ? { label_selector: labelSelector } : {}),
      ...(clusterId != null ? { cluster_id: clusterId } : {}),
    },
  });
  return data;
}

export async function fetchPod(
  name: string,
  clusterId?: number | null
): Promise<Pod> {
  const { data } = await apiClient.get<Pod>(`/api/pods/${encodeURIComponent(name)}`, {
    params: clusterParams(clusterId),
  });
  return data;
}

export async function fetchPodLogs(
  name: string,
  options: {
    tailLines?: number;
    container?: string;
    previous?: boolean;
    clusterId?: number | null;
  }
): Promise<PodLogsResponse> {
  const { data } = await apiClient.get<PodLogsResponse>(
    `/api/pods/${encodeURIComponent(name)}/logs`,
    {
      params: {
        tail_lines: options.tailLines ?? 100,
        ...(options.container ? { container: options.container } : {}),
        previous: options.previous ?? false,
        ...(options.clusterId != null ? { cluster_id: options.clusterId } : {}),
      },
    }
  );
  return data;
}

export async function fetchEvents(clusterId?: number | null): Promise<EventsResponse> {
  const { data } = await apiClient.get<EventsResponse>("/api/events", {
    params: clusterParams(clusterId),
  });
  return data;
}

export async function fetchServices(clusterId?: number | null): Promise<ServicesResponse> {
  const { data } = await apiClient.get<ServicesResponse>("/api/services", {
    params: clusterParams(clusterId),
  });
  return data;
}

export async function fetchActivity(limit = 50): Promise<ActivityResponse> {
  const { data } = await apiClient.get<ActivityResponse>("/api/activity", {
    params: { limit },
  });
  return data;
}

export async function fetchUsers(): Promise<UsersResponse> {
  const { data } = await apiClient.get<UsersResponse>("/api/users");
  return data;
}

export async function createUserRequest(payload: {
  username: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<User> {
  const { data } = await apiClient.post<User>("/api/users", payload);
  return data;
}

export async function updateUserRequest(
  userId: number,
  payload: { role?: UserRole; is_active?: boolean }
): Promise<User> {
  const { data } = await apiClient.patch<User>(`/api/users/${userId}`, payload);
  return data;
}

export async function fetchClusters(): Promise<ClustersResponse> {
  const { data } = await apiClient.get<ClustersResponse>("/api/clusters");
  return data;
}

export async function registerClusterRequest(payload: {
  name: string;
  mode: "direct" | "agent";
  namespace: string;
  description?: string;
}): Promise<ClusterCreateResponse> {
  const { data } = await apiClient.post<ClusterCreateResponse>("/api/clusters", payload);
  return data;
}

export async function issueEnrollmentTokenRequest(
  clusterId: number
): Promise<EnrollmentTokenResponse> {
  const { data } = await apiClient.post<EnrollmentTokenResponse>(
    `/api/clusters/${clusterId}/enrollment-token`
  );
  return data;
}

export async function rotateCredentialRequest(
  clusterId: number
): Promise<CredentialRotateResponse> {
  const { data } = await apiClient.post<CredentialRotateResponse>(
    `/api/clusters/${clusterId}/rotate-credential`
  );
  return data;
}

export async function revokeClusterRequest(clusterId: number): Promise<ClusterRecord> {
  const { data } = await apiClient.post<ClusterRecord>(
    `/api/clusters/${clusterId}/revoke`
  );
  return data;
}

export async function fetchOperations(
  clusterId?: number | null,
  limit = 50
): Promise<OperationsResponse> {
  const { data } = await apiClient.get<OperationsResponse>("/api/operations", {
    params: {
      ...(clusterId != null ? { cluster_id: clusterId } : {}),
      limit,
    },
  });
  return data;
}

export async function fetchOperation(jobId: string): Promise<OperationJob> {
  const { data } = await apiClient.get<OperationJob>(
    `/api/operations/${encodeURIComponent(jobId)}`
  );
  return data;
}
