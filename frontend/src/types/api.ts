export type UserRole = "admin" | "developer" | "viewer";

export interface User {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at?: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface SetupStatusResponse {
  has_users: boolean;
  allow_self_registration: boolean;
  admin_code_configured: boolean;
}

export interface PublicRegisterResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface HealthResponse {
  status: string;
  application: string;
  version: string;
  environment: string;
}

export interface ClusterInfo {
  cluster_context: string;
  namespace: string;
  in_cluster: boolean;
}

export interface ClusterNode {
  name: string;
  status: "Ready" | "NotReady" | string;
  role: "control-plane" | "worker" | string;
  kubernetes_version: string;
  os: string;
  architecture: string;
  cpu: string;
  memory: string;
}

export interface NodesResponse {
  total: number;
  ready: number;
  nodes: ClusterNode[];
  stale?: boolean;
  cluster_status?: string;
  collected_at?: string | null;
}

export interface DeploymentReplicas {
  desired: number;
  ready: number;
  available: number;
  updated: number;
}

export interface DeploymentGitOpsInfo {
  managed: boolean;
  provider?: string | null;
  application?: string | null;
}

export interface DeploymentHpaInfo {
  name: string;
  min_replicas: number;
  max_replicas: number;
  current_replicas?: number | null;
  desired_replicas?: number | null;
}

export interface Deployment {
  name: string;
  namespace: string;
  status: "Healthy" | "Progressing" | "Degraded" | "Stopped" | string;
  replicas: DeploymentReplicas;
  images: string[];
  labels: Record<string, string>;
  revision?: number | null;
  strategy?: string;
  ports?: number[];
  resources?: {
    requests?: Record<string, string>;
    limits?: Record<string, string>;
  };
  env?: Array<{ name: string; value: string }>;
  run_as_non_root?: boolean;
  gitops?: DeploymentGitOpsInfo;
  hpa?: DeploymentHpaInfo | null;
  created_at?: string | null;
}

export interface DeploymentsResponse {
  total: number;
  deployments: Deployment[];
  stale?: boolean;
  cluster_status?: string;
  collected_at?: string | null;
}

export interface ScaleDeploymentResponse {
  message: string;
  deployment: string;
  namespace: string;
  desired_replicas: number;
  audit_logged?: boolean;
  job_id?: string;
  job_status?: string;
}

export interface PodContainer {
  name: string;
  image: string;
  ready: boolean;
  restart_count: number;
  state: "Running" | "Waiting" | "Terminated" | "Unknown" | string;
  reason?: string | null;
}

export interface Pod {
  name: string;
  namespace: string;
  status: string;
  ready: boolean;
  node?: string | null;
  pod_ip?: string | null;
  host_ip?: string | null;
  restart_count: number;
  containers: PodContainer[];
  labels: Record<string, string>;
  created_at?: string | null;
}

export interface PodsResponse {
  total: number;
  pods: Pod[];
  stale?: boolean;
  cluster_status?: string;
  collected_at?: string | null;
}

export interface PodLogsResponse {
  pod: string;
  namespace: string;
  container?: string | null;
  previous: boolean;
  logs: string;
  job_id?: string;
  job_status?: string;
}

export interface KubeEvent {
  type: "Normal" | "Warning" | string;
  reason: string;
  message: string;
  count: number;
  resource: {
    kind: string;
    name: string;
  };
  timestamp?: string | null;
}

export interface EventsResponse {
  total: number;
  events: KubeEvent[];
  stale?: boolean;
  cluster_status?: string;
  collected_at?: string | null;
}

export interface ServicePort {
  name?: string | null;
  port: number;
  target_port: number | string;
  node_port?: number | null;
  protocol: string;
}

export interface KubeService {
  name: string;
  namespace: string;
  type: string;
  cluster_ip?: string | null;
  selector: Record<string, string>;
  ports: ServicePort[];
  created_at?: string | null;
}

export interface ServicesResponse {
  total: number;
  services: KubeService[];
  stale?: boolean;
  cluster_status?: string;
  collected_at?: string | null;
}

export interface ActivityLog {
  id: number;
  username: string;
  action: string;
  resource: string;
  status: string;
  details?: string | null;
  created_at?: string | null;
}

export interface ActivityResponse {
  total: number;
  activities: ActivityLog[];
}

export interface UsersResponse {
  total: number;
  users: User[];
}

export interface ClusterRecord {
  id: number;
  uid: string;
  name: string;
  namespace: string;
  mode: "direct" | "agent" | string;
  status: string;
  effective_status: "online" | "offline" | "pending" | "revoked" | string;
  is_stale: boolean;
  description?: string | null;
  agent_version?: string | null;
  kubernetes_version?: string | null;
  last_heartbeat_at?: string | null;
  last_snapshot_at?: string | null;
  owner_id?: number | null;
  created_at: string;
}

export interface ClustersResponse {
  total: number;
  clusters: ClusterRecord[];
}

export interface ClusterCreateResponse {
  cluster: ClusterRecord;
  enrollment_token?: string | null;
  enrollment_expires_at?: string | null;
}

export interface EnrollmentTokenResponse {
  cluster_id: number;
  cluster_uid: string;
  enrollment_token: string;
  expires_at: string;
}

export interface CredentialRotateResponse {
  cluster_id: number;
  token_prefix: string;
  agent_token: string;
  created_at: string;
}

export interface OperationJob {
  id: string;
  cluster_id: number;
  cluster_name?: string | null;
  created_by_id: number;
  operation_type: string;
  payload: Record<string, unknown>;
  idempotency_key?: string | null;
  status: "pending" | "claimed" | "succeeded" | "failed" | "expired" | "uncertain" | string;
  attempt_count: number;
  max_attempts: number;
  is_destructive: boolean;
  lease_owner?: string | null;
  lease_expires_at?: string | null;
  expires_at: string;
  result?: Record<string, unknown> | null;
  error_message?: string | null;
  created_at: string;
  claimed_at?: string | null;
  completed_at?: string | null;
}

export interface OperationsResponse {
  total: number;
  operations: OperationJob[];
}

export interface DeploymentRevision {
  revision: number;
  replicaset: string;
  images: string[];
  replicas: number;
  ready_replicas: number;
  current: boolean;
  change_cause?: string | null;
  created_at?: string | null;
}

export interface DeploymentRevisionsResponse {
  deployment: string;
  namespace: string;
  current_revision?: number | null;
  revisions: DeploymentRevision[];
}

export interface DiagnosticFinding {
  severity: "ok" | "warning" | "error" | string;
  title: string;
  detail: string;
}

export interface DeploymentDiagnosticsResponse {
  deployment: string;
  status: string;
  pod_count: number;
  ready_pods: number;
  warning_events: number;
  gitops?: DeploymentGitOpsInfo | null;
  hpa?: DeploymentHpaInfo | null;
  findings: DiagnosticFinding[];
}

export interface LifecycleActionResponse {
  message: string;
  deployment: string;
  namespace: string;
  job_id?: string;
  job_status?: string;
  audit_logged?: boolean;
  service_created?: boolean;
  service_deleted?: boolean;
  target_revision?: number | null;
}

export interface MonitoringSamplePoint {
  cpu_utilization_pct?: number | null;
  memory_utilization_pct?: number | null;
  nodes_ready: number;
  pods_running: number;
  restarts_total: number;
  api_error_rate_pct: number;
  api_avg_latency_ms: number;
  collected_at: string;
}

export interface MonitoringSummaryResponse {
  cluster_id?: number | null;
  stale?: boolean;
  collected_at?: string | null;
  metrics_server_available: boolean;
  cpu_utilization_pct?: number | null;
  memory_utilization_pct?: number | null;
  node_metrics: Array<{
    name: string;
    cpu_millicores: number;
    memory_mib: number;
    cpu_pct?: number | null;
    memory_pct?: number | null;
  }>;
  pod_metrics: Array<{
    name: string;
    cpu_millicores: number;
    memory_mib: number;
  }>;
  health: {
    nodes_ready: number;
    nodes_total: number;
    pods_running: number;
    pods_total: number;
    deployments_healthy: number;
    deployments_total: number;
    replicas_desired: number;
    replicas_ready: number;
    restarts_total: number;
  };
  hpas: Array<{
    name: string;
    target_kind: string;
    target_name: string;
    min_replicas: number;
    max_replicas: number;
    current_replicas?: number | null;
    desired_replicas?: number | null;
    target_cpu_pct?: number | null;
    current_cpu_pct?: number | null;
  }>;
  quota?: {
    name: string;
    hard: Record<string, string>;
    used: Record<string, string>;
  } | null;
  api_metrics: {
    total_requests: number;
    error_requests: number;
    error_rate_pct: number;
    avg_latency_ms: number;
  };
  prometheus: {
    configured: boolean;
    reachable: boolean;
    targets_up?: number | null;
  };
  grafana_url?: string | null;
  history: MonitoringSamplePoint[];
}

export interface GitOpsApplication {
  name: string;
  namespace: string;
  project: string;
  repo_url: string;
  target_revision: string;
  path: string;
  dest_namespace: string;
  sync_status: "Synced" | "OutOfSync" | "Unknown" | string;
  health_status: string;
  revision?: string | null;
  reconciled_at?: string | null;
  drift_count: number;
  drift_resources: Array<{
    kind?: string;
    name?: string;
    namespace?: string;
    status?: string;
  }>;
  history: Array<{
    id?: number;
    revision?: string;
    deployed_at?: string;
  }>;
}

export interface GitOpsApplicationsResponse {
  enabled: boolean;
  installed: boolean;
  namespace: string;
  total: number;
  applications: GitOpsApplication[];
  stale?: boolean;
}

export interface AIStatusResponse {
  enabled: boolean;
  mode: "sklearn-ml" | "sklearn-ml+llm" | "disabled";
  provider: string;
  llm_configured: boolean;
  model?: string | null;
  ml_models: string[];
}

export interface AIConfigUpdatePayload {
  provider: "auto" | "gemini" | "groq" | "openai" | "ollama";
  model: string;
  api_base_url?: string | null;
  api_key?: string | null;
}

export interface AIAnomalyReport {
  model: string;
  sample_count: number;
  anomaly_detected: boolean;
  anomaly_score: number;
  summary: string;
}

export interface AIFinding {
  severity: "critical" | "warning" | "info";
  category: string;
  title: string;
  evidence: string;
  recommendation: string;
  target_route?: string | null;
}

export interface AIClusterInsightsResponse {
  cluster_scope: string;
  health_score: number;
  engine_mode: "sklearn-ml" | "sklearn-ml+llm";
  summary: string;
  stats: {
    nodes_total: number;
    nodes_ready: number;
    deployments_total: number;
    deployments_healthy: number;
    pods_total: number;
    pods_running: number;
    pods_unhealthy: number;
    warning_events: number;
  };
  anomaly: AIAnomalyReport;
  findings: AIFinding[];
}

export interface AIAskResponse {
  question: string;
  engine_mode: "sklearn-ml" | "sklearn-ml+llm";
  detected_intent: string;
  intent_confidence: number;
  answer: string;
  health_score: number;
  related_findings: AIFinding[];
  suggested_actions: Array<{ label: string; route: string }>;
}

export interface AIAnalyzeResponse {
  resource_kind: "Deployment" | "Pod";
  resource_name: string;
  status: string;
  engine_mode: "sklearn-ml" | "sklearn-ml+llm";
  ml_classification: string;
  ml_confidence: number;
  summary: string;
  root_causes: string[];
  evidence: string[];
  recommendations: string[];
  findings: AIFinding[];
}

export interface AIGenerateSpecResponse {
  engine_mode: "sklearn-ml" | "sklearn-ml+llm";
  spec: {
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
  };
  rationale: string[];
}
