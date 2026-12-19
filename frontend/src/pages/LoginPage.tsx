import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Eye,
  EyeOff,
  GitBranch,
  Layers,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus,
} from "lucide-react";
import { fetchSetupStatus } from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { cn, extractApiError } from "@/lib/utils";
import type { SetupStatusResponse, UserRole } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AuroraBackdrop,
  BlurFade,
  ShinyText,
  SpotlightCard,
} from "@/components/ui/react-bits";

const loginSchema = z.object({
  username: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1, "Username is required")),
  password: z.string().min(1, "Password is required"),
});

const registerSchema = z.object({
  username: z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(3, "Username must be at least 3 characters")
        .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/, "Letters, numbers, ., _, - only")
    ),
  email: z.string().email("Valid email address is required"),
  password: z
    .string()
    .min(12, "Password must be at least 12 characters")
    .max(128)
    .regex(/[A-Z]/, "Must include at least one uppercase letter")
    .regex(/[a-z]/, "Must include at least one lowercase letter")
    .regex(/[0-9]/, "Must include at least one number"),
  role: z.enum(["viewer", "developer", "admin"]),
  admin_code: z.string().optional(),
});

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

export function LoginPage() {
  const { login, registerAccount, sessionExpired, isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [mode, setMode] = React.useState<"login" | "register">(() =>
    searchParams.get("tab") === "register" ? "register" : "login"
  );
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [setupStatus, setSetupStatus] = React.useState<SetupStatusResponse>({
    has_users: true,
    allow_self_registration: true,
    admin_code_configured: false,
  });

  const fromPath =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || "/";

  React.useEffect(() => {
    if (isAuthenticated) {
      navigate(fromPath, { replace: true });
    }
  }, [isAuthenticated, navigate, fromPath]);

  React.useEffect(() => {
    let active = true;
    fetchSetupStatus()
      .then((res) => {
        if (active && res && typeof res.has_users === "boolean") {
          setSetupStatus(res);
          if (!res.has_users) {
            setMode("register");
          }
        }
      })
      .catch(() => {
        // Keep safe defaults if setup-status is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });

  const registerForm = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      username: "",
      email: "",
      password: "",
      role: setupStatus.has_users ? "developer" : "admin",
      admin_code: "",
    },
  });

  const selectedRegRole = registerForm.watch("role");
  const regPasswordValue = registerForm.watch("password") || "";
  const regUsernameValue = (registerForm.watch("username") || "").trim();

  const onLoginSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      await login(values.username, values.password);
      navigate(fromPath, { replace: true });
    } catch (err) {
      setServerError(extractApiError(err, "Invalid username or password"));
    }
  };

  const onRegisterSubmit = async (values: RegisterValues) => {
    setServerError(null);
    try {
      await registerAccount({
        username: values.username,
        email: values.email,
        password: values.password,
        role: values.role as UserRole,
        admin_code: values.admin_code?.trim() || undefined,
      });
      navigate(fromPath, { replace: true });
    } catch (err) {
      setServerError(extractApiError(err, "Unable to create account"));
    }
  };

  return (
    <AuroraBackdrop className="min-h-screen">
      <div className="absolute right-4 top-4 z-20">
        <Button
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="bg-card/80 backdrop-blur-sm"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>

      <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8">
        <BlurFade className="hidden space-y-6 lg:col-span-6 lg:block">
          <div className="space-y-3">
            <p className="font-mono text-xs uppercase tracking-[0.24em] text-primary">
              // OPERATOR AUTHENTICATION GATE
            </p>
            <h1 className="font-display text-4xl font-extrabold uppercase tracking-tight sm:text-5xl">
              OPERATE KUBERNETES WITH{" "}
              <ShinyText text="KUBEDEPLOY" className="font-extrabold" />
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">
              Deploy applications, inspect pod logs, monitor cluster capacity, enforce
              GitOps/HPA guardrails, and connect remote clusters over outbound HTTPS
              without exposing Kubernetes APIs publicly.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <SpotlightCard className="p-4">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Zero-Trust Multi-Cluster
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Outbound-only cluster agents with short-lived enrollment tokens and
                allowlisted operations.
              </p>
            </SpotlightCard>
            <SpotlightCard className="p-4">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Layers className="h-4 w-4 text-primary" />
                Full App Lifecycle
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Create, rolling-update, scale, restart, diagnose, and roll back across
                scoped namespaces.
              </p>
            </SpotlightCard>
            <SpotlightCard className="p-4 sm:col-span-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <GitBranch className="h-4 w-4 text-primary" />
                GitOps & Observability Built In
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Argo CD ownership checks, Prometheus /metrics, HPA protection, and
                real-time Metrics Server telemetry.
              </p>
            </SpotlightCard>
          </div>
        </BlurFade>

        {/* Auth Card */}
        <BlurFade delayMs={60} className="mx-auto w-full max-w-md lg:col-span-6">
          <div className="mb-6 flex flex-col items-center text-center lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground font-mono text-sm font-bold shadow-sm">
              KD
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">
              <ShinyText text="KubeDeploy" />
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Self-Hosted Kubernetes Internal Developer Platform
            </p>
          </div>

          <SpotlightCard className="shadow-lg">
            <CardHeader className="pb-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="hidden h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground font-mono text-xs font-bold lg:flex">
                    KD
                  </div>
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      {mode === "login" ? (
                        <>
                          <Lock className="h-4 w-4 text-primary" />
                          Sign in to continue
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4 text-primary" />
                          Create your account
                        </>
                      )}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {mode === "login"
                        ? "Use your KubeDeploy account credentials."
                        : setupStatus.has_users
                        ? "Register a developer, viewer, or invited admin account."
                        : "Initial setup: create your first cluster administrator."}
                    </CardDescription>
                  </div>
                </div>
                {!setupStatus.has_users && (
                  <Badge variant="secondary" className="text-[10px]">
                    First Run
                  </Badge>
                )}
              </div>

              {/* Enterprise Tab Switcher */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 rounded-lg border bg-muted/60 p-1 text-xs font-medium"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "login"}
                  onClick={() => {
                    setMode("login");
                    setServerError(null);
                  }}
                  className={cn(
                    "rounded-md py-1.5 transition-all",
                    mode === "login"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "register"}
                  disabled={!setupStatus.allow_self_registration && setupStatus.has_users}
                  onClick={() => {
                    setMode("register");
                    setServerError(null);
                  }}
                  className={cn(
                    "rounded-md py-1.5 transition-all disabled:cursor-not-allowed disabled:opacity-50",
                    mode === "register"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Register
                </button>
              </div>
            </CardHeader>

            <CardContent>
              {sessionExpired && mode === "login" && (
                <div
                  role="alert"
                  className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400"
                >
                  Your session has expired. Please sign in again.
                </div>
              )}

              {serverError && (
                <div
                  role="alert"
                  className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {serverError}
                </div>
              )}

              {mode === "login" ? (
                <form
                  onSubmit={loginForm.handleSubmit(onLoginSubmit)}
                  className="space-y-4"
                  noValidate
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      autoComplete="username"
                      placeholder="Enter username"
                      {...loginForm.register("username")}
                    />
                    {loginForm.formState.errors.username && (
                      <p className="text-xs text-destructive">
                        {loginForm.formState.errors.username.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="password">Password</Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Enter password"
                        className="pr-9"
                        {...loginForm.register("password")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Mask input" : "Reveal input"}
                        className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {loginForm.formState.errors.password && (
                      <p className="text-xs text-destructive">
                        {loginForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={loginForm.formState.isSubmitting}
                  >
                    {loginForm.formState.isSubmitting ? "Signing in..." : "Sign in"}
                  </Button>
                </form>
              ) : (
                <form
                  onSubmit={registerForm.handleSubmit(onRegisterSubmit)}
                  className="space-y-3.5"
                  noValidate
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="reg-username">Username</Label>
                      <Input
                        id="reg-username"
                        autoComplete="username"
                        placeholder="Choose username"
                        {...registerForm.register("username")}
                      />
                      {registerForm.formState.errors.username && (
                        <p className="text-xs text-destructive">
                          {registerForm.formState.errors.username.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="reg-role">Account Role</Label>
                      <select
                        id="reg-role"
                        {...registerForm.register("role")}
                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <option value="developer">Developer</option>
                        <option value="viewer">Viewer (Read-Only)</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="reg-email">Email</Label>
                    <Input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      placeholder="user@organization.com"
                      {...registerForm.register("email")}
                    />
                    {registerForm.formState.errors.email && (
                      <p className="text-xs text-destructive">
                        {registerForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="reg-password">Password (min 12 chars)</Label>
                    <div className="relative">
                      <Input
                        id="reg-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="At least 12 characters"
                        className="pr-9"
                        {...registerForm.register("password")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Mask input" : "Reveal input"}
                        className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {registerForm.formState.errors.password && (
                      <p className="text-xs text-destructive">
                        {registerForm.formState.errors.password.message}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                      {[
                        ["12+ characters", regPasswordValue.length >= 12],
                        [
                          "Upper & lowercase",
                          /[A-Z]/.test(regPasswordValue) &&
                            /[a-z]/.test(regPasswordValue),
                        ],
                        ["At least 1 number", /[0-9]/.test(regPasswordValue)],
                        [
                          "No username",
                          !regUsernameValue ||
                            !regPasswordValue
                              .toLowerCase()
                              .includes(regUsernameValue.toLowerCase()),
                        ],
                      ].map(([label, ok]) => (
                        <span
                          key={String(label)}
                          className={cn(
                            "rounded border px-2 py-0.5 transition-colors",
                            ok
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "border-border bg-muted/40 text-muted-foreground"
                          )}
                        >
                          {ok ? "✓ " : "○ "}
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>

                  {selectedRegRole === "admin" && setupStatus.has_users && (
                    <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
                      <Label htmlFor="reg-admin-code">Admin Invite Code</Label>
                      <Input
                        id="reg-admin-code"
                        type="password"
                        placeholder="Required when users already exist"
                        {...registerForm.register("admin_code")}
                      />
                      <p className="text-[11px] text-muted-foreground">
                        {setupStatus.admin_code_configured
                          ? "Enter your organization's ADMIN_REGISTRATION_CODE."
                          : "ADMIN_REGISTRATION_CODE is unset on the server; sign in as an existing Admin and use Users to promote/add Admins."}
                      </p>
                    </div>
                  )}

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={registerForm.formState.isSubmitting}
                  >
                    {registerForm.formState.isSubmitting
                      ? "Creating account..."
                      : "Create Account"}
                  </Button>
                </form>
              )}

              <p className="mt-5 text-center text-[11px] text-muted-foreground">
                KubeDeploy Control Plane · Protected by Argon2 + JWT RBAC
              </p>
            </CardContent>
          </SpotlightCard>
        </BlurFade>
      </div>
    </AuroraBackdrop>
  );
}
