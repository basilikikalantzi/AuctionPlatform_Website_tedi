import { useEffect, useState} from "react";
import type { AuctionSummary } from "@/api/auctions";
import { listActive, listUpcoming, searchAuctions, listWon } from "@/api/auctions";
import { listCategories } from "@/api/categories";
import { toMessage } from "@/api/errorMap";
import { Link } from "react-router-dom";
import { listMyRecommendations } from "@/api/recommendations";
import Pagination from "@/pages/Pagination";

type PageResp = { content: AuctionSummary[]; totalPages: number };
type Tab = "active" | "upcoming" | "won";

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const lower = (v?: string | null) => (typeof v === "string" ? v.toLowerCase() : "");

// ---------------- Helpers ----------------
function startsInText(startIso: string) {
  const ms = new Date(startIso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "Started";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `in ${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `in ${hrs}h`;
  const days = Math.round(hrs / 24);
  return `in ${days}d`;
}

// Normalized Top type for categories
type NormTop = { key: string; label: string; count?: number };
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}
function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
function asNumber(v: unknown): number | undefined {
  return typeof v === "number" && !Number.isNaN(v) ? v : undefined;
}
function normalizeTops(raw: unknown): NormTop[] {
  const arr: unknown[] = Array.isArray(raw) ? raw : [];
  const out: NormTop[] = [];

  arr.forEach((item, i) => {
    if (typeof item === "string") {
      const s = item.trim();
      if (s) out.push({ key: s, label: s });
      return;
    }
    if (isRecord(item)) {
      const key = asString(item.key) || asString(item.name) || asString(item.label) || `k${i}`;
      const label =
        asString(item.label) || asString(item.name) || asString(item.key) || `Category ${i + 1}`;
      const count = asNumber(item.count) ?? asNumber(item.total);
      if (label.trim()) out.push({ key, label, count });
    }
  });



  const seen = new Set<string>();
  return out.filter((t) => {
    const k = lower(t.label);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Curated top-level categories with aliases for mapping
type TopCfg = { key: string; label: string; aliases: string[] };
const TOPS_CONFIG: TopCfg[] = [
  { key: "electronics", label: "Electronics", aliases: ["Electronics", "Consumer Electronics", "Home Audio & Video", "Car Audio & Electronics", "Cell Phones & Accessories", "Computers"] },
  { key: "fashion", label: "Fashion", aliases: ["Clothing & Accessories", "Clothing", "Fashion"] },
  { key: "home", label: "Home & Garden", aliases: ["Home & Garden", "Housewares & Kitchenware", "Home Décor", "Furniture"] },
  { key: "motors", label: "Motors", aliases: ["Motors", "Automobilia", "Cars", "Motorcycle"] },
  { key: "collectibles", label: "Collectibles", aliases: ["Collectibles", "Memorabilia", "Stamps", "Coins"] },
  { key: "sports", label: "Sports & Leisure", aliases: ["Sports & Leisure", "Sports", "Golf-Other", "Tennis"] },
  { key: "beauty", label: "Health & Beauty", aliases: ["Health & Beauty", "Body Care", "Fragrances: Women", "Hair Care"] },
  { key: "toys", label: "Toys & Hobbies", aliases: ["Toys & Hobbies", "Toys", "Diecast, Toy Vehicles", "Model"] },
  { key: "books", label: "Books & Media", aliases: ["Books", "Books, Manuscripts", "CDs, Records, & Tapes", "DVD"] },
  { key: "art", label: "Art", aliases: ["Art", "Antiques & Art", "Paintings"] },
  { key: "jewelry", label: "Jewellery & Watches", aliases: ["Jewelry", "Jewellery & watches", "Watches"] },
  { key: "industrial", label: "Business & Industrial", aliases: ["Business, Office & Industrial", "Industrial"] },
];
type MappedTop = TopCfg & { mappedLabel?: string; count?: number };

// --------------- Filters ---------------
type Filters = {
  minPrice?: number;
  maxPrice?: number;
  city?: string;
  country?: string;
  buyNowOnly?: boolean; // client-side
};

// current user (from localStorage)
type CurrentUser = { id: number; username: string; role?: string } | null;
function getCurrentUser(): CurrentUser {
  try {
    const raw =
      sessionStorage.getItem("auth.user") ??
      localStorage.getItem("auth.user") ??
      localStorage.getItem("user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function Browse() {
  const [tab, setTab] = useState<Tab>("active");

  // paging
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(12);

  // search + category
  const [query, setQuery] = useState("");
  const [selectedCat, setSelectedCat] = useState<string>("");

  // curated tops
  const [tops, setTops] = useState<MappedTop[]>([]);
  const [activeTopKey, setActiveTopKey] = useState<string>("");

  // results
  const [data, setData] = useState<PageResp | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // filters
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<Filters>({});

  // ---------------- RECOMMENDATIONS state ----------------
  const [recs, setRecs] = useState<AuctionSummary[] | null>(null);
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsErr, setRecsErr] = useState<string | null>(null);

  const hasFilters =
    query.trim() !== "" ||
    selectedCat.trim() !== "" ||
    !!filters.minPrice ||
    !!filters.maxPrice ||
    !!(filters.city && filters.city.trim()) ||
    !!(filters.country && filters.country.trim()) ||
    !!filters.buyNowOnly;

  // user/role (in state for proper reactivity & eslint-clean)
  const [user, setUser] = useState<CurrentUser>(getCurrentUser());
  const canSeeWon = !!user && (user.role === "bidder" || user.role === "admin");

  // Changes to auth in other tabs or after redirects
  useEffect(() => {
    const update = () => setUser(getCurrentUser());
    function onStorage(e: StorageEvent) {
      if (e.key === "auth.user" || e.key === "user") update();
    }
    function onVis() {
      if (document.visibilityState === "visible") update();
    }
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Load categories & mapping
  useEffect(() => {
    (async () => {
      try {
        const raw = await listCategories();
        const normalized = normalizeTops(raw as unknown);
        const labelsByLower = new Map<string, NormTop>();
        normalized.forEach((t) => labelsByLower.set(lower(t.label), t));

        const mapped: MappedTop[] = [];
        for (const cfg of TOPS_CONFIG) {
          let found: NormTop | undefined;
          for (const alias of cfg.aliases) {
            const hit = labelsByLower.get(lower(alias));
            if (hit) { found = hit; break; }
          }
          mapped.push(found ? { ...cfg, mappedLabel: found.label, count: found.count } : { ...cfg });
        }
        setTops(mapped);
      } catch {
        setTops(TOPS_CONFIG);
      }
    })();
  }, []);

  // when changing curated top
  useEffect(() => {
    if (!activeTopKey) return;
    const top = tops.find((t) => t.key === activeTopKey);
    if (top) {
      setSelectedCat(top.mappedLabel ?? top.label);
      setPage(0);
    }
  }, [activeTopKey, tops]);

  // client-side filters (BuyNow only)
  function applyClientFilters(list: AuctionSummary[]): AuctionSummary[] {
    if (!filters.buyNowOnly) return list;
    return list.filter((a) => a.buyPrice != null);
  }

  // Load list
  async function load() {
    setLoading(true);
    setErr(null);
    try {
      let d: PageResp;

      if (tab === "won") {
        d = await listWon(page, size);
      } else if (hasFilters) {
        d = await searchAuctions({
          status: tab,
          q: query || undefined,
          category: selectedCat || undefined,
          minPrice: filters.minPrice || undefined,
          maxPrice: filters.maxPrice || undefined,
          city: filters.city?.trim() || undefined,
          country: filters.country?.trim() || undefined,
          buyNowOnly: filters.buyNowOnly || undefined,
          page,
          size,
        });
      } else {
        d = tab === "active" ? await listActive(page, size) : await listUpcoming(page, size);
      }

      const filtered = tab === "won" ? d.content : applyClientFilters(d.content);
      setData({ ...d, content: filtered });

      if (d.totalPages > 0 && page > d.totalPages - 1) setPage(d.totalPages - 1);
    } catch (e: unknown) {
      setErr(toMessage(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    tab,
    page,
    size,
    query,
    selectedCat,
    filters.minPrice,
    filters.maxPrice,
    filters.city,
    filters.country,
    filters.buyNowOnly,
  ]);

  useEffect(() => {
    setPage(0);
  }, [tab, query, selectedCat]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    load();
  }

  function clearFilters() {
    setFilters({});
  }

  // helper: pick N random items from an array (without modifying original)
  function pickRandom<T>(arr: T[], n: number): T[] {
    if (!arr || arr.length === 0) return [];
    const copy = arr.slice();
    // Fisher–Yates partial shuffle
    const need = Math.min(n, copy.length);
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(Math.random() * (copy.length - i));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, need);
  }

  // ---------------- Fetch RECOMMENDATIONS ----------------
  useEffect(() => {
      if (!user || tab === "won") {
        setRecs(null);
        setRecsErr(null);
        setRecsLoading(false);
        return;
      }

      let cancelled = false;
      (async () => {
        try {
          setRecsLoading(true);
          setRecsErr(null);

          // Request personalized recommendations from the backend
          const arr = await listMyRecommendations(8);

          if (cancelled) return;

          //If the backend returns nothing (cold-start: no signals, no policy, etc.),
          // do a client-side fallback: fetch active auctions and pick random ones.
          if (!arr || arr.length === 0) {
            // Fetch the first page of active auctions with a "good" size so we have enough material for random selection
            const fallbackPageSize = 40;
            try {
              const d = await listActive(0, fallbackPageSize);
              const random8 = pickRandom(d.content ?? [], 8);
              setRecs(random8);
            } catch (e) {
              // If even this fails, keep empty and show an error message
              setRecs([]);
              setRecsErr(toMessage(e));
            }
          } else {
            setRecs(arr);
          }
        } catch (e: unknown) {
          if (!cancelled) {
            // If the recommendations endpoint fails (e.g. 401/500),
            // also do a fallback here so the UI is not left empty.
            try {
              const d = await listActive(0, 40);
              const random8 = pickRandom(d.content ?? [], 8);
              setRecs(random8);
            } catch {
              setRecsErr(toMessage(e));
              setRecs([]);
            }
          }
        } finally {
          if (!cancelled) setRecsLoading(false);
        }
      })();

      return () => { cancelled = true; };
    }, [user, tab]);

  const emptyMessage =
    tab === "active"
      ? "No active auctions found."
      : tab === "upcoming"
      ? "No upcoming auctions found."
      : "No won auctions found.";

  return (
    <div className="browse-shell">
      {/* page glow overlay */}
      <div className="browse-overlay" aria-hidden />

      {/* VasEL logo top-left */}
      <header className="vasel-topbar">
        <Link to="/" className="vasel-brand" aria-label="VasEL Home">
          <span className="dot" />
          <span className="name">VasEL</span>
        </Link>
      </header>


      <header className="browse-header">
        <div className="browse-header__inner">
          <h2 className="browse-title">Browse Auctions</h2>
          <p className="browse-sub">Search, filter, and find what interests you.</p>
        </div>
      </header>

      <main className="browse-main">
       {/* SEARCH (no outer frame, just the input pill) */}
        <section className="cardless">
          <form onSubmit={onSubmit} className="search search--inline">
            <span className="search__icon" aria-hidden>🔎</span>

            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className="input input--solo"
              aria-label="Search"
              disabled={tab === "won"}
            />

            <button type="submit" className="btn" disabled={tab === "won"}>Search</button>
            <button
              type="button"
              onClick={() => setShowFilters((s) => !s)}
              className="btn ghost"
              aria-expanded={showFilters}
              aria-controls="filters-panel"
              title="More filters"
              disabled={tab === "won"}
            >
              Filters
            </button>
          </form>
        </section>


        {/* TOP CATEGORIES CHIPS */}
        {tops.length > 0 && tab !== "won" && (
          <section className="chips">
            <button
              onClick={() => { setActiveTopKey(""); setSelectedCat(""); }}
              className={`chip ${!activeTopKey && !selectedCat ? "chip--active" : ""}`}
            >
              All
            </button>
            {tops.map((t) => {
              const active =
                activeTopKey === t.key ||
                (selectedCat && lower(selectedCat) === lower(t.mappedLabel ?? t.label));
              return (
                <button
                  key={t.key}
                  onClick={() => setActiveTopKey(t.key)}
                  title={t.count != null ? `${t.label} (${t.count})` : t.label}
                  className={`chip ${active ? "chip--active" : ""}`}
                >
                  {t.label}
                </button>
              );
            })}
          </section>
        )}

        {/* FILTERS */}
        {showFilters && tab !== "won" && (
          <section id="filters-panel" className="card">
            <div className="grid">
              <div className="field">
                <label>Min price (€)</label>
                <input
                  type="number"
                  className="input"
                  value={filters.minPrice ?? ""}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, minPrice: e.target.value ? Number(e.target.value) : undefined }))
                  }
                  min={0}
                />
              </div>
              <div className="field">
                <label>Max price (€)</label>
                <input
                  type="number"
                  className="input"
                  value={filters.maxPrice ?? ""}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, maxPrice: e.target.value ? Number(e.target.value) : undefined }))
                  }
                  min={0}
                />
              </div>

              <div className="field">
                <label>City</label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. Athens"
                  value={filters.city ?? ""}
                  onChange={(e) => setFilters((f) => ({ ...f, city: e.target.value || undefined }))}
                  autoComplete="address-level2"
                />
              </div>
              <div className="field">
                <label>Country</label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. Greece"
                  value={filters.country ?? ""}
                  onChange={(e) => setFilters((f) => ({ ...f, country: e.target.value || undefined }))}
                  autoComplete="country"
                  list="country-list"
                />
                <datalist id="country-list">
                  <option>Greece</option>
                  <option>Germany</option>
                  <option>United States</option>
                  <option>United Kingdom</option>
                  <option>Italy</option>
                  <option>France</option>
                </datalist>
              </div>

              <div className="field full row">
                <label className="inline">
                  <input
                    type="checkbox"
                    checked={!!filters.buyNowOnly}
                    onChange={(e) => setFilters((f) => ({ ...f, buyNowOnly: e.target.checked || undefined }))}
                  />{" "}
                  Buy Now only
                </label>

                <div className="spacer" />
                <button type="button" className="btn ghost" onClick={clearFilters}>Clear</button>
                <button type="button" className="btn" onClick={() => { setPage(0); load(); }}>Apply</button>
              </div>
            </div>
          </section>
        )}

        {/* Tabs (between chips and results, above bids) */}
        <div className="tabs">
          <div className="tabs__wrap">
            <button
              className={`tab ${tab === "active" ? "is-active" : ""}`}
              onClick={() => setTab("active")}
              aria-pressed={tab === "active"}
            >
              Active
            </button>
            <button
              className={`tab ${tab === "upcoming" ? "is-active" : ""}`}
              onClick={() => setTab("upcoming")}
              aria-pressed={tab === "upcoming"}
            >
              Upcoming
            </button>
            {canSeeWon && (
              <button
                className={`tab ${tab === "won" ? "is-active" : ""}`}
                onClick={() => setTab("won")}
                aria-pressed={tab === "won"}
                title="Auctions you won"
              >
                Won
              </button>
            )}
          </div>
        </div>

        {/* PAGE SIZE */}
        <section className="row row--pagesize cardless">
          <div className="row__left muted">Per page</div>
          <div>
            <select
              className="select"
              value={size}
              onChange={(e) => {
                setSize(Number(e.target.value));
                setPage(0);
              }}
            >
              <option value={6}>6</option>
              <option value={12}>12</option>
              <option value={24}>24</option>
            </select>
          </div>
        </section>

        {/* Errors */}
        {err && (
          <div role="alert" className="alert error">
            {err}
          </div>
        )}

        {/* RESULTS */}
        <section className="cards">
          {loading ? (
            <div className="grid-cards">
              {Array.from({ length: Math.min(size, 6) }).map((_, i) => (
                <div key={i} className="card card--sk" />
              ))}
            </div>
          ) : !data ? null : data.content.length === 0 ? (
            <div className="card empty">
              <div className="empty__title">{emptyMessage}</div>
              <div className="muted">Try a different keyword or category.</div>
            </div>
          ) : (
            <div className="grid-cards">
              {data.content.map((a) => (
                <article key={a.id} className="card item">
                  <div className="item__cat">
                    {a.categories.length ? a.categories.join(" • ") : "—"}
                  </div>
                  <h3 className="item__title">{a.title}</h3>

                  <dl className="item__meta">
                    <dt>Start</dt>
                    <dd title={new Date(a.started).toLocaleString()}>
                      {new Date(a.started).toLocaleString()}
                      {tab === "upcoming" && <span className="muted"> ({startsInText(a.started)})</span>}
                    </dd>

                    <dt>End</dt>
                    <dd title={new Date(a.ends).toLocaleString()}>
                      {new Date(a.ends).toLocaleString()}
                    </dd>

                    <dt>Current</dt>
                    <dd><b>{nf.format(a.currentPrice)}</b></dd>

                    <dt># Bids</dt>
                    <dd>{a.numberOfBids}</dd>
                  </dl>

                  {a.buyPrice != null && (
                    <div className="item__buy">
                      Buy Now: <b>{nf.format(a.buyPrice)}</b>
                    </div>
                  )}

                  <div className="item__actions">
                    <Link to={`/auctions/${a.id}`} className="btn">View</Link>
                    {canSeeWon ? null : null /* removed "See details" button */}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <section className="cardless">
            <Pagination
              page={page}
              totalPages={data.totalPages}
              onPageChange={(p) => setPage(p)}
            />
          </section>
        )}

        {/* RECOMMENDATIONS */}
        {!!user && tab !== "won" && (
          <section className="card" style={{ marginTop: 8 }}>
            <div className="card__head">
              <h3>Recommended for you</h3>
              {recsLoading && <span className="muted">Loading…</span>}
            </div>

            {recsErr && (
              <div role="status" className="alert error">
                Could not load recommendations: {recsErr}
              </div>
            )}

            {!recsLoading && (!recs || recs.length === 0) ? (
              <div className="hint">No recommendations yet. Browse or place some bids.</div>
            ) : (
              <div className="recs recs--strip" role="list">
                {(recs ?? Array.from({ length: 4 })).map((a, i) =>
                  a ? (
                    <Link key={a.id} to={`/auctions/${a.id}`} className="rec rec--card" role="listitem">
                      <div className="rec__cat">
                        {a.categories?.length ? a.categories.join(" • ") : "—"}
                      </div>
                      <div className="rec__title">{a.title}</div>
                      <div className="rec__price">
                        Current: {nf.format(a.currentPrice)} €
                        {a.buyPrice ? <> • Buy Now: {nf.format(a.buyPrice)} €</> : null}
                      </div>
                    </Link>
                  ) : (
                    <div key={`sk-${i}`} className="rec rec--card rec--sk" role="listitem" />
                  )
                )}
              </div>
            )}
          </section>
        )}

      </main>

      {/* Styles */}
      <style>{`
        html, body, #root { min-height: 100%; background: var(--page) !important; }
        .app, .layout, .page { background: transparent !important; }
        :root{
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

          --ring: 0 10px 25px rgba(37,99,235,.22);
          --shadow: 0 16px 48px rgba(2,6,23,.12);
          --br: 20px;
        }

        .browse-shell{ min-height:100svh; padding:24px 18px 36px; position:relative; }
        .browse-overlay{
          content:""; position:fixed; inset:-20% -10% -20% -10%; z-index:0; pointer-events:none;
          background:
            radial-gradient(1200px 900px at 12% 12%, rgba(124,58,237,.10), transparent 62%),
            radial-gradient(1600px 1100px at 88% 10%, rgba(37,99,235,.12), transparent 64%),
            radial-gradient(1400px 1000px at 50% 100%, rgba(34,197,94,.10), transparent 66%);
          filter: blur(28px);
        }

        .browse-header{ position:relative; z-index:1; display:none; place-items:center; margin-bottom:14px; }
        .browse-header__inner{
          background: var(--card); border-radius: 28px; padding: 22px 22px; width: min(1160px, 96vw);
          box-shadow: var(--shadow); position:relative;
        }
        .browse-header__inner::before{
          content:""; position:absolute; inset:-40% -25% -30% -25%; z-index:-1; pointer-events:none;
          background:
            radial-gradient(46% 54% at 18% 32%, rgba(37,99,235,.24), transparent 70%),
            radial-gradient(42% 52% at 78% 24%, rgba(124,58,237,.20), transparent 72%),
            radial-gradient(60% 60% at 50% 92%, rgba(34,197,94,.16), transparent 76%);
          filter: blur(34px);
        }
        .browse-title{ margin:0; font-size:28px; font-weight:800; color:var(--text) }
        .browse-sub{ margin:4px 0 0; color:var(--muted) }

        .tabs{ display:grid; place-items:center; margin:6px 0 10px!important; position:relative; z-index:1; }
        .tabs__wrap{
          display:inline-flex; gap:6px; background:#eef2ff; padding:6px; border-radius:999px; border:1px solid #e5e7eb;
        }
        .tab{
          padding:10px 16px; border-radius:999px; background:transparent; border:none; cursor:pointer;
          color:#334155; font-weight:600; transition: background .2s;
        }
        .tab:hover{ background:#e5e7eb }
        .tab.is-active{ background:#ffffff; color:#0b1220; box-shadow: var(--ring) }

        .browse-main{
          position:relative; z-index:1; margin:0 auto; width:min(1160px, 96vw);
          display:grid; gap:14px;
        }

        .card{ background:var(--card); border-radius:28px; box-shadow: var(--shadow);
          padding:16px 16px 14px; border:1px solid #eef2f7; }
        .card--sk{ height:140px; background:linear-gradient(90deg,#f3f4f6, #e5e7eb, #f3f4f6);
          background-size:200% 100%; animation: pulse 1.2s infinite linear; }
        @keyframes pulse{ 0%{background-position:200% 0} 100%{background-position:-200% 0} }

        .cardless{ background:transparent; border:none; box-shadow:none; padding:0; }

        .card__head{ display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; }
        .card__head h3{ margin:0; font-weight:800; color:#0b1220; }

        .muted{ color: var(--muted); }
        .small{ font-size:13px; }
        .mt8{ margin-top:8px; }

        .alert{
          border-radius:12px; padding:10px 12px; font-size:14px; margin:6px 0 2px;
          border:1px solid #fecaca; background:#fee2e2; color:#991b1b;
        }

        .hint{
          border-radius:14px; padding:12px; background:#eef4ff; border:1px solid #c7d2fe; color:#1e3a8a;
        }

        .recs{ display:grid; grid-template-columns: repeat(2, 1fr); gap:10px; }
        @media (min-width: 760px){ .recs{ grid-template-columns: repeat(4, 1fr); } }
        .rec{
          display:block; border:1px solid #e5e7eb; border-radius:16px; padding:12px;
          background:#f8fafc; transition: transform .08s, background .2s;
        }
        .rec:hover{ background:#ffffff; transform: translateY(-1px); box-shadow: var(--ring) }
        .rec__cat{ font-size:12px; color:#64748b; margin-bottom:4px }
        .rec__title{ font-weight:600; line-height:1.25; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden }
        .rec__price{ font-size:12px; color:#334155; margin-top:6px }
        .rec--sk{ height:96px; background:linear-gradient(90deg,#f3f4f6, #e5e7eb, #f3f4f6); background-size:200% 100%; animation:pulse 1.2s infinite linear }

        /* search top: bare */
        .search__bar{ display:flex; gap:8px; align-items:stretch; background:#f8fafc; border:1px solid #e5e7eb;
          border-radius:999px; padding:6px; overflow:hidden; }
        .search__bar--bare{ background:transparent!important; border:none!important; padding:0!important; overflow:visible!important; }
        .search__icon{ display:grid; place-items:center; padding:0 10px; color:#94a3b8 }
        .input{ flex:1; min-width:0; border:1px solid #e5e7eb; border-radius:12px; padding:12px 12px; background:#fff; outline:none; transition:border-color .2s, box-shadow .2s; }
        .input{ flex:1; min-width:0; border:1px solid #e5e7eb; border-radius:12px; padding:12px 12px; background:#fff; outline:none; transition:border-color .2s, box-shadow .2s; color:#0f172a !important; }
        .input--pill{ border-radius:999px; }
        .input:focus{ border-color: var(--blue); box-shadow: var(--ring) }
        .select{ border:1px solid #e5e7eb; border-radius:12px; padding:0 12px; min-height:44px; background:#fff; }
        .hide-sm{ display:none; }
        @media (min-width: 640px){ .hide-sm{ display:block; } }

        /* Γραμμή αναζήτησης χωρίς “περίβλημα” */
        .search--inline{
          display:flex;
          align-items:center;
          gap:8px;
          padding:0;           /* no outer padding */
          background:transparent;
          border:none;         /* no outer border */
        }

        /* Εικονίδιο */
        .search__icon{
          display:grid; place-items:center;
          padding:0 6px;
          color:#94a3b8;
        }

        /* Input as pill */
        .input--solo{
          flex:1;
          min-height:44px;
          border-radius:999px;
          border:1px solid #e5e7eb;
          background:#fff !important;           /* only the white field, not the container*/
          color:#0f172a !important;
          padding:0 14px;
          outline:none;
          transition:border-color .2s, box-shadow .2s;
        }
        .input--solo:focus{
          border-color: var(--blue);
          box-shadow: var(--ring);
        }

        /* Letters in placeholder */
        .input--solo::placeholder{
          color:#94a3b8;
          opacity:1;  /* for Firefox */
        }
        .btn{
          display:inline-flex; align-items:center; justify-content:center; height:44px; padding:0 16px;
          border-radius:12px; background: var(--blue); color:#fff; font-weight:700; letter-spacing:.2px;
          border:none; cursor:pointer; box-shadow:0 14px 30px rgba(37,99,235,.36);
          transition: transform .05s ease, filter .2s ease, opacity .2s;
        }
        .btn:hover{ filter: brightness(1.05) }
        .btn:hover{ filter: brightness(1.05); color: #fff !important; }
        .btn:active{ transform: translateY(1px) }
        .btn:disabled{ opacity:.75; cursor:not-allowed; box-shadow:none }
        .btn.ghost{
          background:#f8fafc; color:#0b1220; border:1px solid #e5e7eb; box-shadow:none;
        }
        .btn.ghost:hover{ background:#ffffff }
        .btn.ghost:hover{ background:#ffffff; color: #0b1220 !important; }

        .chips{ display:flex; flex-wrap:wrap; gap:8px; padding:6px 2px; }
        .chip{ padding:8px 12px; border-radius:999px; border:1px solid rgba(124,58,237,.35);
          background:rgba(124,58,237,.08); color:#3b0764; font-weight:600; font-size:13px; }
        .chip:hover{ background:rgba(124,58,237,.14) }
        .chip--active{ background:#7c3aed; color:#fff; border-color:#7c3aed; box-shadow: var(--ring); }

        .grid{ display:grid; gap:12px; grid-template-columns: 1fr; }
        @media (min-width: 720px){ .grid{ grid-template-columns: repeat(2, 1fr); } }
        @media (min-width: 960px){ .grid{ grid-template-columns: repeat(3, 1fr); } }
        .field label{ display:block; font-weight:600; font-size:13px; color:#6b7280; margin: 0 0 6px }
        .field.full{ grid-column: 1 / -1; }
        .field.row{ display:flex; align-items:center; gap:10px; }
        .inline{ font-size:14px; color:#334155 }
        .spacer{ flex:1 }

        .row{ display:flex; align-items:center; justify-content:space-between; }
        .row__left{ font-weight:600; }

        /* Only for the page-size select */
        .row--pagesize .select{
          background: #ffffff;
          border: 1px solid #cbd5e1;
          box-shadow: 0 8px 24px rgba(2,6,23,.10);
          color: #0b1220;
        }
        .row--pagesize .select:hover{ box-shadow: 0 10px 28px rgba(2,6,23,.12); }
        .row--pagesize .select:focus{ border-color: var(--blue); box-shadow: var(--ring); }

        .cards{ }
        .grid-cards{ display:grid; gap:12px; grid-template-columns: repeat(1, minmax(0, 1fr)); }
        @media (min-width: 680px){ .grid-cards{ grid-template-columns: repeat(2, 1fr); } }
        @media (min-width: 1020px){ .grid-cards{ grid-template-columns: repeat(3, 1fr); } }

        .item{ padding:16px; }
        .item__cat{ font-size:12px; color:#64748b; margin-bottom:6px }
        .item__title{ font-size:18px; font-weight:800; color:#0b1220; line-height:1.2; margin:0 }
        .item__meta{ margin-top:10px; display:grid; grid-template-columns: auto 1fr; gap:6px 12px; font-size:14px; color:#0f172a; }
        .item__meta dt{ color:#64748b }
        .item__buy{ margin-top:8px; font-size:14px; color:#0f172a }
        .item__actions{ margin-top:12px; display:flex; gap:8px; flex-wrap:wrap }
        .empty{ text-align:center; padding:24px }
        .empty__title{ font-size:18px; font-weight:700; margin-bottom:6px }

        /* --- Filters panel specific overrides --- */
        #filters-panel .input,
        #filters-panel input,
        #filters-panel select,
        #filters-panel textarea {
          color: #0b1220;          /* dark text */
          caret-color: #0b1220;    /* dark cursot */
          background: #ffffff;     /* clean white field */
          border-color: #cbd5e1;   /* darker corder colour for contrast */
        }

        #filters-panel .input::placeholder,
        #filters-panel input::placeholder,
        #filters-panel textarea::placeholder {
          color: #94a3b8;          /*gray placeholder */
          opacity: 1;              /*Firefox */
        }

        /* Visible when in focus */
        #filters-panel .input:focus,
        #filters-panel input:focus,
        #filters-panel select:focus,
        #filters-panel textarea:focus {
          border-color: var(--blue);
          box-shadow: var(--ring);
          outline: none;
        }

        /* Arrows of number inputs visible*/
        #filters-panel input[type="number"] {
          color-scheme: light;     /* Chrome/Edge/Safari: darker native arrows */
        }

        #filters-panel input[type="number"]::-webkit-outer-spin-button,
        #filters-panel input[type="number"]::-webkit-inner-spin-button {
          opacity: 1;
          filter: contrast(1.2);
        }

        /* ====== VasEL top-left brand for Browse ====== */
      .vasel-topbar{
        position: fixed;                             /* Always fixed */
        top: max(12px, env(safe-area-inset-top));    /* Safe for notch/iOS */
        left: max(12px, env(safe-area-inset-left));
        z-index: 9999;                               /* overlay, cards, tabs etc. */
        padding: 0;
        margin: 0;
        pointer-events: auto;
      }

      .vasel-brand{
        display: inline-flex;
        align-items: center;
        gap: 10px;
        text-decoration: none;
        font-weight: 800;
        letter-spacing: .2px;
        padding: 8px 10px;
        border-radius: 999px;
        background: rgba(255,255,255,.86);
        border: 1px solid #e5e7eb;
        box-shadow: 0 6px 18px rgba(2,6,23,.10);
        color: #111827;
      }

      .vasel-brand .dot{
        width: 12px; height: 12px; border-radius: 999px;
        background: linear-gradient(135deg, #2563eb, #7c3aed 60%, #22c55e);
        box-shadow: 0 2px 8px rgba(37,99,235,.35);
      }

      .vasel-brand .name{
        font-size: 16px;
        line-height: 1;
      }

      .vasel-brand:hover{
        filter: brightness(1.03);
      }

      @media (max-width: 480px){
        .browse-shell{ padding-top: 18px; }  /* λίγο extra headroom σε μικρές οθόνες */
        .vasel-brand{ padding: 7px 9px; gap: 8px }
      }


      `}</style>
    </div>
  );
}
