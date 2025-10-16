import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

type ApiErrorBody = { status?: number; error?: string; message?: string; [k: string]: unknown };

const BASE_URL = import.meta.env.VITE_API_URL ?? "https://localhost:8443";

const api = axios.create({ baseURL: BASE_URL, withCredentials: true });

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = sessionStorage.getItem("auth.token");
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error: unknown) => {
    if (error instanceof AxiosError) {
      const status = error.response?.status;
      const data = error.response?.data as ApiErrorBody | undefined;
      console.error("API error:", { url: error.config?.url, status, data, message: error.message });
    }
    return Promise.reject(error);
  }
);

export default api;
