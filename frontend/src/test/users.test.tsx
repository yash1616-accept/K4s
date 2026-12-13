import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/context/AuthContext";
import { UsersPage } from "@/pages/UsersPage";
import { setAccessToken } from "@/api/client";
import * as endpoints from "@/api/endpoints";

vi.mock("@/api/endpoints", async () => {
  const actual = await vi.importActual<typeof import("@/api/endpoints")>(
    "@/api/endpoints"
  );
  return {
    ...actual,
    fetchCurrentUser: vi.fn(),
    fetchUsers: vi.fn(),
    createUserRequest: vi.fn(),
    updateUserRequest: vi.fn(),
  };
});

function renderUsersPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter>
              <UsersPage />
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe("User management workflow", () => {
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
    vi.mocked(endpoints.fetchUsers).mockResolvedValue({
      total: 1,
      users: [
        {
          id: 1,
          username: "admin1",
          email: "admin1@example.com",
          role: "admin",
          is_active: true,
          created_at: new Date().toISOString(),
        },
      ],
    });
  });

  it("creates a new user via modal form", async () => {
    const user = userEvent.setup();
    vi.mocked(endpoints.createUserRequest).mockResolvedValue({
      id: 2,
      username: "dev2",
      email: "dev2@example.com",
      role: "developer",
      is_active: true,
    });

    renderUsersPage();

    const adminMatches = await screen.findAllByText("admin1");
    expect(adminMatches.length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getByRole("button", { name: /create user/i }));

    await user.type(screen.getByLabelText(/username/i), "dev2");
    await user.type(screen.getByLabelText(/email/i), "dev2@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPassword123!");
    await user.selectOptions(screen.getByLabelText(/^role$/i), "developer");

    const submitButtons = screen.getAllByRole("button", { name: /create user/i });
    await user.click(submitButtons[submitButtons.length - 1]);

    await waitFor(() => {
      expect(endpoints.createUserRequest).toHaveBeenCalledWith({
        username: "dev2",
        email: "dev2@example.com",
        password: "StrongPassword123!",
        role: "developer",
      });
    });
  });
});
