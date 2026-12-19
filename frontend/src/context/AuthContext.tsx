import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getAccessToken,
  hasSessionHint,
  setAccessToken,
  setUnauthorizedHandler,
} from "@/api/client";
import {
  fetchCurrentUser,
  loginRequest,
  logoutRequest,
  registerPublicRequest,
} from "@/api/endpoints";
import type { User, UserRole } from "@/types/api";

interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionExpired: boolean;
  login: (username: string, password: string) => Promise<User>;
  registerAccount: (payload: {
    username: string;
    email: string;
    password: string;
    role: UserRole;
    admin_code?: string;
  }) => Promise<User>;
  logout: () => void;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = React.useState<User | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(() =>
    Boolean(getAccessToken() || hasSessionHint())
  );
  const [sessionExpired, setSessionExpired] = React.useState(false);

  const logout = React.useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setSessionExpired(false);
    queryClient.clear();
    logoutRequest().catch(() => {});
  }, [queryClient]);

  React.useEffect(() => {
    setUnauthorizedHandler(() => {
      setAccessToken(null);
      setUser(null);
      setSessionExpired(true);
      queryClient.clear();
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient]);

  React.useEffect(() => {
    let active = true;
    const shouldRestore = Boolean(getAccessToken() || hasSessionHint());
    if (!shouldRestore) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    fetchCurrentUser()
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (active) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = React.useCallback(async (username: string, password: string) => {
    setSessionExpired(false);
    const tokenResp = await loginRequest(username.trim(), password);
    setAccessToken(tokenResp.access_token);
    const me = await fetchCurrentUser();
    setUser(me);
    return me;
  }, []);

  const registerAccount = React.useCallback(
    async (payload: {
      username: string;
      email: string;
      password: string;
      role: UserRole;
      admin_code?: string;
    }) => {
      setSessionExpired(false);
      const resp = await registerPublicRequest(payload);
      setAccessToken(resp.access_token);
      setUser(resp.user);
      return resp.user;
    },
    []
  );

  const hasRole = React.useCallback(
    (...roles: UserRole[]) => Boolean(user && roles.includes(user.role)),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        sessionExpired,
        login,
        registerAccount,
        logout,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
