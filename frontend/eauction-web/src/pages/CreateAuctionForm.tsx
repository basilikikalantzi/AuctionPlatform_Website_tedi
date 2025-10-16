import { useEffect, useMemo, useRef, useState } from "react";
import type { CreateAuctionReq, AuctionDetail } from "@/api/auctions";
import { createAuction, uploadAuctionImages } from "@/api/auctions";
import { toMessage, getFieldErrors } from "@/api/errorMap";
import { listCategories } from "@/api/categories";
import ImageUploader from "@/pages/ImageUploader";
import LocationPicker from "@/pages/LocationPicker";

/* ======================= helpers =======================
   Convert a local datetime string from the <input type="datetime-local">
   into an ISO string (UTC) for the server. Adds :00 seconds if missing. */
function toServerInstantUtc(v?: string): string | undefined {
  if (!v) return undefined;
  const s = v.length === 16 ? `${v}:00` : v;
  return new Date(s).toISOString();
}
/* Simple type-safe number extractor from a generic object. */
function getNum(o: unknown, key: string): number | undefined {
  if (!o || typeof o !== "object") return undefined;
  const v = (o as Record<string, unknown>)[key];
  return typeof v === "number" ? v : undefined;
}

type FieldErrs = Partial<
  Record<
    | "title"
    | "description"
    | "firstBid"
    | "buyPrice"
    | "started"
    | "ends"
    | "categories"
    | "location.country"
    | "location.city"
    | "location.address",
    string
  >
>;

/* ---- MapTiler types (for geocoding response) ---- */
type GeocodeFeature = GeoJSON.Feature & {
  center?: [number, number];
  place_name?: string;
  context?: unknown;
};
type GeocodeResponse = { features?: GeocodeFeature[] };

/* ---------- geocoding ----------
   Forward geocode from free-text fields using MapTiler.
   NOTE: We keep the 'language=el' query param as-is to avoid changing behavior. */
