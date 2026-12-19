import { useQuery } from "@tanstack/react-query";
import { Moon, Server, Settings as SettingsIcon, ShieldCheck, Sun, User as UserIcon } from "lucide-react";
import { fetchClusterInfo, fetchHealth } from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

export function SettingsPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
  });

  const clusterInfoQuery = useQuery({
    queryKey: ["cluster-info"],
    queryFn: fetchClusterInfo,
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Settings</h2>
        <p className="text-sm text-muted-foreground">
          Appearance preferences, active profile, and platform environment
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Theme */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <SettingsIcon className="h-4 w-4 text-primary" />
              Appearance
            </CardTitle>
            <CardDescription>Choose between dark and light interface themes</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-3">
            <Button
              variant={theme === "dark" ? "default" : "outline"}
              onClick={() => setTheme("dark")}
              className="flex-1"
            >
              <Moon className="h-4 w-4" />
              Dark
            </Button>
            <Button
              variant={theme === "light" ? "default" : "outline"}
              onClick={() => setTheme("light")}
              className="flex-1"
            >
              <Sun className="h-4 w-4" />
              Light
            </Button>
          </CardContent>
        </Card>

        {/* Current Profile */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <UserIcon className="h-4 w-4 text-primary" />
              Current User Profile
            </CardTitle>
            <CardDescription>Authenticated identity from JWT session</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Username</span>
              <span className="font-mono font-medium">{user?.username}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Email</span>
              <span>{user?.email}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Role</span>
              <Badge variant="secondary" className="uppercase">
                {user?.role}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Status</span>
              <StatusBadge status={user?.is_active ? "Active" : "Inactive"} />
            </div>
          </CardContent>
        </Card>

        {/* Cluster & App Version */}
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Server className="h-4 w-4 text-primary" />
              Cluster & Platform Information
            </CardTitle>
            <CardDescription>Live backend & Kubernetes configuration</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Application</p>
              <p className="mt-1 font-mono text-sm font-semibold">
                {healthQuery.data?.application ?? "KubeDeploy"}
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Version</p>
              <p className="mt-1 font-mono text-sm font-semibold">
                v{healthQuery.data?.version ?? "0.1.0"}
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Kubernetes Context</p>
              <p className="mt-1 font-mono text-sm font-semibold">
                {clusterInfoQuery.data?.cluster_context ?? "kind-kubedeploy"}
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Managed Namespace</p>
              <p className="mt-1 font-mono text-sm font-semibold">
                {clusterInfoQuery.data?.namespace ?? "workloads"}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* OWASP Security Posture */}
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldCheck className="h-4 w-4 text-primary" />
              OWASP Security Baseline
            </CardTitle>
            <CardDescription>
              Active authentication, transport, and Kubernetes isolation safeguards
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Argon2id + Strong Passwords", "12+ chars with mixed case & numbers"],
              ["HttpOnly SameSite=Lax Cookie", "Session persists across refresh without Web Storage JWTs"],
              ["CSRF Origin Validation", "State-changing cookie requests verify same-origin"],
              ["Rate Limiting & Payload Caps", "Sliding-window throttling on login, enrollment & writes"],
              ["CSP & Security Headers", "nosniff, DENY/SAMEORIGIN, COOP, CORP, Referrer-Policy"],
              ["K8s Guardrails & RBAC", "Scoped workloads Role, ResourceQuota & GitOps/HPA locks"],
            ].map(([title, desc]) => (
              <div key={title} className="rounded-md border bg-muted/25 p-3">
                <p className="font-semibold text-foreground">{title}</p>
                <p className="mt-1 text-muted-foreground">{desc}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
