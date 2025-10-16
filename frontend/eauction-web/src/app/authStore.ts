import { create } from "zustand";

type Role = "visitor" | "bidder" | "seller" | "admin";
type User = { id: number; username: string; role: Role; email?: string | null; approved: boolean };

const K_TOKEN = "auth.token";
const K_USER  = "auth.user";

type AuthState = {
  token: string | null;
  user: User | null;
  setAuth: (token: string, user: User) => void;
  logout: () => void;
};

export const useAuth = create<AuthState>((set) => ({
  token: (() => sessionStorage.getItem(K_TOKEN))(),
  user: (() => {
    try {
      const raw = sessionStorage.getItem(K_USER);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  })(),
  setAuth: (token, user) => {
    set({ token, user });
    try {
      sessionStorage.setItem(K_TOKEN, token);
      sessionStorage.setItem(K_USER, JSON.stringify(user));
    } catch { /* ignore */ }
  },
  logout: () => {
    set({ token: null, user: null });
    try {
      sessionStorage.removeItem(K_TOKEN);
      sessionStorage.removeItem(K_USER);
      // For backward compatibility, also remove from localStorage 
      localStorage.removeItem(K_TOKEN);
      localStorage.removeItem(K_USER);
      localStorage.removeItem("token");
      localStorage.removeItem("user");
    } catch { /* ignore */ }
  },
}));
