import { api } from "./index";
import type { AuctionSummary } from "./auctions";

export async function listMyRecommendations(size = 8): Promise<AuctionSummary[]> {
  const s = Math.max(1, Math.min(size, 24)); // same limits as the backend
  try {
    const { data } = await api.get(`/api/recommendations/mine`, { params: { size: s } });
    return Array.isArray(data) ? (data as AuctionSummary[]) : [];
  } catch {
    return [];
  }
}
