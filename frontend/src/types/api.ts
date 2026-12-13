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

export interface Deployment {
  name: string;
  namespace: string;
  status: "Healthy" | "Progressing" | "Degraded" | "Stopped" | string;
  replicas: DeploymentReplicas;
  images: string[];
  labels: Record<string, string>;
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
