import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/context/AuthContext";
import { ApplicationsPage } from "@/pages/ApplicationsPage";
import { MonitoringPage } from "@/pages/MonitoringPage";
import { GitOpsPage } from "@/pages/GitOpsPage";
import { setAccessToken } from "@/api/client";
import * as endpoints from "@/api/endpoints";

vi.mock("@/api/endpoints", async () => {
  const actual = await vi.importActual<typeof import("@/api/endpoints")>(
    "@/api/endpoints"
  );
  return {
    ...actual,
    fetchCurrentUser: vi.fn(),
    fetchDeployments: vi.fn(),
    createApplicationRequest: vi.fn(),
    fetchMonitoringSummary: vi.fn(),
    fetchGitOpsApplications: vi.fn(),
    syncGitOpsApplicationRequest: vi.fn(),
  };
});

function wrap(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter>{ui}</MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe("Priority 9 UI: Lifecycle, Monitoring, GitOps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAccessToken("dev-token");
    vi.mocked(endpoints.fetchCurrentUser).mockResolvedValue({
      id: 1,
      username: "admin",
      email: "admin@example.com",
      role: "admin",
      is_active: true,
    });
  });

  it("allows deploying a new application with env and service settings", async () => {
    const user = userEvent.setup();
    vi.mocked(endpoints.fetchDeployments).mockResolvedValue({
      total: 0,
      deployments: [],
    });
    vi.mocked(endpoints.createApplicationRequest).mockResolvedValue({
      message: "Application created",
      deployment: "new-api",
      namespace: "workloads",
      service_created: true,
    });

    wrap(<ApplicationsPage />);
    await user.click(await screen.findByRole("button", { name: /deploy app/i }));

    await user.type(screen.getByLabelText(/application name/i), "new-api");
    await user.click(screen.getByRole("button", { name: /^deploy application$/i }));

    await waitFor(() => {
      expect(endpoints.createApplicationRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "new-api",
          image: "nginxinc/nginx-unprivileged:alpine",
          create_service: true,
        }),
        null
      );
    });
  });

  it("renders MonitoringPage without fabricating metrics when Metrics Server is absent", async () => {
    vi.mocked(endpoints.fetchMonitoringSummary).mockResolvedValue({
      metrics_server_available: false,
      cpu_utilization_pct: null,
      memory_utilization_pct: null,
      node_metrics: [],
      pod_metrics: [],
      health: {
        nodes_ready: 2,
        nodes_total: 2,
        pods_running: 3,
        pods_total: 3,
        deployments_healthy: 1,
        deployments_total: 1,
        replicas_desired: 2,
        replicas_ready: 2,
        restarts_total: 0,
      },
      hpas: [],
      quota: {
        name: "workloads-quota",
        hard: { pods: "20" },
        used: { pods: "3" },
      },
      api_metrics: {
        total_requests: 12,
        error_requests: 0,
        error_rate_pct: 0,
        avg_latency_ms: 4.5,
      },
      prometheus: { configured: false, reachable: false, targets_up: null },
      grafana_url: null,
      history: [],
    });

    wrap(<MonitoringPage />);

    expect(await screen.findByText(/Metrics Server not detected/i)).toBeInTheDocument();
    expect(screen.getByText("4.5 ms")).toBeInTheDocument();
    expect(screen.getByText("3 / 20")).toBeInTheDocument();
  });

  it("renders optional Argo CD GitOps applications and allows controlled sync", async () => {
    const user = userEvent.setup();
    vi.mocked(endpoints.fetchGitOpsApplications).mockResolvedValue({
      enabled: true,
      installed: true,
      namespace: "argocd",
      total: 1,
      applications: [
        {
          name: "demo-gitops",
          namespace: "argocd",
          project: "default",
          repo_url: "https://github.com/org/repo.git",
          target_revision: "main",
          path: "workloads/demo",
          dest_namespace: "workloads",
          sync_status: "OutOfSync",
          health_status: "Healthy",
          revision: "abcdef123456",
          drift_count: 1,
          drift_resources: [
            { kind: "Deployment", name: "demo-nginx", status: "OutOfSync" },
          ],
          history: [{ id: 1, revision: "abcdef123456" }],
        },
      ],
    });
    vi.mocked(endpoints.syncGitOpsApplicationRequest).mockResolvedValue({
      message: "Argo CD synchronization initiated",
      application: "demo-gitops",
    });

    wrap(<GitOpsPage />);

    expect(await screen.findByText("demo-gitops")).toBeInTheDocument();
    expect(screen.getAllByText("OutOfSync").length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getByRole("button", { name: /^sync$/i }));

    await waitFor(() => {
      expect(endpoints.syncGitOpsApplicationRequest).toHaveBeenCalledWith(
        "demo-gitops",
        undefined,
        null
      );
    });
  });
});
