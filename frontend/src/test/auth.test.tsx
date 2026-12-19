import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/context/AuthContext";
import { AppRoutes } from "@/App";
import { setAccessToken, getAccessToken } from "@/api/client";
import * as endpoints from "@/api/endpoints";

vi.mock("@/api/endpoints", async () => {
  const actual = await vi.importActual<typeof import("@/api/endpoints")>(
    "@/api/endpoints"
  );
  return {
    ...actual,
    loginRequest: vi.fn(),
    fetchSetupStatus: vi.fn().mockResolvedValue({
      has_users: true,
      allow_self_registration: true,
      admin_code_configured: true,
    }),
    registerPublicRequest: vi.fn(),
    fetchCurrentUser: vi.fn(),
    fetchNodes: vi.fn().mockResolvedValue({ total: 2, ready: 2, nodes: [] }),
    fetchDeployments: vi.fn().mockResolvedValue({ total: 0, deployments: [] }),
    fetchPods: vi.fn().mockResolvedValue({ total: 0, pods: [] }),
    fetchEvents: vi.fn().mockResolvedValue({ total: 0, events: [] }),
    fetchActivity: vi.fn().mockResolvedValue({ total: 0, activities: [] }),
  };
});

function renderApp(initialEntries: string[] = ["/login"]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={initialEntries}>
              <AppRoutes />
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe("Authentication & RBAC workflows", () => {
  beforeEach(() => {
    setAccessToken(null);
    vi.clearAllMocks();
  });

  it("shows validation errors when submitting empty login form", async () => {
    const user = userEvent.setup();
    renderApp(["/login"]);

    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Username is required")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
  });

  it("logs in, keeps token in memory, and hides admin links from viewer", async () => {
    const user = userEvent.setup();
    vi.mocked(endpoints.loginRequest).mockResolvedValueOnce({
      access_token: "jwt-in-memory-token",
      token_type: "bearer",
    });
    vi.mocked(endpoints.fetchCurrentUser).mockResolvedValueOnce({
      id: 2,
      username: "viewer1",
      email: "viewer1@example.com",
      role: "viewer",
      is_active: true,
    });

    renderApp(["/login"]);

    await user.type(screen.getByLabelText(/username/i), "viewer1");
    await user.type(screen.getByLabelText(/password/i), "StrongPassword123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(getAccessToken()).toBe("jwt-in-memory-token");
      expect(screen.getByText(/cluster health summary/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole("link", { name: /activity logs/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /users/i })).not.toBeInTheDocument();
  });

  it("blocks non-admin user from /users route", async () => {
    setAccessToken("viewer-token");
    vi.mocked(endpoints.fetchCurrentUser).mockResolvedValueOnce({
      id: 2,
      username: "viewer1",
      email: "viewer1@example.com",
      role: "viewer",
      is_active: true,
    });

    renderApp(["/users"]);

    expect(await screen.findByText(/access restricted/i)).toBeInTheDocument();
  });

  it("supports switching to Register tab for admin and other users", async () => {
    const user = userEvent.setup();
    vi.mocked(endpoints.registerPublicRequest).mockResolvedValueOnce({
      access_token: "reg-token",
      token_type: "bearer",
      user: {
        id: 10,
        username: "orgadmin",
        email: "orgadmin@example.com",
        role: "admin",
        is_active: true,
      },
    });

    renderApp(["/login"]);

    await user.click(screen.getByRole("tab", { name: /register/i }));
    await user.type(screen.getByLabelText(/^username$/i), "orgadmin");
    await user.selectOptions(screen.getByLabelText(/account role/i), "admin");
    await user.type(screen.getByLabelText(/email/i), "orgadmin@example.com");
    await user.type(screen.getByLabelText(/password \(min 12 chars\)/i), "StrongOrgPass123!");
    await user.type(screen.getByLabelText(/admin invite code/i), "ORG-CODE");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(endpoints.registerPublicRequest).toHaveBeenCalledWith({
        username: "orgadmin",
        email: "orgadmin@example.com",
        password: "StrongOrgPass123!",
        role: "admin",
        admin_code: "ORG-CODE",
      });
      expect(getAccessToken()).toBe("reg-token");
    });
  });

  it("restores authenticated session across page refresh via HttpOnly cookie hint", async () => {
    window.localStorage.setItem("kd_session_active", "1");
    vi.mocked(endpoints.fetchCurrentUser).mockResolvedValueOnce({
      id: 2,
      username: "viewer1",
      email: "viewer1@example.com",
      role: "viewer",
      is_active: true,
    });

    renderApp(["/"]);

    expect(await screen.findByText(/cluster health summary/i)).toBeInTheDocument();
  });
});
