import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import {
  createUserRequest,
  fetchUsers,
  updateUserRequest,
} from "@/api/endpoints";
import { extractApiError, formatDateTime } from "@/lib/utils";
import type { User, UserRole } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageLoadingSkeleton,
} from "@/components/ui/state-views";

const createUserSchema = z.object({
  username: z.string().min(3, "Minimum 3 characters").max(100),
  email: z.string().email("Valid email required"),
  password: z.string().min(12, "Minimum 12 characters").max(128),
  role: z.enum(["admin", "developer", "viewer"]),
});

type CreateUserValues = z.infer<typeof createUserSchema>;

export function UsersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [createOpen, setCreateOpen] = React.useState(false);
  const [toggleTarget, setToggleTarget] = React.useState<User | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: fetchUsers,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { username: "", email: "", password: "", role: "viewer" },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateUserValues) => createUserRequest(values),
    onSuccess: (created) => {
      toast({
        title: "User created",
        description: `${created.username} (${created.role}) has been added.`,
        variant: "success",
      });
      setCreateOpen(false);
      reset();
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["activity"] });
    },
    onError: (err) => {
      toast({
        title: "Failed to create user",
        description: extractApiError(err, "Unable to create user"),
        variant: "error",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: number;
      payload: { role?: UserRole; is_active?: boolean };
    }) => updateUserRequest(userId, payload),
    onSuccess: (updated) => {
      toast({
        title: "User updated",
        description: `${updated.username}: ${updated.role}, ${
          updated.is_active ? "Active" : "Inactive"
        }.`,
        variant: "success",
      });
      setToggleTarget(null);
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["activity"] });
    },
    onError: (err) => {
      toast({
        title: "Update blocked",
        description: extractApiError(err, "Unable to update user"),
        variant: "error",
      });
      setToggleTarget(null);
    },
  });

  if (usersQuery.isLoading) return <PageLoadingSkeleton rows={4} />;
  if (usersQuery.error) {
    return (
      <ErrorState
        message={extractApiError(usersQuery.error, "Failed to load users")}
        onRetry={() => usersQuery.refetch()}
      />
    );
  }

  const users = usersQuery.data?.users ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">User Management</h2>
          <p className="text-sm text-muted-foreground">
            Manage platform accounts and RBAC roles (admin, developer, viewer)
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4" />
          Create User
        </Button>
      </div>

      {users.length === 0 ? (
        <EmptyState
          title="No users found"
          description="Create an account to grant access to KubeDeploy."
        />
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {users.map((u) => (
              <Card key={u.id}>
                <CardContent className="space-y-3 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{u.username}</p>
                      <p className="truncate text-muted-foreground">{u.email}</p>
                    </div>
                    <StatusBadge status={u.is_active ? "Active" : "Inactive"} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <select
                      aria-label={`Mobile role for ${u.username}`}
                      value={u.role}
                      disabled={updateMutation.isPending}
                      onChange={(e) =>
                        updateMutation.mutate({
                          userId: u.id,
                          payload: { role: e.target.value as UserRole },
                        })
                      }
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="admin">admin</option>
                      <option value="developer">developer</option>
                      <option value="viewer">viewer</option>
                    </select>
                    <Button
                      size="sm"
                      variant={u.is_active ? "outline" : "secondary"}
                      onClick={() => setToggleTarget(u)}
                    >
                      {u.is_active ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="hidden md:block">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Username</th>
                      <th className="px-4 py-3 font-medium">Email</th>
                      <th className="px-4 py-3 font-medium">Role</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Created</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-muted/40">
                        <td className="px-4 py-3 font-medium text-xs">{u.username}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {u.email}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Role for ${u.username}`}
                            value={u.role}
                            disabled={updateMutation.isPending}
                            onChange={(e) =>
                              updateMutation.mutate({
                                userId: u.id,
                                payload: { role: e.target.value as UserRole },
                              })
                            }
                            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                          >
                            <option value="admin">admin</option>
                            <option value="developer">developer</option>
                            <option value="viewer">viewer</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={u.is_active ? "Active" : "Inactive"} />
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {formatDateTime(u.created_at)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant={u.is_active ? "outline" : "secondary"}
                            onClick={() => setToggleTarget(u)}
                          >
                            {u.is_active ? "Deactivate" : "Activate"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Create User Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create User</DialogTitle>
            <DialogDescription>
              Create a new KubeDeploy account with a role-based access level.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleSubmit((values) => createMutation.mutate(values))}
            className="mt-3 space-y-3"
            noValidate
          >
            <div className="space-y-1">
              <Label htmlFor="new-username">Username</Label>
              <Input id="new-username" {...register("username")} />
              {errors.username && (
                <p className="text-xs text-destructive">{errors.username.message}</p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-email">Email</Label>
              <Input id="new-email" type="email" {...register("email")} />
              {errors.email && (
                <p className="text-xs text-destructive">{errors.email.message}</p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-password">Password (min 12 chars)</Label>
              <Input id="new-password" type="password" {...register("password")} />
              {errors.password && (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-role">Role</Label>
              <select
                id="new-role"
                {...register("role")}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="viewer">viewer (Read-only)</option>
                <option value="developer">developer (Scale & Logs)</option>
                <option value="admin">admin (Full access)</option>
              </select>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Create User"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate/Activate Confirm */}
      {toggleTarget && (
        <ConfirmDialog
          open={Boolean(toggleTarget)}
          onOpenChange={(open) => {
            if (!open) setToggleTarget(null);
          }}
          title={`${toggleTarget.is_active ? "Deactivate" : "Activate"} ${
            toggleTarget.username
          }?`}
          description={
            toggleTarget.is_active
              ? "Deactivated accounts cannot sign in. The last active administrator cannot be deactivated."
              : "This will re-enable login access for this user."
          }
          confirmLabel={toggleTarget.is_active ? "Deactivate" : "Activate"}
          destructive={toggleTarget.is_active}
          loading={updateMutation.isPending}
          onConfirm={() =>
            updateMutation.mutate({
              userId: toggleTarget.id,
              payload: { is_active: !toggleTarget.is_active },
            })
          }
        />
      )}

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">RBAC</Badge>
        <span>
          Backend enforces that the last active administrator cannot be demoted or
          deactivated.
        </span>
      </div>
    </div>
  );
}