async function geocodeFromFields(country: string, city: string, address: string) {
  const key = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
  if (!key) return null;
  const q = [address, city, country].filter(Boolean).join(", ");
  const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?limit=1&key=${key}&language=el`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data: GeocodeResponse = await res.json();
  const f = data.features?.[0];
  const center = Array.isArray(f?.center) ? (f!.center as [number, number]) : null;
  return center ? { longitude: center[0], latitude: center[1] } : null;
}

/* ---------- categories ---------- */
const lower = (v?: string | null) => (typeof v === "string" ? v.toLowerCase() : "");
const asString = (v: unknown, fb = ""): string => (typeof v === "string" ? v : fb);
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}
type NormTop = { key: string; label: string; count?: number };
type TopCfg = { key: string; label: string; aliases: string[] };
type MappedTop = TopCfg & { mappedLabel?: string; count?: number };

const TOPS_CONFIG: TopCfg[] = [
  { key: "electronics", label: "Electronics", aliases: ["Electronics","Consumer Electronics","Home Audio & Video","Car Audio & Electronics","Cell Phones & Accessories","Computers"] },
  { key: "fashion", label: "Fashion", aliases: ["Clothing & Accessories","Clothing","Fashion"] },
  { key: "home", label: "Home & Garden", aliases: ["Home & Garden","Housewares & Kitchenware","Home Décor","Furniture"] },
  { key: "motors", label: "Motors", aliases: ["Motors","Automobilia","Cars","Motorcycle"] },
  { key: "collectibles", label: "Collectibles", aliases: ["Collectibles","Memorabilia","Stamps","Coins"] },
  { key: "sports", label: "Sports & Leisure", aliases: ["Sports & Leisure","Sports","Golf-Other","Tennis"] },
  { key: "beauty", label: "Health & Beauty", aliases: ["Health & Beauty","Body Care","Fragrances: Women","Hair Care"] },
  { key: "toys", label: "Toys & Hobbies", aliases: ["Toys & Hobbies","Toys","Diecast, Toy Vehicles","Model"] },
  { key: "books", label: "Books & Media", aliases: ["Books","Books, Manuscripts","CDs, Records, & Tapes","DVD"] },
  { key: "art", label: "Art", aliases: ["Art","Antiques & Art","Paintings"] },
  { key: "jewelry", label: "Jewellery & Watches", aliases: ["Jewelry","Jewellery & watches","Watches"] },
  { key: "industrial", label: "Business & Industrial", aliases: ["Business, Office & Industrial","Industrial"] },
];

/* Normalize categories coming back from API (strings or objects) and dedupe. */
function normalizeTopsFromApi(raw: unknown): NormTop[] {
  const arr: unknown[] = Array.isArray(raw) ? raw : [];
  const out: NormTop[] = [];
  const seen = new Set<string>();
  arr.forEach((item, i) => {
    if (typeof item === "string") {
      const s = item.trim();
      if (s && !seen.has(lower(s))) {
        seen.add(lower(s));
        out.push({ key: `k${i}`, label: s });
      }
      return;
    }
    if (isRecord(item)) {
      const key = asString(item.key) || asString(item.name) || asString(item.label) || `k${i}`;
      const label = asString(item.label) || asString(item.name) || asString(item.key) || `Category ${i + 1}`;
      const count = getNum(item, "count") ?? getNum(item, "total");
      const l = label.trim();
      if (l && !seen.has(lower(l))) {
        seen.add(lower(l));
        out.push({ key, label: l, count });
      }
    }
  });
  return out;
}
/* Map curated top categories to labels that exist in the DB/API (using aliases). */
function mapCuratedTopsToDb(allLabels: NormTop[], cfg: TopCfg[]): MappedTop[] {
  const byLower = new Map<string, NormTop>();
  allLabels.forEach((t) => byLower.set(lower(t.label), t));
  return cfg.map((c) => {
    const hit = c.aliases.map((a) => byLower.get(lower(a))).find(Boolean);
    return hit ? { ...c, mappedLabel: hit.label, count: hit.count } : { ...c };
  });
}

/* ---------- UI: Primary category select ---------- */
function TopCategorySelect({
  value,
  onChange,
  errorText,
}: {
  value: string;
  onChange: (val: string) => void;
  errorText?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tops, setTops] = useState<MappedTop[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const raw = await listCategories();
        const normalized = normalizeTopsFromApi(raw as unknown);
        const mapped = mapCuratedTopsToDb(normalized, TOPS_CONFIG);
        setTops(mapped);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return tops;
    const q = lower(search);
    return tops.filter((t) => lower(t.label).includes(q));
  }, [tops, search]);

  // const selectedLabel = value || "Choose a primary category…";
  // Show the curated label when value equals a mapped (DB) label
    const selectedLabel = useMemo(() => {
    if (!value) return "Choose a primary category…";
    const hit = tops.find(t => (t.mappedLabel ?? t.label) === value);
    return hit ? hit.label : value; // fall back to raw value
  }, [tops, value]);

  return (
    <div className="field cat-field">
      <label className="lbl">Primary category*</label>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="select-btn"
        aria-expanded={open}
      >
        <span className={`truncate ${value ? "" : "muted"}`}>{selectedLabel}</span>
        <span aria-hidden>▾</span>
      </button>
      {errorText && <small className="error-text">{errorText}</small>}

      {open && (
        <div className="dropdown">
          <input
            className="search"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="list">
            {loading ? (
              <div className="empty">Loading…</div>
            ) : filtered.length === 0 ? (
              <div className="empty">No categories found.</div>
            ) : (
              <ul>
                {filtered.map((t) => (
                  <li key={t.key}>
                    <button
                      type="button"
                      className="row"
                      title={t.count != null ? `${t.label} (${t.count})` : t.label}
                      onClick={() => {
                        onChange(t.mappedLabel ?? t.label);
                        setOpen(false);
                      }}
                    >
                      <span className="row-text">{t.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="foot">
            <button type="button" className="ghost" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- UI: Extra tags ---------- */
function ExtraCategoryTags({
  values,
  onChange,
}: {
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const [buf, setBuf] = useState("");

  /* Add a tag from the input buffer, avoiding duplicates (case-insensitive). */
  function addTag() {
    const t = buf.trim();
    if (!t) return;
    const exists = values.some((v) => lower(v) === lower(t));
    if (exists) { setBuf(""); return; }
    onChange([...values, t]);
    setBuf("");
  }
  /* Remove a tag by its exact label. */
  function removeTag(label: string) {
    onChange(values.filter((v) => v !== label));
  }

  return (
    <div className="field">
      <label className="lbl">Extra categories (optional)</label>
      <div className="row-flex">
        <input
          className="txt"
          placeholder="e.g. Gaming, Vintage"
          value={buf}
          onChange={(e) => setBuf(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addTag();
            }
          }}
        />
        <button type="button" className="ghost" onClick={addTag}>
          Add
        </button>
      </div>

      {values.length > 0 && (
        <div className="chips">
          {values.map((c) => (
            <span key={c} className="chip">
              {c}
              <button type="button" className="x" onClick={() => removeTag(c)} title="remove">×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ======================= MAIN =======================
   Create Auction form: manages local form state, validates location,
   creates the auction, then uploads images if any. */
export default function CreateAuctionForm({ onCreated }: { onCreated?: () => void }) {

  const [form, setForm] = useState<CreateAuctionReq>({
    title: "",
    description: "",
    firstBid: 1,
    buyPrice: undefined,
    started: "",
    ends: "",
    categories: [],
    location: { country: "", city: "", address: "" },
  });

  const [mainCat, setMainCat] = useState<string>("");
  const [extraCats, setExtraCats] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErrs, setFieldErrs] = useState<FieldErrs>({});
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [geoBusy, setGeoBusy] = useState(false);
  const geocodeLockRef = useRef(false);

  const [locValidating, setLocValidating] = useState(false);
  const hasLocErrors =
    Boolean(fieldErrs["location.country"] || fieldErrs["location.city"] || fieldErrs["location.address"]);
  function clearLocErrors() {
    setFieldErrs((prev) => {
      const next = { ...prev };
      delete next["location.country"];
      delete next["location.city"];
      delete next["location.address"];
      return next;
    });
  }

  // Keep the categories in the payload synced with main + extra selections.
  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      categories: mainCat ? [mainCat, ...extraCats] : [...extraCats],
    }));
  }, [mainCat, extraCats]);

  /* ---- helper: programmatically click the Manage tab via DOM text.
     IMPORTANT: This relies on button text. We translated the labels to English,
     so make sure your tabs use the same English text in the UI. */
  function clickManageTab(label: "create" | "mine") {
    const targetText = label === "mine" ? "My Auctions" : "New Auction";
    const btns = Array.from(document.querySelectorAll("button"));
    const btn = btns.find(b => b.textContent?.trim() === targetText) as HTMLButtonElement | undefined;
    btn?.click();
  }

  /* Try to forward-geocode from the three address fields when all are present. */
  const triggerGeocodeFromInputs = async () => {
    const country: string = (form.location?.country ?? "").trim();
    const city:    string = (form.location?.city ?? "").trim();
    const address: string = (form.location?.address ?? "").trim();

    if (!country || !city || !address) {
      setForm((prev) => ({
        ...prev,
        location: { ...prev.location, latitude: undefined, longitude: undefined },
      }));
      return;
    }
    if (geocodeLockRef.current) return;
    geocodeLockRef.current = true;
    setGeoBusy(true);
    try {
      const coords = await geocodeFromFields(country, city, address);
      setForm((prev) => ({
        ...prev,
        location: {
          ...prev.location,
          ...(coords
            ? { latitude: coords.latitude, longitude: coords.longitude }
            : { latitude: undefined, longitude: undefined }),
        },
      }));
    } finally {
      geocodeLockRef.current = false;
      setGeoBusy(false);
    }
  };

  /* ---- validate location ----
     Ensures all three address fields are provided and geocodable. */
  async function validateLocation(): Promise<boolean> {
    const country: string = (form.location?.country ?? "").trim();
    const city:    string = (form.location?.city ?? "").trim();
    const address: string = (form.location?.address ?? "").trim();

    if (!country || !city || !address) {
      const errs: FieldErrs = {};
      if (!country) errs["location.country"] = "Required.";
      if (!city)    errs["location.city"]    = "Required.";
      if (!address) errs["location.address"] = "Required.";
      setFieldErrs((prev) => ({ ...prev, ...errs }));
      return false;
    }

    setLocValidating(true);
    try {
      const forward = await geocodeFromFields(country, city, address);
      if (!forward) {
        setFieldErrs((prev) => ({
          ...prev,
          "location.address": "Address not found. Fix or choose on map.",
        }));
        return false;
      }
      return true;
    } finally {
      setLocValidating(false);
    }
  }

  /* ---- submit ----
     Builds the payload, performs basic validation, creates the auction,
     then uploads images if present. Finally resets the form. */
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setFieldErrs({});
    setLoading(true);

    if (!form.title || !form.description || !form.started || !form.ends || !form.firstBid) {
      setErr("Please fill all required fields.");
      setLoading(false);
      return;
    }
    if (!mainCat) {
      setFieldErrs((f) => ({ ...f, categories: "Pick a primary category." }));
      setLoading(false);
      return;
    }
    if (form.buyPrice != null && form.buyPrice < form.firstBid) {
      setErr("Buy Price must be ≥ First Bid.");
      setLoading(false);
      return;
    }

    if (hasLocErrors) { setLoading(false); return; }
    const ok = await validateLocation();
    if (!ok) { setLoading(false); return; }

    const country: string = (form.location?.country ?? "").trim();
    const city:    string = (form.location?.city ?? "").trim();
    const address: string = (form.location?.address ?? "").trim();

    const lat = form.location?.latitude;
    const lon = form.location?.longitude;
    const startedStr = toServerInstantUtc(form.started) ?? new Date().toISOString();
    const endsStr = toServerInstantUtc(form.ends)!;

    const payload: CreateAuctionReq = {
      title: form.title,
      description: form.description,
      firstBid: form.firstBid,
      buyPrice: form.buyPrice ?? undefined,
      categories: [mainCat, ...extraCats],
      started: startedStr,
      ends: endsStr,
      location: {
        country, city, address,
        ...(lat !== undefined && lat !== null ? { latitude: Number(lat) } : {}),
        ...(lon !== undefined && lon !== null ? { longitude: Number(lon) } : {}),
      },
    };


    try {
      const created: AuctionDetail = await createAuction(payload);
      if (newFiles.length > 0) {
        try { await uploadAuctionImages(created.id, newFiles); }
        catch (imgErr) { console.warn("Image upload failed:", imgErr); }
      }
      // reset form state
      setForm({
        title: "", description: "", firstBid: 1, buyPrice: undefined,
        started: "", ends: "", categories: [],
        location: { country: "", city: "", address: "" },
      });
      setNewFiles([]); setMainCat(""); setExtraCats([]);
      onCreated?.();
      // After creation, switch to the "My Auctions" tab (relies on button text).
      clickManageTab("mine");
    } catch (error: unknown) {
      setErr(toMessage(error));
      const fe = getFieldErrors(error);
      if (fe) setFieldErrs(fe as FieldErrs);
    } finally {
      setLoading(false);
    }
  }

  const hint = (k: keyof FieldErrs) =>
    fieldErrs[k] && <small className="error-text">{fieldErrs[k]}</small>;

  return (
    <div className="page-wrap">
      {/* fixed decorative background, similar to Login */}
      <div className="bg-layer" aria-hidden />

      {/* Panel */}
      <div className="panel">
        {/* Left: tips */}
        <section className="left-hero">
          <h2>Create your <span>Auction</span></h2>
          <p className="lead">List items with confidence — reach the right buyers fast.</p>

          <div className="tips">
            <article className="tip">
              <svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM8 5v14M16 5v14" /></svg>
              <div>
                <h3>Photos</h3>
                <p>Upload multiple images that show details & condition.</p>
              </div>
            </article>

            <article className="tip">
              <svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/></svg>
              <div>
                <h3>Location</h3>
                <p>Pick the exact spot on the map for better discovery.</p>
              </div>
            </article>

            <article className="tip">
              <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h9"/></svg>
              <div>
                <h3>Categories</h3>
                <p>Choose a primary category and add extra tags.</p>
              </div>
            </article>
          </div>
        </section>

        {/* Right: form */}
        <main className="form-card" role="main">
          <h3 className="form-title">Create Auction</h3>

          {err && <div role="alert" className="alert error">{err}</div>}

          <form onSubmit={handleSubmit} className="form" noValidate>
            <div className="field">
              <label className="lbl">Title*</label>
              <input
                className="txt"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
              {hint("title")}
            </div>

            <div className="field">
              <label className="lbl">Description*</label>
              <textarea
                className="txt"
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
              {hint("description")}
            </div>

            <div className="grid-2">
              <div className="field">
                <label className="lbl">First Bid*</label>
                <input
                  type="number"
                  min={0.01}
                  step={0.01}
                  className="txt"
                  value={Number.isFinite(form.firstBid) ? form.firstBid : ""}  
                  onChange={(e) => {
                    const v = e.target.value;
                    setForm({ ...form, firstBid: v === "" ? NaN : Number(v) });
                  }}
                  onBlur={() => {
                    if (!Number.isFinite(form.firstBid) || (form.firstBid as number) < 0.01) {
                      setForm({ ...form, firstBid: 0.01 });
                    } else {
                      setForm({ ...form, firstBid: Number(form.firstBid) });
                    }
                  }}
                />
                {hint("firstBid")}
                
              </div>
              <div className="field">
                <label className="lbl">Buy Price (optional)</label>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className="txt"
                  value={form.buyPrice ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    setForm({ ...form, buyPrice: v === "" ? undefined : Number(v) });
                  }}
                />
                {hint("buyPrice")}
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label className="lbl">Starts*</label>
                <input
                  type="datetime-local"
                  className="txt dt"
                  value={form.started}
                  onChange={(e) => setForm({ ...form, started: e.target.value })}
                />
                {hint("started")}
              </div>
              <div className="field">
                <label className="lbl">Ends*</label>
                <input
                  type="datetime-local"
                  className="txt dt"
                  value={form.ends}
                  onChange={(e) => setForm({ ...form, ends: e.target.value })}
                />
                {hint("ends")}
              </div>
            </div>

            <TopCategorySelect
              value={mainCat}
              onChange={(val) => setMainCat(val)}
              errorText={fieldErrs["categories"]}
            />
            <ExtraCategoryTags values={extraCats} onChange={(next) => setExtraCats(next)} />

            <div className="grid-3">
              <div className="field">
                <label className="lbl">Country</label>
                <input
                  className="txt"
                  value={form.location?.country ?? ""}
                  onChange={(e) => {
                    clearLocErrors();
                    setForm((prev) => ({
                      ...prev,
                      location: { ...prev.location, country: e.target.value, latitude: undefined, longitude: undefined },
                    }));
                  }}
                  onBlur={async () => { await triggerGeocodeFromInputs(); await validateLocation(); }}
                />
                {hint("location.country")}
              </div>
              <div className="field">
                <label className="lbl">City</label>
                <input
                  className="txt"
                  value={form.location?.city ?? ""}
                  onChange={(e) => {
                    clearLocErrors();
                    setForm((prev) => ({
                      ...prev,
                      location: { ...prev.location, city: e.target.value, latitude: undefined, longitude: undefined },
                    }));
                  }}
                  onBlur={async () => { await triggerGeocodeFromInputs(); await validateLocation(); }}
                />
                {hint("location.city")}
              </div>
              <div className="field">
                <label className="lbl">Address</label>
                <input
                  className="txt"
                  value={form.location?.address ?? ""}
                  onChange={(e) => {
                    clearLocErrors();
                    setForm((prev) => ({
                      ...prev,
                      location: { ...prev.location, address: e.target.value, latitude: undefined, longitude: undefined },
                    }));
                  }}
                  onBlur={async () => { await triggerGeocodeFromInputs(); await validateLocation(); }}
                />
                {hint("location.address")}
              </div>
            </div>

            <div className="field">
              <label className="lbl">Map</label>
              <div className="mapwrap">
                <LocationPicker
                  value={form.location}
                  onChange={(loc) =>
                    setForm((prev) => {
                      const curr = prev.location ?? { country: "", city: "", address: "" };
                      const nextLocation: NonNullable<CreateAuctionReq["location"]> = {
                        country: loc.country ?? curr.country ?? "",
                        city:    loc.city    ?? curr.city    ?? "",
                        address: loc.address ?? curr.address ?? "",
                        ...(loc.latitude !== undefined
                          ? (loc.latitude === null ? {} : { latitude: loc.latitude })
                          : (curr.latitude !== undefined ? { latitude: curr.latitude } : {})),
                        ...(loc.longitude !== undefined
                          ? (loc.longitude === null ? {} : { longitude: loc.longitude })
                          : (curr.longitude !== undefined ? { longitude: curr.longitude } : {})),
                      };
                      return { ...prev, location: nextLocation };
                    })
                  }
                />
              </div>
              <div className="muted small mt6">
                {geoBusy
                  ? "Finding coordinates…"
                  : form.location?.latitude != null && form.location?.longitude != null
                  ? `Coords: ${form.location.latitude}, ${form.location.longitude}`
                  : "No coordinates"}
              </div>
            </div>

            <fieldset className="box">
              <legend>Images (optional)</legend>
              <ImageUploader onFilesSelected={setNewFiles} />
              {newFiles.length > 0 && (
                <div className="muted small mt6">
                  {newFiles.length} image(s) will upload after creation.
                </div>
              )}
            </fieldset>

            <div className="actions">
              <button
                disabled={loading || locValidating || hasLocErrors}
                className="btn"
              >
                {loading ? "Creating…" : "Create Auction"}
              </button>
            </div>
          </form>
        </main>
      </div>

      {/* styles */}
      <style>{`
        :root{
          --blue:#2563eb; --violet:#7c3aed; --green:#22c55e;
          --text:#0f172a; --muted:#6b7280; --card:#ffffff;
        }

        /* ====== HEADER FLUSH TO TOP ====== */
        .page-wrap{ padding-top:0 !important; }
        .center-head{
          position:relative; z-index:1; text-align:center;
          padding:0 16px 6px !important;
          margin-top:-42px;
        }
        .head-actions{ display:flex; gap:10px; justify-content:center }
        .tab-btn{
          border:1px solid #dbeafe; background:#fff; color:#1e40af; padding:10px 16px;
          border-radius:999px; font-weight:700; text-decoration:none;
        }
        .tab-btn.active{ background:linear-gradient(180deg,#2b6bed,#1f54d8); color:#fff; border-color:transparent; box-shadow:0 8px 22px rgba(37,99,235,.35) }

        .bg-layer{
          position:fixed; inset:0; z-index:0;
          background:
            radial-gradient(2000px 1200px at 8% -12%, #e6e9ff 0%, transparent 68%),
            radial-gradient(2200px 1400px at 110% -8%, #e0f2fe 0%, transparent 70%),
            #eef2f7;
        }
        .bg-layer::after{
          content:""; position:absolute; inset:-20% -10%;
          background:
            radial-gradient(52% 60% at 32% 55%, rgba(37,99,235,.42), transparent 66%),
            radial-gradient(46% 54% at 67% 42%, rgba(124,58,237,.36), transparent 68%),
            radial-gradient(58% 68% at 50% 80%, rgba(34,197,94,.30), transparent 76%);
          filter: blur(26px);
        }

        /* ====== WIDER PANEL ====== */
        .panel{
          position:relative; z-index:1;
          margin:12px auto 40px;
          max-width:1280px;
          width:calc(100% - 32px);
          display:grid;
          grid-template-columns:minmax(0,1fr) minmax(460px,560px);
          gap:0;
          border-radius:28px; overflow:hidden; box-shadow:0 24px 60px rgba(2,6,23,.14);
          background: var(--card);
        }
        @media (max-width:980px){
          .panel{ grid-template-columns:1fr; max-width:920px; width:calc(100% - 24px); }
        }

        /* Left hero */
        .left-hero{
          min-width:0;
          background:
            radial-gradient(1200px 860px at -12% 8%, rgba(124,58,237,.12), transparent 62%),
            radial-gradient(1100px 760px at 118% 8%, rgba(34,197,94,.12), transparent 62%);
          padding:48px 44px 56px;
        }
        .left-hero h2{ margin:0 0 6px; font-size:clamp(26px,4.6vw,44px); font-weight:800; line-height:1.05; color:#0f172a }
        .left-hero h2 span{ color:var(--blue) }
        .lead{ color:#475569; margin:0 0 18px }
        .tips{ display:grid; gap:12px }
        .tip{ display:flex; gap:12px; padding:12px; border-radius:16px; background:#ffffffcc; border:1px solid #eef2ff; backdrop-filter: blur(3px); }
        .tip svg{ width:28px; height:28px; stroke:#1f40af; fill:none; stroke-width:2 }
        .tip h3{ margin:0 0 2px; font-size:16px }
        .tip p{ margin:0; color:#475569; font-size:14px }

        /* Right form card */
        .form-card{ min-width:0; padding:24px 22px 24px }
        .form-title{ text-align:center; margin:8px 0 16px; font-weight:800; color:var(--text) }
        .form{ display:grid; gap:14px }
        .field{ display:block }
        .lbl{ display:block; font-weight:600; font-size:13px; color: var(--muted); margin: 0 0 6px }
        .txt, .select-btn{
          width:100%; min-height:44px; padding:12px 14px; border-radius:12px;
          border:1px solid #e5e7eb; background:#f9fafb; color:var(--text);
          outline:none; transition: box-shadow .2s, border-color .2s, background .2s;
          min-width:0;
        }
        textarea.txt{ min-height:112px; resize:vertical }
        .txt:focus, .select-btn:focus{ border-color: var(--blue); background:#fff; box-shadow: 0 10px 25px rgba(37,99,235,.25) }
        .grid-2{ display:grid; grid-template-columns:1fr 1fr; gap:14px }
        .grid-3{ display:grid; grid-template-columns:1fr 1fr 1fr; gap:14px }
        @media (max-width:900px){ .grid-2, .grid-3{ grid-template-columns:1fr } }

        /* ====== Category dropdown polish ====== */
        .cat-field{ position:relative; }
        .dropdown{
          position:relative; z-index:20; margin-top:8px;
          border-radius:16px; border:1px solid #e5e7eb; background:#ffffff;
          box-shadow: 0 12px 30px rgba(2,6,23,.12);
          padding:10px;
        }
        .dropdown .search{
          width:100%; padding:10px 12px; border-radius:10px;
          border:1px solid #e2e8f0; background:#f8fafc; margin-bottom:8px;
          color: var(--text);
        }
        .dropdown .list{ max-height:280px; overflow:auto; background:#fff; border-radius:10px; }
        .dropdown ul{ list-style:none; padding:0; margin:0; }
        .dropdown li + li{ margin-top:8px; }
        .dropdown .row{
          width:100%; text-align:left; padding:12px 14px; border-radius:12px;
          border:1px solid #eef2ff; background:#fff; color:var(--text);
          cursor:pointer; display:flex; align-items:center; justify-content:space-between;
        }
        .dropdown .row:hover{ background:#f1f5f9; }
        .dropdown .row:focus{ outline:2px solid #bfdbfe; }
        .dropdown .row-text{ font-weight:600; }
        .dropdown .empty{ padding:12px 14px; color:#64748b; font-size:14px }
        .dropdown .foot{ text-align:right; margin-top:10px }
        .ghost{
          border:1px solid #dbeafe; background:#ffffff; color:#1e40af; padding:10px 14px; border-radius:12px; font-weight:600;
        }

        .row-flex{ display:flex; gap:8px; align-items:center }
        .chips{ margin-top:8px; display:flex; flex-wrap:wrap; gap:8px }
        .chip{
          display:inline-flex; align-items:center; gap:8px;
          padding:6px 10px; border-radius:999px; border:1px solid #e5e7eb;
          background:#fff;
          color:#0f172a; /* ← add this (dark text on white pill) */
        }
        .chip .x{ border:none; background:transparent; cursor:pointer; padding:2px 6px; color:#64748b }

        .mapwrap{ border:1px dashed #d1d5db; border-radius:12px; padding:8px; background:#fafafa; min-height:280px; min-width:0 }
        .box{ border:1px solid #e5e7eb; border-radius:12px; padding:12px }
        .box legend{ padding:0 6px; font-size:13px; color:#6b7280 }

        .muted{ color:#64748b } .small{ font-size:12px } .mt6{ margin-top:6px }

        .actions{ margin-top:6px; display:flex; justify-content:center }
        .btn{
          display:inline-flex; justify-content:center; align-items:center; height:44px; min-width:180px;
          border-radius:12px; background: linear-gradient(180deg,#2b6bed,#1f54d8); color:white; font-weight:700; letter-spacing:.2px;
          border:none; cursor:pointer; box-shadow:0 14px 30px rgba(37,99,235,.40);
        }
        .btn:disabled{ opacity:.75; cursor:not-allowed; box-shadow:none }

        .alert{ border-radius:12px; padding:10px 12px; font-size:14px; margin-bottom:8px }
        .alert.error{ background:#fee2e2; border:1px solid #fecaca; color:#991b1b }
        .error-text{ color:#ef4444; margin-top:6px; display:block }

        /* Make the native date/time picker icon clearly visible (gray tone) */
        input[type="date"]::-webkit-calendar-picker-indicator,
        input[type="datetime-local"]::-webkit-calendar-picker-indicator,
        input[type="time"]::-webkit-calendar-picker-indicator {
          opacity: 1;
          filter: grayscale(90%) brightness(40%) contrast(100%);
          cursor: pointer;
        }

        /* Slight right padding so the native icon isn't cramped */
        input[type="date"],
        input[type="datetime-local"],
        input[type="time"] {
          padding-right: 4px;
        }
      `}</style>
      
    </div>
  );
}
