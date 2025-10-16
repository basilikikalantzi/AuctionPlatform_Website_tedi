import { Navigate } from "react-router-dom";
import { useAuth } from "./authStore";

type Role = "visitor" | "bidder" | "seller" | "admin";

export default function RoleGate({
  roles,
  children,
}: {
  roles: Role[];
  children: React.ReactElement;
}) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/home" replace />;
  return children;
}
