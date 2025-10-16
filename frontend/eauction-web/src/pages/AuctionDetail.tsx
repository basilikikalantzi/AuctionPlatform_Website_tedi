import { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { getAuction, createBid, type AuctionDetail, buyNow } from "@/api/auctions";
import { toMessage } from "@/api/errorMap";
import ComposeModal from "@/pages/ComposeModal";

import Map, { Marker, NavigationControl } from "react-map-gl/maplibre";
import maplibregl, { type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const API_BASE = import.meta.env.VITE_API_URL ?? "https://localhost:8443";
const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY as string | undefined;

/** Build absolute image URL (handles already-absolute and server /uploads/ paths). */
const toImg = (u: string) =>
  u?.startsWith("http")
    ? u
    : `${API_BASE}${u?.startsWith("/uploads/") ? u : "/uploads/" + (u ?? "")}`;

/** Fallback raster style for MapLibre if no MapTiler key is present. */
const OSM_RASTER_STYLE: StyleSpecification = {
  version: 8,
  name: "osm-raster",
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [{ id: "osm-tiles", type: "raster", source: "osm", minzoom: 0, maxzoom: 19 }],
};

/** Choose MapTiler style when key exists, else use OSM raster. */
const MAP_STYLE: string | StyleSpecification = MAPTILER_KEY
  ? `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}`
  : OSM_RASTER_STYLE;

// ---- Auth (sessionStorage: auth.token / auth.user)
type CurrentUser = { id: number; username: string; role?: string; approved?: boolean } | null;
/** Read current auth snapshot from sessionStorage (safe parse). */
function getAuth() {
  try {
    const token = sessionStorage.getItem("auth.token") || "";
    const rawUser = sessionStorage.getItem("auth.user");
    const user: CurrentUser = rawUser ? JSON.parse(rawUser) : null;
    const role = user?.role?.toString?.().toLowerCase?.();
    const loggedIn = !!token && !!user;
    return { user, role, loggedIn };
  } catch {
    return { user: null as CurrentUser, role: undefined as string | undefined, loggedIn: false };
  }
}

// ---- Helpers
type CoordInput = number | string | null | undefined;
/** Parse latitude/longitude from number/string (accepts comma decimal). */
function parseCoord(v: CoordInput): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = v.toString().trim().replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export default function AuctionDetailPage() {
  // 1) TOP: get id from URL params
  const { id } = useParams<{ id: string }>();
  const auctionId = Number(id ?? NaN);

  // ---- From here and below: ALL hooks must be top-level and unconditional
  const [a, setA] = useState<AuctionDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [amount, setAmount] = useState<string>("");
  const [placing, setPlacing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [composeOpen, setComposeOpen] = useState(false);

  const { user: currentUser, role, loggedIn } = getAuth();

  /** Load auction detail for the current id. */
  const load = useCallback(async () => {
    if (!Number.isFinite(auctionId)) return;
    setLoading(true);
    setErr(null);
    try {
      const data = await getAuction(auctionId);
      setA(data);
    } catch (e: unknown) {
      setErr(toMessage(e));
    } finally {
      setLoading(false);
    }
  }, [auctionId]);

  useEffect(() => {
    load();
  }, [load]);

  const nowMs = Date.now();
  const active =
    a != null &&
    nowMs >= new Date(a?.started ?? 0).getTime() &&
    nowMs < new Date(a?.ends ?? 0).getTime();
  const isFinished = a ? nowMs >= new Date(a?.ends ?? 0).getTime() : false;

  const canBid = !!(
    loggedIn &&
    (role === "bidder" || role === "admin") &&
    (currentUser?.approved !== false)
  );
  const amSeller = !!(currentUser && a && currentUser.id === a.sellerId);
  const amWinner = !!(currentUser && a && a.winnerId != null && currentUser.id === a.winnerId);

  const receiverId = a ? (amSeller ? a.winnerId ?? null : amWinner ? a.sellerId : null) : null;

  // === Place Bid Handler ===
  const onPlaceBid = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!a || !Number.isFinite(auctionId)) return;

      const now = Date.now();
      if (now < new Date(a.started).getTime()) {
        setToast("The auction has not started yet.");
        return;
      }
      if (now >= new Date(a.ends).getTime()) {
        setToast("The auction has ended.");
        return;
      }

      const val = Number(amount);
      if (!Number.isFinite(val) || val <= 0) {
        setToast("Enter a valid amount.");
        return;
      }

      const floor = Number(a.currentPrice ?? a.firstBid ?? 0);
      if (val <= floor) {
        setToast("The bid must be higher than the current price.");
        return;
      }

      if (!window.confirm("Are you sure? Bids cannot be cancelled.")) return;

      setPlacing(true);
      setToast(null);
      try {
        await createBid(auctionId, val);
        setAmount("");
        await load();
        setToast("Your bid was placed!");
        document.getElementById("top")?.scrollIntoView({ behavior: "smooth" });
      } catch (e: unknown) {
        setToast(toMessage(e));
      } finally {
        setPlacing(false);
      }
    },
    [a, amount, auctionId, load]
  );

  // === Buy Now Handler ===
  const onBuyNow = useCallback(
    async () => {
      if (!a || !Number.isFinite(auctionId)) return;
      if (!window.confirm(`Buy Now for ${a.buyPrice}; the auction will close immediately.`)) return;

      try {
        setPlacing(true);
        await buyNow(a.id);
        setToast("Bought instantly with Buy Now!");
        await load();
        document.getElementById("top")?.scrollIntoView({ behavior: "smooth" });
      } catch (e: unknown) {
        setToast(toMessage(e));
      } finally {
        setPlacing(false);
      }
    },
    [a, load, auctionId]
  );

  const lat = parseCoord(a?.latitude);
  const lon = parseCoord(a?.longitude);

  const showBidForm = !!(a && active && loggedIn && canBid && !amSeller);
  const showLoginPrompt = !!(a && active && !loggedIn);
  const showCantBidMessage = !!(a && active && loggedIn && !canBid);

  // ---- Smart Gallery state (all hooks here must be unconditional)
  const imgs = (a?.imageUrls?.filter(Boolean) ?? []).map(toImg);
  const [imgIdx, setImgIdx] = useState(0);
  const hasImgs = imgs.length > 0;

  // Reset when auction changes
  useEffect(() => {
    setImgIdx(0);
  }, [a?.id]);

  // Stable handlers (deps & eslint)
  const prev = useCallback(() => {
    setImgIdx((i) => Math.max(0, i - 1));
  }, []);
  const next = useCallback(() => {
    setImgIdx((i) => Math.min(imgs.length - 1, i + 1));
  }, [imgs.length]);

  const canPrev = imgIdx > 0;
  const canNext = imgIdx < imgs.length - 1;

  // Prefetch next/prev images for smoother gallery navigation
  useEffect(() => {
    if (!hasImgs) return;
    const ids = [imgIdx - 1, imgIdx + 1];
    ids.forEach((i) => {
      if (i >= 0 && i < imgs.length) {
        const im = new Image();
        im.src = imgs[i]!;
      }
    });
  }, [imgIdx, imgs, hasImgs]);

  // Lightbox with keyboard support
  const [lbOpen, setLbOpen] = useState(false);
  useEffect(() => {
    if (!lbOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLbOpen(false);
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lbOpen, next, prev]);

  if (!Number.isFinite(auctionId)) {
    return (
      <div className="browse-shell">
        <div className="alert error">Invalid id.</div>
      </div>
    );
  }

  return (
    <div className="browse-shell">
      <div className="browse-overlay" aria-hidden />

      {/* VasEL brand */}
      <header className="vasel-topbar">
        <Link to="/" className="vasel-brand" aria-label="VasEL Home">
          <span className="dot" />
          <span className="name">VasEL</span>
        </Link>
      </header>

      {/* Header (no white card) */}
      <header className="browse-header" id="top">
        <div className="browse-header__inner">
          <h2 className="browse-title">{a ? a.title : "Auction"}</h2>
          <p className="browse-sub">{a?.categories?.length ? a.categories.join(" • ") : "—"}</p>
        </div>
      </header>

      {/* CONTENT */}
      <main className="browse-main" style={{ gap: 14 }}>
        {err && <div className="alert error">{err}</div>}
        {loading && <div className="card card--sk" />}

        {a && (
          <section className="layout">
            {/* ====== Smart Gallery ====== */}
            <section className="area area-gallery card card--flush">
              {hasImgs ? (
                <div className="gallery">
                  {/* Viewer */}
                  <div
                    className="viewer"
                    onClick={() => setLbOpen(true)}
                    role="button"
                    aria-label="Open image"
                  >
                    <img
                      key={imgs[imgIdx]}
                      src={imgs[imgIdx]}
                      alt={`image-${imgIdx + 1}`}
                      className="viewer__img"
                      loading="eager"
                      decoding="async"
                    />
                    {canPrev && (
                      <button
                        className="viewer__nav viewer__nav--left"
                        onClick={(e) => {
                          e.stopPropagation();
                          prev();
                        }}
                        aria-label="Previous image"
                      >
                        ‹
                      </button>
                    )}
                    {canNext && (
                      <button
                        className="viewer__nav viewer__nav--right"
                        onClick={(e) => {
                          e.stopPropagation();
                          next();
                        }}
                        aria-label="Next image"
                      >
                        ›
                      </button>
                    )}
                    <div className="viewer__badge">
                      {imgIdx + 1} / {imgs.length}
                    </div>
                  </div>

                  {/* Thumbs */}
                  {imgs.length > 1 && (
                    <div className="thumbs" role="listbox" aria-label="Thumbnails">
                      <div className="thumbs__rail">
                        {imgs.map((u, i) => (
                          <button
                            key={u + i}
                            className={`thumb ${i === imgIdx ? "is-active" : ""}`}
                            onClick={() => setImgIdx(i)}
                            aria-label={`Image ${i + 1}`}
                          >
                            <img src={u} alt={`thumb-${i + 1}`} loading="lazy" decoding="async" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="muted pad-12">No images.</div>
              )}

              {/* Lightbox */}
              {lbOpen && hasImgs && (
                <div className="lb" role="dialog" aria-modal="true" onClick={() => setLbOpen(false)}>
                  <button className="lb__close" onClick={() => setLbOpen(false)} aria-label="Close">
                    ✕
                  </button>
                  {canPrev && (
                    <button
                      className="lb__nav lb__nav--left"
                      onClick={(e) => {
                        e.stopPropagation();
                        prev();
                      }}
                      aria-label="Previous"
                    >
                      ‹
                    </button>
                  )}
                  {canNext && (
                    <button
                      className="lb__nav lb__nav--right"
                      onClick={(e) => {
                        e.stopPropagation();
                        next();
                      }}
                      aria-label="Next"
                    >
                      ›
                    </button>
                  )}
                  <img
                    src={imgs[imgIdx]}
                    alt={`image-${imgIdx + 1}`}
                    className="lb__img"
                    onClick={(e) => e.stopPropagation()}
                    loading="eager"
                    decoding="async"
                  />
                  <div className="lb__badge">
                    {imgIdx + 1} / {imgs.length}
                  </div>
                </div>
              )}
            </section>

            {/* ====== Bid ====== */}
            <aside className="area area-bid card" id="bid">
              <div className="card__head">
                <h3>Place a bid</h3>
              </div>

              {showBidForm && (
                <form onSubmit={onPlaceBid}>
                  <div className="field">
                    <label>Amount (€)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="input"
                      placeholder="e.g. 42.50"
                      required
                    />
                  </div>
                  <div className="row mt8">
                    <button className="btn" disabled={placing} type="submit">
                      Submit
                    </button>
                    {toast && <div className="small muted">{toast}</div>}
                  </div>
                </form>
              )}

              {showLoginPrompt && (
                <>
                  <p className="muted">
                    Sign in as <b>bidder</b> to place a bid.
                  </p>
                    <Link to="/login" className="btn mt8">Sign in / Register</Link>
                </>
              )}

              {showCantBidMessage && (
                <div className="hint">
                  You cannot bid with the current role, or you are the seller.
                </div>
              )}

              {a?.buyPrice != null && active && canBid && !amSeller && (
                <button onClick={onBuyNow} disabled={placing} className="btn mt8">
                  Buy Now {a.buyPrice}
                </button>
              )}
            </aside>

            {/* ====== Details ====== */}
            <article className="area area-details card">
              <div className="card__head">
                <h3>Details</h3>
              </div>
              <dl className="kv">
                <dt>Start</dt>
                <dd>{new Date(a.started).toLocaleString()}</dd>
                <dt>End</dt>
                <dd>{new Date(a.ends).toLocaleString()}</dd>
                <dt>Country</dt>
                <dd>{a.country ?? "—"}</dd>
                <dt>City</dt>
                <dd>{a.city ?? "—"}</dd>
                <dt>Address</dt>
                <dd className="break">{a.address ?? "—"}</dd>
                <dt>Current</dt>
                <dd>
                  <b>{a.currentPrice}</b>
                </dd>
                <dt>First bid</dt>
                <dd>{a.firstBid}</dd>
                <dt># Bids</dt>
                <dd>{a.numberOfBids}</dd>
                {a.buyPrice != null && (
                  <>
                    <dt>Buy Now</dt>
                    <dd>{a.buyPrice}</dd>
                  </>
                )}
              </dl>

              {a.description && <p className="muted mt8 whitespace-pre-wrap">{a.description}</p>}
            </article>

            {/* ====== Map (only when we have coords) ====== */}
            {lat !== null && lon !== null ? (
              <section className="area area-map card">
                <div className="card__head">
                  <h3>Location</h3>
                </div>
                <div className="map-wrap map-wrap--details">
                  <Map
                    mapLib={maplibregl}
                    initialViewState={{ longitude: lon, latitude: lat, zoom: 14 }}
                    mapStyle={MAP_STYLE}
                    style={{ width: "100%", height: "100%" }}
                    dragRotate={!!MAPTILER_KEY}
                    touchPitch={!!MAPTILER_KEY}
                    attributionControl={{ compact: true }}
                  >
                    <NavigationControl position="top-right" />
                    <Marker longitude={lon} latitude={lat} />
                  </Map>
                </div>
              </section>
            ) : (
              <p className="area area-map area-map--empty muted">No coordinates available.</p>
            )}

            {/* ====== Messaging ====== */}
            {isFinished && receiverId && (
              <section className="area area-full card">
                <div className="row">
                  <div>
                    <h3 className="m0">Messaging</h3>
                    <div className="small muted">
                      Contact {amSeller ? "the winner" : "the seller"} about this auction.
                    </div>
                  </div>
                  <button className="btn" onClick={() => setComposeOpen(true)}>
                    Compose
                  </button>
                </div>

                <ComposeModal
                  open={composeOpen}
                  onClose={() => setComposeOpen(false)}
                  auctionId={a.id}
                  receiverId={receiverId}
                />
              </section>
            )}
          </section>
        )}
      </main>

      {/* local styles */}
      <style>{`
  html, body, #root { min-height: 100%; background: var(--page) !important; }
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

  /* HEADER (no white card) */
  .browse-header{ position:relative; z-index:1; display:grid; place-items:center; margin-bottom:14px; }
  .browse-header__inner{
    background: transparent; box-shadow: none; padding: 8px 0 0; border-radius: 0;
    width: min(1160px, 96vw); text-align: left;
  }
  .browse-header__inner::before{
    content:""; position:absolute; inset:-10% -5% -20% -5%; z-index:-1; pointer-events:none;
    background:
      radial-gradient(46% 54% at 18% 32%, rgba(37,99,235,.20), transparent 70%),
      radial-gradient(42% 52% at 78% 24%, rgba(124,58,237,.16), transparent 72%),
      radial-gradient(60% 60% at 50% 92%, rgba(34,197,94,.12), transparent 76%);
    filter: blur(30px);
  }
  .browse-title{ margin:0; font-size:28px; font-weight:800; color:var(--text) }
  .browse-sub{ margin:4px 0 0; color:var(--muted) }

  .browse-main{
    position:relative; z-index:1; margin:0 auto; width:min(1160px, 96vw);
    display:grid; gap:14px;
  }

  .card{ background:var(--card); border-radius:28px; box-shadow: var(--shadow);
    padding:16px 16px 14px; border:1px solid #eef2f7; color: var(--text); }
  .card--sk{ height:140px; background:linear-gradient(90deg,#f3f4f6, #e5e7eb, #f3f4f6);
    background-size:200% 100%; animation: pulse 1.2s infinite linear; }
  @keyframes pulse{ 0%{background-position:200% 0} 100%{background-position:-200% 0} }

  .card__head{ display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; }
  .card__head h3{ margin:0; font-weight:800; color:#0b1220; }

  .kv{ display:grid; grid-template-columns: 160px 1fr; gap:8px 12px; font-size:14px; color:#0f172a; }
  .kv dt{ color: var(--muted); }
  .kv .break{ word-break: break-word; }

  .muted{ color: var(--muted); }
  .small{ font-size:13px; }
  .mt8{ margin-top:8px; }
  .m0{ margin:0; }

  .alert{
    border-radius:12px; padding:10px 12px; font-size:14px; margin:6px 0 2px;
    border:1px solid #fecaca; background:#fee2e2; color:#991b1b;
  }
  .hint{
    border-radius:14px; padding:12px; background:#eef4ff; border:1px solid #c7d2fe; color:#1e3a8a;
  }

  /* GRID */
  .layout{
    display:grid; gap:14px;
    grid-template-columns: 1fr;
    grid-template-areas:
      "gallery"
      "bid"
      "details"
      "map";
    align-items:start;
  }
  @media (min-width: 980px){
    .layout{
      grid-template-columns: 2fr 1fr;
      grid-template-areas:
        "gallery bid"
        "details map";
    }
  }
  .area{ min-width: 0; }
  .area-gallery{ grid-area: gallery; }
  .area-bid{ grid-area: bid; }
  .area-details{ grid-area: details; }
  .area-map{ grid-area: map; }
  .area-full{ grid-column: 1 / -1; }

  /* === Smart Gallery === */
  .gallery{ display:flex; flex-direction:column; gap:10px; }
  .viewer{ position:relative; aspect-ratio: 16 / 9; background:#f4f6fb; cursor: zoom-in; }
  @media (min-width: 980px){ .viewer{ aspect-ratio: 3 / 2; } }
  .viewer__img{ position:absolute; inset:0; width:100%; height:100%; object-fit:contain; background:#fff; }

  /* VIEWER ARROWS: black, no outline, centered alignment */
  .viewer__nav{
    position:absolute; top:50%; transform:translateY(-50%);
    width:42px; height:42px; border-radius:999px; border:none; cursor:pointer; z-index:5;
    background:#000; color:#fff; display:flex; align-items:center; justify-content:center;
    font-size:22px; line-height:1; box-shadow:0 10px 24px rgba(0,0,0,.35);
    opacity:.92; transition:transform .12s ease, opacity .12s ease;
  }
  .viewer__nav--left{ left:12px; }
  .viewer__nav--right{ right:12px; }
  .viewer__nav:hover{ transform:translateY(-50%) scale(1.05); opacity:1; }
  .viewer__nav:active{ transform:translateY(-50%) scale(.98); }

  .viewer__badge{
    position:absolute; right:12px; bottom:12px; z-index:5;
    background:rgba(0,0,0,.9); color:#fff; border-radius:999px;
    padding:4px 8px; font-weight:700; font-size:12px; box-shadow:0 6px 16px rgba(0,0,0,.3);
  }

  .thumbs{ display:flex; align-items:center; gap:8px; }
  .thumbs__rail{ flex:1; display:flex; gap:8px; overflow-x:auto; scrollbar-width: thin; padding-bottom:4px; }
  .thumbs__scroll{
    width:32px; height:32px; border-radius:999px; border:1px solid #e5e7eb; background:#fff; box-shadow: var(--shadow);
    display:grid; place-items:center; cursor:pointer; user-select:none; transition: transform .12s ease;
  }
  .thumbs__scroll:hover{ transform: scale(1.06); }
  .thumb{ flex:0 0 auto; width:84px; height:64px; border-radius:10px; overflow:hidden; border:2px solid transparent; padding:0; background:#fff; }
  .thumb img{ width:100%; height:100%; object-fit:cover; display:block; }
  .thumb.is-active{ border-color: var(--blue); box-shadow: 0 8px 20px rgba(37,99,235,.18); }

  .pad-12{ padding:12px; }

  /* ==== Lightbox: black buttons & even spacing ==== */
  .lb{ position:fixed; inset:0; background:rgba(10,15,25,.78); display:flex; align-items:center; justify-content:center; z-index:10000; cursor: zoom-out; }
  .lb__img{ max-width:min(92vw, 1400px); max-height:86vh; object-fit:contain; box-shadow:0 24px 80px rgba(0,0,0,.45); background:#fff; border-radius:14px; }

  .lb__close{
    position:fixed; top:24px; right:24px; width:44px; height:44px; border-radius:999px; border:none;
    cursor:pointer; z-index:10001;
    background:#000; color:#fff; box-shadow:0 14px 36px rgba(0,0,0,.45);
    font-size:18px; font-weight:800; display:flex; align-items:center; justify-content:center;
    opacity:.95; transition:transform .12s ease, opacity .12s ease;
  }
  .lb__close:hover{ transform:scale(1.05); opacity:1; }
  .lb__close:active{ transform:scale(.98); }

  .lb__nav{
    position:fixed; top:50%; transform:translateY(-50%); width:56px; height:56px; border-radius:999px; border:none;
    cursor:pointer; z-index:10001;
    background:#000; color:#fff; box-shadow:0 16px 40px rgba(0,0,0,.45); font-size:30px; display:flex; align-items:center; justify-content:center;
    opacity:.95; transition:transform .12s ease, opacity .12s ease;
  }
  .lb__nav--left{ left:24px; }
  .lb__nav--right{ right:24px; }
  .lb__nav:hover{ transform:translateY(-50%) scale(1.06); opacity:1; }
  .lb__nav:active{ transform:translateY(-50%) scale(.98); }

  .lb__badge{
    position:fixed; bottom:20px; right:24px; z-index:10001;
    background:rgba(0,0,0,.9); color:#fff; border-radius:999px; padding:6px 10px; font-weight:700; box-shadow:0 8px 24px rgba(0,0,0,.35);
  }

  /* Map card stretch */
  .area-map.card{ display:flex; flex-direction:column; align-self:stretch; min-height:320px; }
  .area-map.card .card__head{ margin-bottom:8px; }
  .map-wrap--details{ flex:1; height:auto; min-height:320px; border-radius:16px; overflow:hidden; }

  /* When there are no coords */
  .area-map--empty{ margin:0; padding:0; }

  /* Brand */
  .vasel-topbar{
    position: fixed; top: max(12px, env(safe-area-inset-top)); left: max(12px, env(safe-area-inset-left)); z-index: 9999;
  }
  .vasel-brand{
    display: inline-flex; align-items: center; gap: 10px; text-decoration: none; font-weight: 800;
    padding: 8px 10px; border-radius: 999px; background: rgba(255,255,255,.86);
    border: 1px solid #e5e7eb; box-shadow: 0 6px 18px rgba(2,6,23,.10); color: #111827;
  }
  .vasel-brand .dot{
    width: 12px; height: 12px; border-radius: 999px;
    background: linear-gradient(135deg, #2563eb, #7c3aed 60%, #22c55e);
    box-shadow: 0 2px 8px rgba(37,99,235,.35);
  }
  .vasel-brand .name{ font-size: 16px; line-height: 1; }
  .vasel-brand:hover{ filter: brightness(1.03); }

  /* Gallery card full-bleed */
  .card--flush{ padding:0; overflow:hidden; }

  /* ====== Place a bid: inputs / buttons (high contrast) ====== */
  .field{ display:flex; flex-direction:column; gap:6px; }
  .field label{ font-size:13px; color: var(--muted); }

  .input{
    appearance:none; width:100%; height:40px; padding:0 12px;
    border-radius:12px; border:1px solid #d1d5db;
    background:#fff; color:#0f172a; outline:none;
    box-shadow: inset 0 1px 0 rgba(0,0,0,.02);
  }
  .input::placeholder{ color:#9ca3af; }
  .input:focus{ border-color: var(--blue); box-shadow: 0 0 0 3px rgba(37,99,235,.18); }

  .btn{
    height:38px; padding:0 14px; border-radius:12px; border:1px solid #0b1220;
    background:#0b1220; color:#fff; font-weight:700; cursor:pointer;
    box-shadow: 0 10px 22px rgba(2,6,23,.18);
    transition: transform .1s ease, filter .12s ease, box-shadow .12s ease;
  }
  .btn:hover{ filter: brightness(1.03); }
  .btn:active{ transform: translateY(1px); }
  .btn:disabled{ opacity:.6; cursor:not-allowed; }

  /* thumbnails: add inner padding from card edges */
  .thumbs{
    padding: 0 18px 16px 18px !important; /* right/left/bottom inset */
    gap: 0 !important;                    /* spacing handled by the rail */
  }

  /* rail: keep spacing between thumbnails */
  .thumbs__rail{
    gap: 8px !important;
    padding: 0 !important; /* no extra padding inside the rail */
  }

  /* thumbnails: slightly rounder corners for a softer look */
  .thumb{ border-radius:12px !important; }
`}</style>
    </div>
  );
}
