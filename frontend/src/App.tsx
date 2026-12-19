import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { ClusterProvider } from "@/context/ClusterContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/components/ui/toast";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { ClusterPage } from "@/pages/ClusterPage";
import { ApplicationsPage } from "@/pages/ApplicationsPage";
import { AssistantPage } from "@/pages/AssistantPage";
import { ApplicationDetailPage } from "@/pages/ApplicationDetailPage";
import { PodsPage } from "@/pages/PodsPage";
import { PodDetailPage } from "@/pages/PodDetailPage";
import { ServicesPage } from "@/pages/ServicesPage";
import { EventsPage } from "@/pages/EventsPage";
import { GitOpsPage } from "@/pages/GitOpsPage";
import { MonitoringPage } from "@/pages/MonitoringPage";
import { OperationsPage } from "@/pages/OperationsPage";
import { ActivityPage } from "@/pages/ActivityPage";
import { UsersPage } from "@/pages/UsersPage";
import { SettingsPage } from "@/pages/SettingsPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 5000,
    },
  },
});

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route path="/cluster" element={<ClusterPage />} />
          <Route path="/applications" element={<ApplicationsPage />} />
          <Route path="/applications/:name" element={<ApplicationDetailPage />} />
          <Route path="/pods" element={<PodsPage />} />
          <Route path="/pods/:name" element={<PodDetailPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/monitoring" element={<MonitoringPage />} />
          <Route path="/gitops" element={<GitOpsPage />} />
          <Route path="/operations" element={<OperationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />

          <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/users" element={<UsersPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <ClusterProvider>
              <BrowserRouter>
                <AppRoutes />
              </BrowserRouter>
            </ClusterProvider>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
