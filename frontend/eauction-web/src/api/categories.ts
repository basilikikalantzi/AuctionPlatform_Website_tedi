import { api } from "./index";

export type TopSummary = { key: string; label: string; count: number };

export async function listCategories() {
  const { data } = await api.get("/api/categories");
  return data as TopSummary[];
}

//topKeyOrLabel: string
export async function listTopChildren() {
  return [] as string[];
}

