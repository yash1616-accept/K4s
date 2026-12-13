import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/context/AuthContext";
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
    fetchDeployments: vi.fn(),
    scaleDeploymentRequest: vi.fn(),
  };
});

function renderApplications() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter>
              <ApplicationsPage />
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe("Applications management workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(endpoints.fetchDeployments).mockResolvedValue({
      total: 1,
      deployments: [
        {
          name: "demo-nginx",
          namespace: "workloads",
          status: "Healthy",
          replicas: { desired: 2, ready: 2, available: 2, updated: 2 },
          images: ["nginx:alpine"],
          labels: { app: "demo-nginx" },
          created_at: new Date().toISOString(),
        },
      ],
    });
  });

  it("allows developer to scale deployment via confirmation dialog", async () => {
    const user = userEvent.setup();
    setAccessToken("dev-token");
    vi.mocked(endpoints.fetchCurrentUser).mockResolvedValue({
      id: 3,
      username: "dev1",
      email: "dev1@example.com",
      role: "developer",
      is_active: true,
    });
    vi.mocked(endpoints.scaleDeploymentRequest).mockResolvedValue({
      message: "Scaling request accepted",
      deployment: "demo-nginx",
      namespace: "workloads",
      desired_replicas: 3,
      audit_logged: true,
    });

    renderApplications();

    expect(await screen.findByText("demo-nginx")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^scale$/i }));
    await user.click(screen.getByRole("button", { name: "+" }));
    await user.click(screen.getByRole("button", { name: /confirm scale \(3\)/i }));

    await waitFor(() => {
      expect(endpoints.scaleDeploymentRequest).toHaveBeenCalledWith("demo-nginx", 3, null);
    });
  });

  it("hides scaling button for viewer role", async () => {
    setAccessToken("viewer-token");
    vi.mocked(endpoints.fetchCurrentUser).mockResolvedValue({
      id: 2,
      username: "viewer1",
      email: "viewer1@example.com",
      role: "viewer",
      is_active: true,
    });

    renderApplications();

    expect(await screen.findByText("demo-nginx")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^scale$/i })).not.toBeInTheDocument();
  });
});
