import axios from "axios";

// Keep JWT strictly in memory + backend HttpOnly cookie (never store JWT in Web Storage).
let accessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
const SESSION_HINT_KEY = "kd_session_active";

function setSessionHint(active: boolean) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, "1");
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export function hasSessionHint(): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    return window.localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
  setSessionHint(Boolean(token));
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

const baseURL = import.meta.env.VITE_API_BASE_URL || "";

export const apiClient = axios.create({
  baseURL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    "X-Requested-With": "XMLHttpRequest",
  },
});

apiClient.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url ?? "";
    if (
      status === 401 &&
      !url.includes("/api/auth/login") &&
      !url.includes("/api/auth/register-public")
    ) {
      setAccessToken(null);
      unauthorizedHandler?.();
    }
    return Promise.reject(error);
  }
);
