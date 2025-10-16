import api from "./axios";

export type Role = "visitor" | "bidder" | "seller" | "admin";

export type AdminUserRow = {
  id: number;
  username: string;
  email?: string | null;
  role: Role;
  approved: boolean;
  createdAt: string; // ISO
};

export type UserDetails = AdminUserRow & {
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  address?: string | null;
};

export type Page<T> = {
  content: T[];
  totalPages: number;
  totalElements: number;
  number: number; // current page (0-based)
  size: number;   // page size
};

export const getUsers = (page = 0, size = 20) =>
  api.get<Page<AdminUserRow>>("/admin/users", { params: { page, size } })
     .then(r => r.data);

export const getUser = (id: number) =>
  api.get<UserDetails>(`/admin/users/${id}`).then(r => r.data);

export const approve = (id: number, approved: boolean) =>
  api.patch(`/admin/users/${id}`, { approved }).then(r => r.data);

export const setRole = (id: number, role: Role) =>
  api.patch(`/admin/users/${id}`, { role }).then(r => r.data);
