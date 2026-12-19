import * as React from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Box,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Gauge,
  GitBranch,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Network,
  Plus,
  Search,
  Server,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { useTheme } from "@/context/ThemeContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ShinyText } from "@/components/ui/react-bits";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/api";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { label: "Overview", to: "/", icon: LayoutDashboard },
  { label: "AI Copilot", to: "/assistant", icon: Sparkles },
  { label: "Cluster", to: "/cluster", icon: Server },
  { label: "Applications", to: "/applications", icon: Layers },
  { label: "Pods", to: "/pods", icon: Box },
  { label: "Services", to: "/services", icon: Network },
  { label: "Events", to: "/events", icon: CalendarClock },
  { label: "Monitoring", to: "/monitoring", icon: Gauge },
  { label: "GitOps", to: "/gitops", icon: GitBranch },
  { label: "Operations", to: "/operations", icon: History },
  { label: "Activity Logs", to: "/activity", icon: Activity, roles: ["admin"] },
  { label: "Users", to: "/users", icon: Users, roles: ["admin"] },
  { label: "Settings", to: "/settings", icon: Settings },
];

export function AppShell() {
  const { user, logout, hasRole } = useAuth();
  const { clusters, selectedClusterId, selectedCluster, setSelectedClusterId } =
    useCluster();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [paletteQuery, setPaletteQuery] = React.useState("");
  const location = useLocation();
  const navigate = useNavigate();

  React.useEffect(() => {
    setMobileOpen(false);
    setPaletteOpen(false);
  }, [location.pathname]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || hasRole(...item.roles)
  );

  const quickTargets = React.useMemo(() => {
    const base = visibleItems.map((item) => ({
      label: item.label,
      to: item.to,
      hint: "Navigate section",
      icon: item.icon,
    }));
    if (hasRole("admin")) {
      base.push({
        label: "Connect Remote Cluster",
        to: "/cluster?connect=1",
        hint: "Generate kde_ enrollment token",
        icon: Plus,
      });
    }
    const q = paletteQuery.trim().toLowerCase();
    return q
      ? base.filter(
          (entry) =>
            entry.label.toLowerCase().includes(q) ||
            entry.hint.toLowerCase().includes(q)
        )
      : base;
  }, [visibleItems, hasRole, paletteQuery]);

  const currentTitle =
    visibleItems.find((item) =>
      item.to === "/"
        ? location.pathname === "/"
        : location.pathname.startsWith(item.to)
    )?.label ?? "KubeDeploy";

  const clusterStatusColor =
    !selectedCluster || selectedCluster.effective_status === "online"
      ? "bg-emerald-500"
      : selectedCluster.effective_status === "pending"
      ? "bg-amber-500"
      : "bg-red-500";

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-border/80 px-3.5">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="monument-facet flex h-8 w-9 shrink-0 items-center justify-center bg-primary font-mono text-xs font-extrabold text-primary-foreground shadow-[0_0_16px_rgba(248,94,52,0.45)]">
            KD
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold uppercase tracking-[0.12em]">
                <ShinyText text="KubeDeploy" />
              </p>
              <p className="truncate font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                Control Plane
              </p>
            </div>
          )}
        </div>
        {isMobile ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </Button>
        )}
      </div>

      <nav aria-label="Primary" className="flex-1 space-y-1 overflow-y-auto p-2.5">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              title={collapsed && !isMobile ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-lg border border-transparent px-3 py-2 text-sm font-medium transition-all",
                  isActive
                    ? "border-primary/35 bg-primary/12 text-primary shadow-[0_0_18px_rgba(248,94,52,0.14)]"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  collapsed && !isMobile && "justify-center px-2"
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t p-3">
        {(!collapsed || isMobile) && user && (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-2.5 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium">{user.username}</p>
              <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
            </div>
            <Badge variant="secondary" className="shrink-0 uppercase text-[10px]">
              {user.role}
            </Badge>
          </div>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={logout}
          className={cn("w-full", collapsed && !isMobile && "px-2")}
          title="Sign out"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          {(!collapsed || isMobile) && <span>Sign out</span>}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 border-r bg-card/95 backdrop-blur-sm transition-all duration-200 lg:block",
          collapsed ? "w-16" : "w-64"
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r bg-card shadow-xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col bg-monument-radial">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border/80 bg-card/80 px-3 backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0 lg:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="truncate font-display text-base font-bold uppercase tracking-[0.08em] sm:text-lg">
              {currentTitle}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                setPaletteQuery("");
                setPaletteOpen(true);
              }}
              aria-label="Quick jump command palette"
              className="hidden h-8 items-center gap-2 rounded-lg border border-border/80 bg-background/80 px-2.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground md:inline-flex"
            >
              <Search className="h-3.5 w-3.5 text-primary" />
              <span>Quick Jump</span>
              <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px]">
                Ctrl+K
              </kbd>
            </button>
            <div className="flex items-center gap-1.5 rounded-lg border bg-background px-2 py-1 shadow-2xs">
              <span
                aria-hidden="true"
                className={cn("h-2 w-2 shrink-0 rounded-full", clusterStatusColor)}
              />
              <select
                aria-label="Active Kubernetes cluster"
                value={selectedClusterId != null ? String(selectedClusterId) : ""}
                onChange={(e) =>
                  setSelectedClusterId(e.target.value ? Number(e.target.value) : null)
                }
                className="h-6 max-w-[130px] bg-transparent font-mono text-[11px] focus:outline-none sm:max-w-[210px]"
              >
                <option value="">local (direct)</option>
                {clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.effective_status})
                  </option>
                ))}
              </select>
            </div>
            {hasRole("admin") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/cluster?connect=1")}
                className="hidden h-8 gap-1 px-2.5 text-xs sm:inline-flex"
              >
                <Plus className="h-3.5 w-3.5" />
                Connect
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="h-8 w-8"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
          </div>
        </header>

        <main className="bg-dot-grid flex-1 p-3 sm:p-6">
          <div className="mx-auto max-w-7xl space-y-5">
            {selectedCluster && selectedCluster.is_stale && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-600 dark:text-amber-400"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Cluster{" "}
                  <span className="font-mono font-semibold">{selectedCluster.name}</span>{" "}
                  is currently{" "}
                  <span className="font-mono">{selectedCluster.effective_status}</span>.
                  Displayed snapshot data may be stale.
                </span>
              </div>
            )}
            <Outlet />
          </div>
        </main>
      </div>

      {/* Futuristic Command Palette (Ctrl+K) */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-sm"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Quick command palette"
            className="w-full max-w-lg overflow-hidden rounded-xl border border-primary/40 bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-border/80 px-3.5 py-2.5">
              <Search className="h-4 w-4 text-primary" />
              <input
                autoFocus
                type="text"
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Jump to page or action (e.g., pods, monitoring, connect)..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground"
              >
                ESC
              </button>
            </div>
            <div className="max-h-72 divide-y divide-border/50 overflow-y-auto p-1.5">
              {quickTargets.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No matching destinations.
                </p>
              ) : (
                quickTargets.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={`${item.label}-${item.to}`}
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        navigate(item.to);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-primary/10"
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-primary" />
                        <div>
                          <p className="font-medium">{item.label}</p>
                          <p className="text-[11px] text-muted-foreground">{item.hint}</p>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
