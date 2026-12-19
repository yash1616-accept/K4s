import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/context/AuthContext";
import { ClusterProvider } from "@/context/ClusterContext";
import { AssistantPage } from "@/pages/AssistantPage";
import { ApplicationsPage } from "@/pages/ApplicationsPage";
import { setAccessToken } from "@/api/client";
import * as endpoints from "@/api/endpoints";

vi.mock("@/api/endpoints", async () => {
  const actual = await vi.importActual<typeof import("@/api/endpoints")>(
    "@/api/endpoints"
  );
  return {
    ...actual,
    fetchCurrentUser: vi.fn(),
    fetchAiStatus: vi.fn(),
    fetchAiClusterInsights: vi.fn(),
    askAiCopilotRequest: vi.fn(),
    generateAiAppSpecRequest: vi.fn(),
    fetchDeployments: vi.fn(),
    fetchClusters: vi.fn().mockResolvedValue({ total: 0, clusters: [] }),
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
            <ClusterProvider>
              <MemoryRouter>{ui}</MemoryRouter>
            </ClusterProvider>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe("AI & ML Copilot workflows", () => {
  beforeEach(() => {
    setAccessToken("dev-token");
    vi.clearAllMocks();
    vi.mocked(endpoints.fetchCurrentUser).mockResolvedValue({
      id: 1,
      username: "dev1",
      email: "dev1@example.com",
      role: "developer",
      is_active: true,
    });
    vi.mocked(endpoints.fetchAiStatus).mockResolvedValue({
      enabled: true,
      mode: "sklearn-ml",
      provider: "scikit-learn",
      llm_configured: false,
      model: "tfidf-logreg + isolation-forest",
      ml_models: [
        "sklearn.LogisticRegression(incident-triage)",
        "sklearn.IsolationForest(telemetry-anomaly)",
      ],
    });
  });

  it("renders ML anomaly telemetry, health score, intent-classified Q&A, and specs", async () => {
    const user = userEvent.setup();
    vi.mocked(endpoints.fetchAiClusterInsights).mockResolvedValue({
      cluster_scope: "local-direct",
      health_score: 88,
      engine_mode: "sklearn-ml",
      summary: "Cluster 'local-direct' health score is 88/100.",
      stats: {
        nodes_total: 2,
        nodes_ready: 2,
        deployments_total: 1,
        deployments_healthy: 1,
        pods_total: 2,
        pods_running: 2,
        pods_unhealthy: 0,
        warning_events: 0,
      },
      anomaly: {
        model: "sklearn.IsolationForest",
        sample_count: 8,
        anomaly_detected: false,
        anomaly_score: 0.142,
        summary: "IsolationForest reports telemetry within nominal baseline.",
      },
      findings: [
        {
          severity: "info",
          category: "High Availability",
          title: "1 deployment(s) running single replica",
          evidence: "Single-pod deployments: demo-nginx",
          recommendation: "Scale to 2+ replicas.",
          target_route: "/applications",
        },
      ],
    });
    vi.mocked(endpoints.askAiCopilotRequest).mockResolvedValue({
      question: "Why are pods failing?",
      engine_mode: "sklearn-ml",
      detected_intent: "troubleshooting",
      intent_confidence: 0.91,
      answer: "No failing pods or degraded deployments are currently detected.",
      health_score: 88,
      related_findings: [],
      suggested_actions: [{ label: "View Monitoring", route: "/monitoring" }],
    });
    vi.mocked(endpoints.generateAiAppSpecRequest).mockResolvedValue({
      engine_mode: "sklearn-ml",
      spec: {
        name: "orders-api",
        image: "python:3.13-slim",
        replicas: 3,
        port: 8000,
        cpu_request: "100m",
        memory_request: "128Mi",
        cpu_limit: "500m",
        memory_limit: "512Mi",
        env: [],
        create_service: true,
        run_as_non_root: true,
      },
      rationale: ["ML profile classifier matched 'python_api' (91% confidence)."],
    });

    wrap(<AssistantPage />);

    expect(await screen.findByText("88/100")).toBeInTheDocument();
    expect(
      screen.getByText(/isolationforest reports telemetry within nominal baseline/i)
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/ask ai cluster question/i), "Why are pods failing?");
    await user.click(screen.getByRole("button", { name: /^ask$/i }));

    expect(
      await screen.findByText(/intent: troubleshooting \(91%\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no failing pods or degraded deployments/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /generate safe spec/i }));
    await waitFor(() => {
      expect(screen.getByText(/"orders-api"/)).toBeInTheDocument();
    });
  });

  it("auto-fills Deploy Application modal fields from AI Draft", async () => {
    const user = userEvent.setup();
    vi.mocked(endpoints.fetchDeployments).mockResolvedValue({
      total: 0,
      deployments: [],
    });
    vi.mocked(endpoints.generateAiAppSpecRequest).mockResolvedValue({
      engine_mode: "sklearn-ml",
      spec: {
        name: "billing-api",
        image: "python:3.13-slim",
        replicas: 2,
        port: 8000,
        cpu_request: "100m",
        memory_request: "128Mi",
        cpu_limit: "500m",
        memory_limit: "512Mi",
        env: [],
        create_service: true,
        run_as_non_root: true,
      },
      rationale: ["Generated billing-api spec."],
    });

    wrap(<ApplicationsPage />);

    await user.click(await screen.findByRole("button", { name: /deploy app/i }));
    await user.type(
      screen.getByLabelText(/describe app for ai draft/i),
      "2 replica python api named billing-api on port 8000"
    );
    await user.click(screen.getByRole("button", { name: /ai draft/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/application name/i)).toHaveValue("billing-api");
      expect(screen.getByLabelText(/container image/i)).toHaveValue("python:3.13-slim");
    });
  });
});
