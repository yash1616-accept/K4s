import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/types/api";
import { PageLoadingSkeleton } from "@/components/ui/state-views";
import { Card, CardContent } from "@/components/ui/card";
import { ShieldAlert } from "lucide-react";

export function ProtectedRoute({ allowedRoles }: { allowedRoles?: UserRole[] }) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="p-6">
        <PageLoadingSkeleton />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    return (
      <div className="p-6">
        <Card className="border-destructive/40">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <ShieldAlert className="h-8 w-8 text-destructive" />
            <h2 className="mt-3 text-base font-semibold">Access Restricted</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Your current role (<span className="font-mono">{user.role}</span>) does not
              have permission to view this page.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <Outlet />;
}
