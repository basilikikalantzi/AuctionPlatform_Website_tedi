import api from "./axios";

const K_TOKEN = "auth.token";
const K_USER  = "auth.user";

export function getToken(): string | null {
  return sessionStorage.getItem(K_TOKEN);
}
export function getCurrentUser() {
  try { return JSON.parse(sessionStorage.getItem(K_USER) ?? "null"); } catch { return null; }
}
export function logout() {
  sessionStorage.removeItem(K_TOKEN);
  sessionStorage.removeItem(K_USER);
}

export function isTokenValidNow(token?: string | null): boolean {
  if (!token) return false;
  try {
    const [, payload] = token.split(".");
    const { exp } = JSON.parse(atob(payload));
    const now = Math.floor(Date.now()/1000);
    return exp > now + 5;
  } catch {
    return false;
  }
}

export async function login(body: { username: string; password: string }) {
  const data = await api.post("auth/login", body).then(r => r.data);
  sessionStorage.setItem(K_TOKEN, data.token);
  sessionStorage.setItem(K_USER, JSON.stringify(data.user));
  return data;
}
