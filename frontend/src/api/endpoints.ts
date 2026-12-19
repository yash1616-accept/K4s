import { apiClient } from "./client";
import type {
  ActivityResponse,
  AIAnalyzeResponse,
  AIAskResponse,
  AIClusterInsightsResponse,
  AIConfigUpdatePayload,
  AIGenerateSpecResponse,
  AIStatusResponse,
  ClusterCreateResponse,
  ClusterInfo,
  ClusterRecord,
  ClustersResponse,
  CredentialRotateResponse,
  Deployment,
  DeploymentDiagnosticsResponse,
  DeploymentRevisionsResponse,
  DeploymentsResponse,
  EnrollmentTokenResponse,
  EventsResponse,
  GitOpsApplicationsResponse,
  HealthResponse,
  LifecycleActionResponse,
  MonitoringSummaryResponse,
  NodesResponse,
  OperationJob,
  OperationsResponse,
  Pod,
  PodLogsResponse,
  PodsResponse,
  PublicRegisterResponse,
  ScaleDeploymentResponse,
  ServicesResponse,
  SetupStatusResponse,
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
  params.append("username", username.trim());
  params.append("password", password);
  const { data } = await apiClient.post<TokenResponse>("/api/auth/login", params, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  return data;
}

export async function fetchSetupStatus(): Promise<SetupStatusResponse> {
  const { data } = await apiClient.get<SetupStatusResponse>("/api/auth/setup-status");
  return data;
}

export async function registerPublicRequest(payload: {
  username: string;
  email: string;
  password: string;
  role: UserRole;
  admin_code?: string;
}): Promise<PublicRegisterResponse> {
  const { data } = await apiClient.post<PublicRegisterResponse>(
    "/api/auth/register-public",
    {
      ...payload,
      username: payload.username.trim(),
    }
  );
  return data;
}

export async function fetchCurrentUser(): Promise<User> {
  const { data } = await apiClient.get<User>("/api/auth/me");
  return data;
}

export async function logoutRequest(): Promise<void> {
  await apiClient.post("/api/auth/logout");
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

export async function createApplicationRequest(
  payload: {
    name: string;
    image: string;
    replicas: number;
    port: number;
    cpu_request: string;
    memory_request: string;
    cpu_limit: string;
    memory_limit: string;
    env: Array<{ name: string; value: string }>;
    create_service: boolean;
    run_as_non_root: boolean;
  },
  clusterId?: number | null
): Promise<LifecycleActionResponse> {
  const { data } = await apiClient.post<LifecycleActionResponse>(
    "/api/deployments",
    payload,
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function updateApplicationRequest(
  name: string,
  payload: {
    image?: string;
    replicas?: number;
    port?: number;
    cpu_request?: string;
    memory_request?: string;
    cpu_limit?: string;
    memory_limit?: string;
    env?: Array<{ name: string; value: string }>;
    run_as_non_root?: boolean;
  },
  clusterId?: number | null
): Promise<LifecycleActionResponse> {
  const { data } = await apiClient.patch<LifecycleActionResponse>(
    `/api/deployments/${encodeURIComponent(name)}`,
    payload,
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function restartApplicationRequest(
  name: string,
  clusterId?: number | null
): Promise<LifecycleActionResponse> {
  const { data } = await apiClient.post<LifecycleActionResponse>(
    `/api/deployments/${encodeURIComponent(name)}/restart`,
    {},
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function rollbackApplicationRequest(
  name: string,
  revision?: number | null,
  clusterId?: number | null
): Promise<LifecycleActionResponse> {
  const { data } = await apiClient.post<LifecycleActionResponse>(
    `/api/deployments/${encodeURIComponent(name)}/rollback`,
    revision != null ? { revision } : {},
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function deleteApplicationRequest(
  name: string,
  clusterId?: number | null,
  deleteService = true
): Promise<LifecycleActionResponse> {
  const { data } = await apiClient.delete<LifecycleActionResponse>(
    `/api/deployments/${encodeURIComponent(name)}`,
    {
      params: {
        confirm: true,
        delete_service: deleteService,
        ...(clusterId != null ? { cluster_id: clusterId } : {}),
      },
    }
  );
  return data;
}

export async function fetchDeploymentRevisions(
  name: string,
  clusterId?: number | null
): Promise<DeploymentRevisionsResponse> {
  const { data } = await apiClient.get<DeploymentRevisionsResponse>(
    `/api/deployments/${encodeURIComponent(name)}/revisions`,
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function fetchDeploymentDiagnostics(
  name: string,
  clusterId?: number | null
): Promise<DeploymentDiagnosticsResponse> {
  const { data } = await apiClient.get<DeploymentDiagnosticsResponse>(
    `/api/deployments/${encodeURIComponent(name)}/diagnostics`,
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function fetchMonitoringSummary(
  clusterId?: number | null
): Promise<MonitoringSummaryResponse> {
  const { data } = await apiClient.get<MonitoringSummaryResponse>(
    "/api/monitoring/summary",
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function fetchGitOpsApplications(
  clusterId?: number | null
): Promise<GitOpsApplicationsResponse> {
  const { data } = await apiClient.get<GitOpsApplicationsResponse>(
    "/api/gitops/applications",
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function syncGitOpsApplicationRequest(
  name: string,
  revision?: string,
  clusterId?: number | null
): Promise<{ message: string; application: string; job_id?: string }> {
  const { data } = await apiClient.post(
    `/api/gitops/applications/${encodeURIComponent(name)}/sync`,
    revision ? { revision } : {},
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function rollbackGitOpsApplicationRequest(
  name: string,
  revision: string,
  clusterId?: number | null
): Promise<{ message: string; application: string; job_id?: string }> {
  const { data } = await apiClient.post(
    `/api/gitops/applications/${encodeURIComponent(name)}/rollback`,
    { revision },
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function fetchAiStatus(): Promise<AIStatusResponse> {
  const { data } = await apiClient.get<AIStatusResponse>("/api/ai/status");
  return data;
}

export async function updateAiConfigRequest(
  payload: AIConfigUpdatePayload
): Promise<AIStatusResponse> {
  const { data } = await apiClient.put<AIStatusResponse>("/api/ai/config", payload);
  return data;
}

export async function fetchAiClusterInsights(
  clusterId?: number | null
): Promise<AIClusterInsightsResponse> {
  const { data } = await apiClient.get<AIClusterInsightsResponse>(
    "/api/ai/cluster-insights",
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function askAiCopilotRequest(
  question: string,
  clusterId?: number | null
): Promise<AIAskResponse> {
  const { data } = await apiClient.post<AIAskResponse>("/api/ai/ask", {
    question,
    cluster_id: clusterId ?? null,
  });
  return data;
}

export async function analyzeAiDeploymentRequest(
  name: string,
  clusterId?: number | null
): Promise<AIAnalyzeResponse> {
  const { data } = await apiClient.get<AIAnalyzeResponse>(
    `/api/ai/deployments/${encodeURIComponent(name)}/analyze`,
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function analyzeAiPodRequest(
  name: string,
  clusterId?: number | null
): Promise<AIAnalyzeResponse> {
  const { data } = await apiClient.get<AIAnalyzeResponse>(
    `/api/ai/pods/${encodeURIComponent(name)}/analyze`,
    { params: clusterParams(clusterId) }
  );
  return data;
}

export async function generateAiAppSpecRequest(
  prompt: string
): Promise<AIGenerateSpecResponse> {
  const { data } = await apiClient.post<AIGenerateSpecResponse>(
    "/api/ai/generate-app-spec",
    { prompt }
  );
  return data;
}
