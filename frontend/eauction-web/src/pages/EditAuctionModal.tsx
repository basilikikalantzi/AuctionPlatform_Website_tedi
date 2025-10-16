import { useEffect, useState, useCallback, useRef } from "react";
import {
  getAuction,
  updateAuction,
  uploadAuctionImages,
  deleteAuctionImage,
  type AuctionDetail,
  type UpdateAuctionRequest,
} from "@/api/auctions";
import { toMessage } from "@/api/errorMap";
import ImageUploader from "@/pages/ImageUploader";
import LocationPicker from "@/pages/LocationPicker";

type Props = {
  auctionId: number;
  open: boolean;
  onClose: (updated?: AuctionDetail) => void;
};

type FieldErrs = Partial<
  Record<"location.country" | "location.city" | "location.address", string>
>;

const pad = (n: number) => String(n).padStart(2, "0");
/** Convert ISO -> value for <input type="datetime-local"> (local time) */
function toLocalInputFromIso(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** Convert local datetime string -> server UTC ISO instant */
function toServerInstantUtc(v?: string) {
  if (!v) return undefined;
  const withSec = v.length === 16 ? `${v}:00` : v;
  return new Date(withSec).toISOString();
}

const API_BASE = import.meta.env.VITE_API_URL ?? "https://localhost:8443";
const toImg = (u: string) =>
  u?.startsWith("http")
    ? u
    : `${API_BASE}${u?.startsWith("/uploads/") ? u : "/uploads/" + (u ?? "")}`;
const fileFromUrl = (u: string) =>
  decodeURIComponent(u.split("?")[0].split("/").pop() || "");

/* ---------- Geocoding types & helpers ---------- */
type GeocodeFeature = GeoJSON.Feature & {
  center?: [number, number];
  place_name?: string;
  context?: unknown;
};
type GeocodeResponse = { features?: GeocodeFeature[] };

type ContextItem = { id?: string; text?: string; properties?: { kind?: string } };
function isContextItem(x: unknown): x is ContextItem {
  if (!x || typeof x !== "object") return false;
  const o = x as { id?: unknown; text?: unknown; properties?: unknown };
  const hasId = typeof o.id === "string";
  const hasText = typeof o.text === "string";
  const hasKind =
    o.properties != null &&
    typeof o.properties === "object" &&
    typeof (o.properties as { kind?: unknown }).kind === "string";
  return hasId || hasText || hasKind;
}
/** Extract admin parts (country/city) from MapTiler feature context */
function pickAdminFromContext(ctx: unknown): { country?: string; city?: string } {
  const out: { country?: string; city?: string } = {};
  if (!Array.isArray(ctx)) return out;

  const items = (ctx as unknown[]).filter(isContextItem) as ContextItem[];

  // country
  const ctry =
    items.find((i) => i.properties?.kind === "country") ||
    items.find((i) => (i.id ?? "").startsWith("country"));
  if (ctry?.text) out.country = ctry.text;

  // city/locality kinds
  const cityKinds = ["city", "place", "locality", "town", "village", "municipality"];
  const cityItem =
    items.find((i) => cityKinds.includes(i.properties?.kind ?? "")) ||
    items.find((i) => cityKinds.some((k) => (i.id ?? "").startsWith(k)));
  if (cityItem?.text) out.city = cityItem.text;

  return out;
}
/** Strict geocode with country + city + address */
async function geocodeDetailed(country: string, city: string, address: string) {
  const key = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
  if (!key) return null;
  const q = [address, city, country].filter(Boolean).join(", ");
  const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?limit=1&key=${key}&language=el`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data: GeocodeResponse = await res.json();
  const f = data.features?.[0];
  if (!f || !Array.isArray(f.center)) return null;
  const [lng, lat] = f.center;
  const admin = pickAdminFromContext(f.context);
  return { longitude: lng, latitude: lat, country: admin.country, city: admin.city, place_name: f.place_name };
}
/** Loose geocode by address (+ optional country hint) */
async function geocodeLoose(address: string, country?: string) {
  const key = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
  if (!key) return null;
  const q = country ? `${address}, ${country}` : address;
  const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?limit=1&key=${key}&language=el`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data: GeocodeResponse = await res.json();
  const f = data.features?.[0];
  if (!f || !Array.isArray(f.center)) return null;
  const [lng, lat] = f.center;
  const admin = pickAdminFromContext(f.context);
  return { longitude: lng, latitude: lat, country: admin.country, city: admin.city, place_name: f.place_name };
}

/** Backfill country/city from address when picker doesn't provide them */
async function backfillAdminFromAddress(address: string, countryHint?: string) {
  const loose = await geocodeLoose(address, countryHint);
  if (!loose) return null;
  return { country: loose.country, city: loose.city };
}

/** Normalize strings for equality checks (case/diacritics insensitive) */
function norm(s?: string) {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}
function same(a?: string, b?: string) {
  return norm(a) === norm(b);
}
/** Haversine distance in km */
function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180, la2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* ========================= Component ========================= */
export default function EditAuctionModal({ auctionId, open, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErrs, setFieldErrs] = useState<FieldErrs>({});
  const [a, setA] = useState<AuctionDetail | null>(null);

  // form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState<string | null>("");
  const [firstBid, setFirstBid] = useState<number>(1);
  const [buyPrice, setBuyPrice] = useState<number | null>(null);
  const [started, setStarted] = useState<string>("");
  const [ends, setEnds] = useState<string>("");
  const [cats, setCats] = useState<string>("");

  // location
  const [country, setCountry] = useState<string>("");
  const [city, setCity] = useState<string>("");
  const [address, setAddress] = useState<string>("");
  const [latitude, setLatitude] = useState<string>("");
  const [longitude, setLongitude] = useState<string>("");

  // images
  const [newFiles, setNewFiles] = useState<File[]>([]);

  const [geoBusy, setGeoBusy] = useState(false);
  const geocodeLockRef = useRef(false);

  // Load auction details when modal opens or id changes
  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    setFieldErrs({});
    try {
      const data = await getAuction(auctionId);
      setA(data);
      setTitle(data.title);
      setDescription(data.description ?? "");
      setFirstBid(data.firstBid);
      setBuyPrice(data.buyPrice ?? null);
      setStarted(toLocalInputFromIso(data.started));
      setEnds(toLocalInputFromIso(data.ends));
      setCats(data.categories.join(", "));
      setCountry(data.country ?? "");
      setCity(data.city ?? "");
      setAddress(data.address ?? "");
      setLatitude(data.latitude != null ? String(data.latitude) : "");
      setLongitude(data.longitude != null ? String(data.longitude) : "");
      setNewFiles([]);
    } catch (e) {
      setErr(toMessage(e));
    } finally {
      setLoading(false);
    }
  }, [auctionId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const hasLocErrors = Boolean(
    fieldErrs["location.country"] || fieldErrs["location.city"] || fieldErrs["location.address"]
  );
  const hint = (k: keyof FieldErrs) =>
    fieldErrs[k] && <div className="text-xs text-red-400 mt-1">{fieldErrs[k]}</div>;

  // ----- LIVE VALIDATION -----
  /** Validate location fields against geocoder and optional lat/lon distance */
  const validateLocationConsistency = async (
    c: string,
    ci: string,
    ad: string,
    latStr?: string,
    lonStr?: string
  ) => {
    const errs: FieldErrs = {};

    if (!c || !ci || !ad) {
      if (!c) errs["location.country"] = "Required.";
      if (!ci) errs["location.city"] = "Required.";
      if (!ad) errs["location.address"] = "Required.";
      setFieldErrs(errs);
      return false;
    }

    const strict = await geocodeDetailed(c, ci, ad);
    if (!strict) {
      errs["location.address"] = "Address not found.";
      setFieldErrs(errs);
      return false;
    }

    const loose = await geocodeLoose(ad, c);
    if (loose?.country && !same(loose.country, c)) {
      errs["location.country"] = `Address suggests country: ${loose.country}`;
    }
    if (loose?.city && !same(loose.city, ci)) {
      errs["location.city"] = `Address suggests city: ${loose.city}`;
    }

    if (!same(c, strict.country)) {
      errs["location.country"] = `Suggested: ${strict.country ?? "—"}`;
    }
    if (!same(ci, strict.city)) {
      errs["location.city"] = `Suggested: ${strict.city ?? "—"}`;
    }

    if (latStr && lonStr) {
      const distKm = haversineKm(
        { lat: Number(latStr), lng: Number(lonStr) },
        { lat: strict.latitude, lng: strict.longitude }
      );
      if (distKm > 20) {
        errs["location.address"] = `The pin is ~${distKm.toFixed(1)}km away from the address.`;
      }
    }

    setFieldErrs(errs);
    return Object.keys(errs).length === 0;
  };

  /** Try geocoding when fields change; also backfill lat/lon */
  const triggerGeocodeFromInputs = async () => {
    const c = (country ?? "").trim();
    const ci = (city ?? "").trim();
    const ad = (address ?? "").trim();
    if (!c || !ci || !ad) {
      setLatitude("");
      setLongitude("");
      return;
    }
    if (geocodeLockRef.current) return;
    geocodeLockRef.current = true;
    setGeoBusy(true);
    try {
      const ok = await validateLocationConsistency(c, ci, ad, latitude, longitude);
      if (ok) {
        const strict = await geocodeDetailed(c, ci, ad);
        if (strict) {
          setLatitude(String(strict.latitude));
          setLongitude(String(strict.longitude));
        }
      }
    } finally {
      geocodeLockRef.current = false;
      setGeoBusy(false);
    }
  };

  /** Submit updates to the backend; upload images if provided */
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    setFieldErrs({});

    try {
      const c = (country ?? "").trim();
      const ci = (city ?? "").trim();
      const ad = (address ?? "").trim();

      const ok = await validateLocationConsistency(c, ci, ad, latitude, longitude);
      if (!ok) {
        setErr("Fix the location errors before saving.");
        setSaving(false);
        return;
      }

      const strict = await geocodeDetailed(c, ci, ad); // safe after ok
      const body: UpdateAuctionRequest = {
        title: title.trim() || undefined,
        description: (description ?? "").trim(),
        firstBid: Number.isFinite(firstBid) ? firstBid : undefined,
        buyPrice: buyPrice === null || buyPrice === undefined ? null : buyPrice,
        started: toServerInstantUtc(started),
        ends: toServerInstantUtc(ends),
        categories: cats.split(",").map((s) => s.trim()).filter(Boolean),
        location: {
          country: c,
          city: ci,
          address: strict?.place_name ?? ad,
          latitude: latitude ? Number(latitude) : strict?.latitude ?? null,
          longitude: longitude ? Number(longitude) : strict?.longitude ?? null,
        },
      };

      const updated = await updateAuction(auctionId, body);

      if (newFiles.length > 0) {
        try {
          await uploadAuctionImages(auctionId, newFiles);
        } catch (e) {
          console.warn("Image upload failed:", e);
        }
      }

      onClose(updated);
    } catch (e) {
      setErr(toMessage(e));
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center edit-overlay-login">
      {/* light panel (NOT black anymore) */}
      <div className="w-[min(900px,94vw)] max-h-[90vh] overflow-auto rounded-2xl edit-panel-solid text-slate-900 shadow-2xl p-4 sm:p-6">

        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xl font-semibold">Edit Auction</h3>
          <button type="button" className="btn btn-close" onClick={() => onClose()}>
            Close
          </button>
        </div>

        {loading ? (
          <div className="h-40 rounded-xl bg-black/5 animate-pulse" />
        ) : err ? (
          <div className="bg-red-50 text-red-700 border border-red-200 px-3 py-2 rounded-xl">{err}</div>
        ) : !a ? null : (
          <form className="grid gap-3" onSubmit={onSubmit}>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="grid gap-1">
                <span className="text-sm opacity-80">Title</span>
                <input
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </label>
              <label className="grid gap-1">
                <span className="text-sm opacity-80">Categories (comma-separated)</span>
                <input
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300"
                  value={cats}
                  onChange={(e) => setCats(e.target.value)}
                />
              </label>
            </div>

            <label className="grid gap-1">
              <span className="text-sm opacity-80">Description</span>
              <textarea
                className="px-3 py-2 rounded-xl bg-white border border-slate-300 min-h-24"
                value={description ?? ""}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <div className="grid sm:grid-cols-4 gap-3">
              <label className="grid gap-1">
                <span className="text-sm opacity-80">First Bid</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300"
                  value={firstBid}
                  onChange={(e) => setFirstBid(Number(e.target.value))}
                />
              </label>
              <label className="grid gap-1">
                <span className="text-sm opacity-80">Buy Now (leave empty to remove)</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300"
                  value={buyPrice ?? ""}
                  onChange={(e) => setBuyPrice(e.target.value === "" ? null : Number(e.target.value))}
                />
              </label>
              <label className="grid gap-1">
                <span className="text-sm opacity-80">Start</span>
                <input
                  type="datetime-local"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300"
                  value={started}
                  onChange={(e) => setStarted(e.target.value)}
                />
              </label>
              <label className="grid gap-1">
                <span className="text-sm opacity-80">End</span>
                <input
                  type="datetime-local"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300"
                  value={ends}
                  onChange={(e) => setEnds(e.target.value)}
                />
              </label>
            </div>

            <fieldset className="border border-slate-200 rounded-xl p-3">
              <legend className="px-2 text-sm opacity-80">Location</legend>

              <div className="grid sm:grid-cols-3 gap-3 mb-2">
                <div>
                  <input
                    placeholder="Country"
                    className="px-3 py-2 rounded-xl bg-white border border-slate-300 w-full"
                    value={country}
                    onChange={(e) => {
                      setCountry(e.target.value);
                      setLatitude("");
                      setLongitude("");
                    }}
                    onBlur={triggerGeocodeFromInputs}
                  />
                  {hint("location.country")}
                </div>
                <div>
                  <input
                    placeholder="City"
                    className="px-3 py-2 rounded-xl bg-white border border-slate-300 w-full"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setLatitude("");
                      setLongitude("");
                    }}
                    onBlur={triggerGeocodeFromInputs}
                  />
                  {hint("location.city")}
                </div>
                <div>
                  <input
                    placeholder="Address"
                    className="px-3 py-2 rounded-xl bg-white border border-slate-300 w-full"
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      setLatitude("");
                      setLongitude("");
                    }}
                    onBlur={triggerGeocodeFromInputs}
                  />
                  {hint("location.address")}
                </div>
              </div>

              <LocationPicker
                value={{
                  country,
                  city,
                  address,
                  latitude: latitude ? Number(latitude) : null,
                  longitude: longitude ? Number(longitude) : null,
                }}
                onChange={async (loc) => {
                  // 1) write whatever the picker sends
                  if (typeof loc.country === "string") setCountry(loc.country);
                  if (typeof loc.city === "string") setCity(loc.city);
                  if (typeof loc.address === "string") setAddress(loc.address);
                  if (typeof loc.latitude === "number" || loc.latitude === null) {
                    setLatitude(loc.latitude != null ? String(loc.latitude) : "");
                  }
                  if (typeof loc.longitude === "number" || loc.longitude === null) {
                    setLongitude(loc.longitude != null ? String(loc.longitude) : "");
                  }

                  // current values
                  let c = String(loc.country ?? country ?? "");
                  let ci = String(loc.city ?? city ?? "");
                  const ad = String(loc.address ?? address ?? "");

                  // 2) backfill admin if missing
                  if ((!c || !ci) && ad) {
                    const filled = await backfillAdminFromAddress(ad, c || undefined);
                    if (!c && filled?.country) {
                      c = filled.country;
                      setCountry(filled.country);
                    }
                    if (!ci && filled?.city) {
                      ci = filled.city;
                      setCity(filled.city);
                    }
                  }

                  // 3) immediate validation
                  await validateLocationConsistency(
                    c,
                    ci,
                    ad,
                    String(loc.latitude ?? ""),
                    String(loc.longitude ?? "")
                  );
                }}
              />
              <div className="text-xs text-slate-600 mt-2">
                {geoBusy
                  ? "Finding coordinates…"
                  : latitude && longitude
                  ? `Coordinates: ${latitude}, ${longitude}`
                  : "No coordinates"}
              </div>
            </fieldset>

            {/* IMAGES */}
            <fieldset className="border border-slate-200 rounded-xl p-3">
              <legend className="px-2 text-sm opacity-80">Images (optional)</legend>

              <ImageUploader onFilesSelected={setNewFiles} />

              {a.imageUrls?.filter(Boolean).length ? (
                <>
                  <div className="text-sm opacity-80 mt-3">Already uploaded:</div>
                  <div className="grid grid-cols-3 gap-2 mt-1">
                    {a.imageUrls.filter(Boolean).map((u, i) => (
                      <div key={i} className="relative group">
                        <img
                          src={toImg(u)}
                          alt={`img-${i}`}
                          className="rounded-xl border border-slate-200 object-cover w-full h-28"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const filename = fileFromUrl(u);
                              await deleteAuctionImage(auctionId, filename);
                              setA((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      imageUrls: prev.imageUrls.filter(
                                        (x) => fileFromUrl(x) !== filename
                                      ),
                                    }
                                  : prev
                              );
                            } catch (e: unknown) {
                              const err = e as {
                                response?: {
                                  status?: number;
                                  data?: { message?: string; error?: string };
                                };
                                message?: string;
                              };
                              const status = err.response?.status;
                              const serverMsg =
                                err.response?.data?.message || err.response?.data?.error;
                              const msg = `[DELETE image] status=${status ?? "?"} ${
                                serverMsg ?? err.message ?? "Something went wrong. Please try again."
                              }`;
                              console.error(msg, err.response || err);
                              alert(msg);
                            }
                          }}
                          className="hidden group-hover:block absolute top-1 right-1 rounded-lg px-2 py-1 text-xs bg-red-600 text-white/90 hover:bg-red-500"
                          title="Delete image"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </fieldset>

            <div className="flex items-center justify-end gap-2 mt-2">
              <button type="button" className="btn btn-ghost" onClick={() => onClose()}>
                Cancel
              </button>
              <button type="submit" disabled={saving || hasLocErrors} className="btn btn-primary" >
                Save
              </button>
            </div>

            {a.numberOfBids > 0 && (
              <div className="text-sm text-slate-600">
                * Bids already exist ({a.numberOfBids}). The backend will reject changes that violate the rule.
              </div>
            )}
          </form>
        )}
      </div>

      {/* overlay: bright gradient like login (semi-transparent) */}
<style>{`
  /* ===== Overlay (behind modal) — same mood as login ===== */
.edit-overlay-login{
  background:
    radial-gradient(1600px 1100px at 8% -10%, rgba(230,233,255,0.75) 0%, rgba(230,233,255,0) 68%),
    radial-gradient(1800px 1200px at 110% -8%, rgba(224,242,254,0.75) 0%, rgba(224,242,254,0) 70%),
    rgba(15,23,42,0.18);
  backdrop-filter: blur(3px) saturate(112%);
}

/* ===== PANEL (the modal card) — Opaque, pastel gradient like login ===== */
.edit-panel-solid{
  /* soft lilac -> soft blue -> very light mint */
  background:
    radial-gradient(1200px 900px at 12% -8%, #ede9fe 0%, rgba(237,233,254,0) 62%),
    radial-gradient(1400px 1000px at 110% -6%, #dbeafe 0%, rgba(219,234,254,0) 66%),
    linear-gradient(180deg, #eef2ff 0%, #eaf4ff 44%, #f2fbf7 100%);
  border: 1px solid rgba(15,23,42,0.08);
  border-radius: 24px;
  backdrop-filter: none;              /* not glass */
  box-shadow: 0 16px 56px rgba(2,6,23,0.14);
}

/* ===== Optional visuals to match the look ===== */
fieldset{
  background: rgba(255,255,255,0.55);
  border: 1px solid rgba(15,23,42,0.08);
  border-radius: 14px;
}
input, textarea{
  background: #ffffff;
  border: 1px solid #e5e7eb;
}
input:focus, textarea:focus{
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37,99,235,.18);
  outline: none;
}

/* ===== Helper styles you already had (kept) ===== */
.edit-shell{
  --page:
    radial-gradient(2000px 1200px at 8% -12%, #e6e9ff 0%, transparent 68%),
    radial-gradient(2200px 1400px at 110% -8%, #e0f2fe 0%, transparent 70%),
    #eef2f7;

  --card:#ffffff;
  --text:#0f172a;
  --muted:#64748b;

  --blue:#2563eb;
  --violet:#7c3aed;
  --green:#22c55e;
  --danger:#ef4444;

  --ring: 0 10px 25px rgba(37,99,235,.25);

  display:grid; place-items:center;
  background: var(--page);
  padding:24px;
}
.edit-shell::before{
  content:""; position:fixed; inset:-25% -10%; z-index:0; pointer-events:none;
  background:
    radial-gradient(1200px 900px at 12% 12%, rgba(124,58,237,.10), transparent 62%),
    radial-gradient(1600px 1100px at 88% 10%, rgba(37,99,235,.12), transparent 64%),
    radial-gradient(1400px 1000px at 50% 100%, rgba(34,197,94,.10), transparent 66%);
  filter: blur(30px);
}

.edit-panel{
  width: min(1000px, 96vw);
  max-height: 90vh;
  overflow: auto;
  background: var(--card);
  border-radius: 24px;
  box-shadow: 0 16px 56px rgba(2,6,23,.14);
  position:relative; z-index:1;
  padding: 20px 20px 16px;
}
.edit-panel::before{
  content:""; position:absolute; inset:-46% -32% -36% -32%;
  background:
    radial-gradient(64% 58% at 18% 32%, rgba(37,99,235,.24), transparent 70%),
    radial-gradient(60% 52% at 78% 24%, rgba(124,58,237,.22), transparent 72%),
    radial-gradient(78% 66% at 50% 86%, rgba(34,197,94,.18), transparent 76%);
  filter: blur(36px);
  pointer-events:none; z-index:0;
}

.panel-head{
  display:flex; align-items:center; justify-content:space-between;
  padding: 6px 6px 10px;
}
.panel-head h3{
  margin:0; font-size:20px; font-weight:800; color: var(--text);
}
.close{
  border:none; background:transparent; font-size:18px; line-height:1;
  padding:6px 8px; border-radius:10px; cursor:pointer; color:#475569;
}
.close:hover{ background:#eef2f7 }

.skeleton{ height:160px; border-radius:16px; background:#f1f5f9; animation:pulse 1.2s infinite ease-in-out }
@keyframes pulse{ 0%{opacity:.8} 50%{opacity:.5} 100%{opacity:.8} }

.alert.error{ background:#fee2e2; border:1px solid #fecaca; color:#991b1b;
  padding:10px 12px; border-radius:12px; }

.form-grid{ display:grid; gap: 14px; position:relative; z-index:1 }

.grid2{ display:grid; grid-template-columns: 1fr 1fr; gap:12px }
.grid3{ display:grid; grid-template-columns: 1fr 1fr 1fr; gap:12px }
.grid4{ display:grid; grid-template-columns: repeat(4, 1fr); gap:12px }
@media (max-width: 920px){
  .grid4{ grid-template-columns: 1fr 1fr; }
}
@media (max-width: 640px){
  .grid2, .grid3{ grid-template-columns: 1fr; }
  .grid4{ grid-template-columns: 1fr; }
}

.field span{ display:block; font-weight:600; font-size:13px; color:#6b7280; margin:0 0 6px }
.input{
  width:100%; padding:12px 12px; border-radius:12px;
  border:1px solid #e5e7eb; background:#f9fafb; color:var(--text);
  outline:none; transition: box-shadow .2s, border-color .2s, background .2s;
}
.input:focus{ border-color: var(--blue); background:#fff; box-shadow: var(--ring) }
.textarea{ min-height: 92px; resize: vertical }

.fs{
  border:1px solid #e5e7eb; border-radius:14px; padding:12px;
  background:#fff;
}
.fs legend{ padding:0 6px; font-size:13px; color:#6b7280 }
.mb8{ margin-bottom:8px }
.hint-err{ color:#b91c1c; font-size:12px; margin-top:6px }

.geo-hint{ font-size:12px; color:#64748b; margin-top:6px }

.muted{ color:#64748b; font-size:14px }
.mt8{ margin-top:8px }

.imgs{ display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; margin-top:6px }
.imgbox{ position:relative }
.img{
  border-radius:12px; border:1px solid #e5e7eb; object-fit:cover; width:100%; height:112px;
}
.delbtn{
  position:absolute; top:6px; right:6px; border:none; border-radius:8px;
  padding:4px 6px; font-size:12px; background:#ef4444; color:#fff; cursor:pointer;
  display:none;
}
.imgbox:hover .delbtn{ display:block }

.actions{ display:flex; justify-content:flex-end; gap:10px; margin-top:6px }
.btn{
  height:40px; padding:0 14px; border-radius:12px; font-weight:700; cursor:pointer;
  transition: transform .05s ease, filter .2s ease, opacity .2s;
}
.btn.ghost{
  background:#fff; color:#0f172a; border:1px solid #e5e7eb;
}
.btn.ghost:hover{ background:#f8fafc }
.btn.primary{
  background: #2563eb; color:#fff; border:none; box-shadow:0 14px 30px rgba(37,99,235,.40);
}
.btn.primary:hover{ filter: brightness(1.05) }
.btn.primary:disabled{ opacity:.6; box-shadow:none; cursor:not-allowed }

.note{ color:#64748b; font-size:13px }
.wfull{ width:100% }

/* --- UNIFIED BUTTONS IN EDIT PANEL --- */
.edit-panel-solid .btn{
  appearance:none;
  cursor:pointer;
  height:40px;
  padding:0 16px;
  border-radius:12px;
  font-weight:700;
  font-size:14px;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  transition:background .15s ease, filter .15s ease, box-shadow .15s ease, transform .05s ease, opacity .15s ease;
  user-select:none;
}

/* Ghost / Secondary (Cancel) */
.edit-panel-solid .btn-ghost{
  background:#ffffff;
  color:#0f172a;
  border:1px solid #e5e7eb;
  box-shadow:0 8px 16px rgba(2,6,23,.06);
}
.edit-panel-solid .btn-ghost:hover{ background:#f8fafc; }
.edit-panel-solid .btn-ghost:active{ transform:translateY(.5px); }

/* Primary (Save) */
.edit-panel-solid .btn-primary{
  background:#2563eb;
  color:#ffffff;
  border:1px solid #1e40af;
  box-shadow:0 14px 30px rgba(37,99,235,.35);
}
.edit-panel-solid .btn-primary:hover{ filter:brightness(1.05); }
.edit-panel-solid .btn-primary:disabled{
  opacity:.6; cursor:not-allowed; box-shadow:none;
}

/* Close (top-right) – dark pill for contrast with pastel panel */
.edit-panel-solid .btn-close{
  background:#0f172a;
  color:#ffffff;
  border:1px solid rgba(255,255,255,.14);
  box-shadow:0 10px 24px rgba(2,6,23,.25);
  height:36px;                       /* slightly shorter than main buttons */
  padding:0 12px;
  border-radius:10px;
}
.edit-panel-solid .btn-close:hover{ background:#111827; }
.edit-panel-solid .btn-close:active{ transform:translateY(.5px); }
.edit-panel-solid .btn-close:focus{
  outline:none; box-shadow:0 0 0 3px rgba(37,99,235,.35);
}


`}</style>

    </div>
  );
}
