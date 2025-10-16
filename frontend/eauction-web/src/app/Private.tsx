import { useEffect } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "./authStore";
import api from "@/api/axios";

export default function Private({ children }: { children: React.ReactElement }) {
  const { token, user, logout } = useAuth();

  // Always call the hook; put checks inside
  useEffect(() => {
    // Make sure we have a token and a user with username
    if (!token || !user?.username) return;
    // do not check for admin 
    if (user.role?.toLowerCase() === "admin") return;

    const onFocus = () => {
      api
        .get(`/auth/status?username=${encodeURIComponent(user.username)}`)
        .then((r) => {
          if (r.data && r.data.approved === false) {
            try {
              logout();
            } finally {
              const msg = encodeURIComponent(
                "Your account was disabled by the admin."
              );
              window.location.assign(`/login?msg=${msg}`);
            }
          }
        })
        .catch(() => {
          /* ignore */
        });
    };

    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [token, user, logout]);

  // The early returns AFTER the hooks
  if (!token || !user) return <Navigate to="/login" replace />;
  if (user.approved === false) return <Navigate to="/welcome?pending=1" replace />;

  return children;
}
