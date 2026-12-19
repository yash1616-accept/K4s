import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/context/AuthContext";
import { ClusterProvider } from "@/context/ClusterContext";
import { ClusterPage } from "@/pages/ClusterPage";
import { setAccessToken } from "@/api/client";
import * as endpoints from "@/api/endpoints";

vi.mock("@/api/endpoints", async () => {
  const actual = await vi.importActual<typeof import("@/api/endpoints")>(
    "@/api/endpoints"
  );
  return {
    ...actual,
    fetchCurrentUser: vi.fn(),
    fetchClusters: vi.fn(),
    fetchNodes: vi.fn(),
    registerClusterRequest: vi.fn(),
  };
});

function renderClusterPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <ClusterProvider>
              <MemoryRouter>
                <ClusterPage />
              </MemoryRouter>
            </ClusterProvider>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe("Multi-cluster onboarding workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAccessToken("admin-token");
    vi.mocked(endpoints.fetchCurrentUser).mockResolvedValue({
      id: 1,
      username: "admin1",
      email: "admin1@example.com",
      role: "admin",
      is_active: true,
    });
    vi.mocked(endpoints.fetchClusters).mockResolvedValue({
      total: 0,
      clusters: [],
    });
    vi.mocked(endpoints.fetchNodes).mockResolvedValue({
      total: 1,
      ready: 1,
      nodes: [
        {
          name: "kubedeploy-control-plane",
          status: "Ready",
          role: "control-plane",
          kubernetes_version: "v1.37.0",
          os: "Debian",
          architecture: "amd64",
          cpu: "4",
          memory: "8Gi",
        },
      ],
    });
  });

  it("onboards a remote agent cluster and displays its enrollment token", async () => {
    const user = userEvent.setup();
    vi.mocked(endpoints.registerClusterRequest).mockResolvedValue({
      cluster: {
        id: 1,
        uid: "uuid-1",
        name: "edge-eu",
        namespace: "workloads",
        mode: "agent",
        status: "pending",
        effective_status: "pending",
        is_stale: true,
        created_at: new Date().toISOString(),
      },
      enrollment_token: "kde_test_one_time_token_123456",
      enrollment_expires_at: new Date().toISOString(),
    });

    renderClusterPage();

    const nodeMatches = await screen.findAllByText("kubedeploy-control-plane");
    expect(nodeMatches.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/cluster connection center/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /onboard cluster/i }));
    await user.type(screen.getByLabelText(/cluster name/i), "edge-eu");
    await user.click(screen.getByRole("button", { name: /register cluster/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText(/kde_test_one_time_token_123456/).length
      ).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole("button", { name: /copy connect command/i })).toBeInTheDocument();
    });
  });
});
