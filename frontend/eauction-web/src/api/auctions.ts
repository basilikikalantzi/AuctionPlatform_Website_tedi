import { api } from "./index"; 

export type AuctionSummary = {
  id: number;
  title: string;
  currentPrice: number;
  buyPrice?: number;
  firstBid: number;
  numberOfBids: number;
  started: string;
  ends: string;
  categories: string[];
};

export type AuctionDetail = {
  id: number;
  title: string;
  description: string;
  currentPrice: number;
  buyPrice?: number;
  firstBid: number;
  numberOfBids: number;
  started: string;
  ends: string;
  country?: string;
  city?: string;
  address?: string | null;
  latitude: number | null;
  longitude: number | null;
  categories: string[];
  sellerId: number;
  winnerId?: number | null;
  sellerUsername: string;
  winnerUsername?: string | null;
  imageUrls: string[];
};

export type UpdateAuctionRequest = {
  title?: string;
  description?: string | null;
  firstBid?: number;
  buyPrice?: number | null;
  started?: string; // ISO
  ends?: string;    // ISO
  categories?: string[]; // category names
  location?: {
    country?: string | null;
    city?: string | null;
    address?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
};

export type CreateAuctionReq = {
  title: string;
  description: string;
  firstBid: number;
  buyPrice?: number | null;
  started: string; // ISO 8601 **with offset** (π.χ. "2025-09-01T06:00:00.000Z")
  ends: string;    // ISO 8601 **with offset** (π.χ. "2025-09-08T06:00:00.000Z")
  categories: string[];
  location?: { country?: string; city?: string; address?: string; latitude?: number; longitude?: number };
};

export type BidView = {
  id: number;
  bidderId: number;
  bidderUsername: string;
  amount: number;
  time: string;
};

export type SearchParams = {
  status?: "active" | "upcoming";
  q?: string;
  category?: string; // subcategory
  top?: string;      // Top category
  minPrice?: number;
  maxPrice?: number;
  country?: string;
  city?: string;
  buyNowOnly?: boolean;
  page?: number;
  size?: number;
};


// // --- API calls ---
// export async function createAuction(payload: CreateAuctionReq) {
//   const { data } = await api.post<AuctionDetail>("/api/auctions", payload);
//   return data;
// }
function toUtcIso(input: string): string {
  // If it's local (no offset), new Date(input) interprets it as local time and toISOString() gives UTC with Z.
  // If it already has offset/Z, toISOString() just normalizes it to UTC.
  const d = new Date(input);
  if (isNaN(d.getTime())) throw new Error("Invalid datetime: " + input);
  return d.toISOString();
}

export async function createAuction(payload: CreateAuctionReq) {
  const normalized = {
    ...payload,
    started: toUtcIso(payload.started),
    ends: toUtcIso(payload.ends),
  };
  const { data } = await api.post<AuctionDetail>("/api/auctions", normalized);
  return data;
}

export async function listActive(page = 0, size = 12) {
  const { data } = await api.get("/api/auctions/active", { params: { page, size } });
  return data as { content: AuctionSummary[]; totalPages: number };
}

export async function listUpcoming(page = 0, size = 12) {
  const { data } = await api.get("/api/auctions/upcoming", { params: { page, size } });
  return data as { content: AuctionSummary[]; totalPages: number };
}

export async function listMine(page = 0, size = 12) {
  const { data } = await api.get<{ content: AuctionSummary[]; totalElements: number; totalPages: number }>(
    `/api/auctions/mine?page=${page}&size=${size}`
  );
  return data;
}

export async function getAuction(id: number) {
  const { data } = await api.get<AuctionDetail>(`/api/auctions/${id}`);
  return data;
}

export async function updateAuction(id: number, body: UpdateAuctionRequest) {
  const { data } = await api.patch<AuctionDetail>(`/api/auctions/${id}`, body);
  return data;
}

export async function deleteAuction(id: number) {
  await api.delete(`/api/auctions/${id}`);
}

export async function listBids(auctionId: number) {
  console.log("[listBids] call", auctionId);
  const { data } = await api.get<BidView[]>(`/api/auctions/${auctionId}/bids`);
  console.log("[listBids] ok", data?.length);
  return data;
}

export async function createBid(auctionId: number, amount: number) {
  await api.post(`/api/auctions/${auctionId}/bids`, { amount });
}

export async function uploadAuctionImages(auctionId: number, files: File[]) {
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f, f.name)); // κρατάμε το filename

  const { data } = await api.post<string[]>(
    `/api/auctions/${auctionId}/images`,
    fd
  );
  return data;
}

export async function buyNow(auctionId: number) {
  const { data } = await api.post(`/api/auctions/${auctionId}/buy-now`, {});
  return data; // BidView
}


export async function deleteAuctionImage(auctionId: number, filename: string) {
  const enc = encodeURIComponent(filename);
  await api.delete(`/api/auctions/${auctionId}/images/${enc}`);
}

export async function searchAuctions(params: SearchParams) {
  const { data } = await api.get("/api/auctions/search", { params });
  return data as { content: AuctionSummary[]; totalPages: number };
}

export async function listWon(page = 0, size = 20) {
  const { data } = await api.get("/api/auctions/won", { params: { page, size } });
  return data as { content: AuctionSummary[]; totalPages: number };
}