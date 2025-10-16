import { useEffect } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import api from "@/api/axios";

export default function Welcome() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const pending    = sp.get("pending") === "1";
  const registered = sp.get("registered") === "1";
  const u          = sp.get("u");

  // Auto-redirect when approved (only immediately after registration)
  useEffect(() => {
    if (!registered || !u) return;
    let stopped = false;
    const tick = async () => {
      try {
        const r = await api.get("auth/status", { params: { username: u } });
        if (!stopped && r.data?.approved) {
          nav("/login?approved=1", { replace: true });
          return;
        }
      } catch {
        // ignore
      }
      if (!stopped) setTimeout(tick, 5000);
    };
    tick();
    return () => { stopped = true; };
  }, [registered, u, nav]);

  return (
    <div className="welcome-hero">
      {/* Top bar with logo pinned on the left */}
      <header className="topbar">
        <div className="brand">
          <span className="dot" /> <span className="name">VasEL</span>
        </div>
      </header>

      {/* Optional status banner */}
      {(registered || pending) && (
        <div className={`banner ${registered ? "waiting" : "info"}`}>
          {registered ? (
            <>Thanks for registering{u ? `, ${u}` : ""}! Your account is <b>pending approval</b>…</>
          ) : (
            <>Your account is <b>awaiting approval</b>. You may return later to sign in.</>
          )}
        </div>
      )}

      {/* Main content */}
      <div className="mid">
        <main className="stack">
          <h1 className="title">
            <span className="line1">Welcome</span>
            <span className="line2">to <b>VasEL</b></span>
          </h1>

          <p className="subtitle">Secure auctions — find it, bid it, win it.</p>

          <div className="cta">
            <Link className="btn solid" to="/login">Login</Link>
            <Link className="btn ghost" to="/register">Register</Link>
          </div>

          <ul className="features">
            <li>Buyer & seller protection</li>
            <li>Smart bidding notifications</li>
            <li>Fast checkout & delivery</li>
          </ul>
        </main>
      </div>

      {/* Waves — tall, seamless, positioned underneath the content */}
      <svg className="waves" viewBox="0 0 1920 420" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="vasel-stroke" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2563eb"/>
            <stop offset="55%" stopColor="#7c3aed"/>
            <stop offset="100%" stopColor="#22c55e"/>
          </linearGradient>
        </defs>
        <g fill="none" stroke="url(#vasel-stroke)" strokeWidth="2.8">
          <path opacity=".34" d="M0,300 C320,220 640,360 960,300 C1280,240 1600,340 1920,280" />
          <path opacity=".26" d="M0,330 C320,250 640,390 960,330 C1280,270 1600,370 1920,310" />
          <path opacity=".19" d="M0,360 C320,280 640,420 960,360 C1280,300 1600,400 1920,340" />
          <path opacity=".12" d="M0,390 C320,310 640,450 960,390 C1280,330 1600,430 1920,370" />
        </g>
      </svg>

      <style>{`
        /* ===== Reset / No scrollbar ===== */
        html, body, #root { height: 100vh; margin: 0; overflow: hidden; background: transparent; }
        * { box-sizing: border-box; scrollbar-width: none; }
        *::-webkit-scrollbar { display: none; }

        @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&display=swap');
        body { font-family: Poppins, system-ui, -apple-system, Segoe UI, Roboto, Arial; }

        :root{
          --text:#0f172a; --muted:#6b7280;
          --blue:#2563eb; --violet:#7c3aed; --green:#22c55e;
        }

        /* ===== FULL-BLEED BACKGROUND (covers the entire viewport) ===== */
        .welcome-hero{
          position: fixed;   /* fills the whole window, ignores parent padding */
          inset: 0;
          width: 100vw; height: 100vh;
          overflow: hidden;
          /* same blend as the login hero */
          background:
            radial-gradient(1400px 1000px at 10% -10%, #e7ebff 0%, transparent 60%),
            radial-gradient(1600px 1100px at 110% -8%, #e2f6ff 0%, transparent 62%),
            #eef2f7;
        }
        /* Glows above the base, below the content */
        .welcome-hero::before{
          content:"";
          position: fixed; inset:-20% -10% -20% -10%;
          pointer-events:none; z-index:0;
          background:
            radial-gradient(52% 60% at 32% 55%, rgba(37,99,235,.42), transparent 66%),
            radial-gradient(46% 54% at 67% 42%, rgba(124,58,237,.36), transparent 68%),
            radial-gradient(58% 68% at 50% 80%, rgba(34,197,94,.30), transparent 76%);
          filter: blur(26px);
        }

        /* ===== Topbar & logo ===== */
        .topbar{
          display:flex; align-items:center; justify-content:flex-start;
          padding:16px 20px; position:relative; z-index:2;
        }
        .brand{ display:flex; align-items:center; gap:10px; font-weight:800; letter-spacing:.2px }
        .brand .dot{
          width:12px; height:12px; border-radius:999px;
          background:linear-gradient(135deg,#2563eb,#7c3aed 60%,#22c55e);
          box-shadow:0 2px 8px rgba(37,99,235,.35);
        }
        .brand .name{ color:#111827 }

        /* ===== Banner (if needed) ===== */
        .banner{
          max-width:860px; margin:8px auto 0; padding:10px 14px; text-align:center; z-index:2;
          background:#eef2ff; border:1px solid #c7d2fe; color:#1e3a8a; border-radius:12px;
        }
        .banner.info{ background:#f0fdf4; border-color:#a7f3d0; color:#065f46 }

        /* ===== Main content ===== */
        .mid{
          height: calc(100vh - 60px); /* ~ topbar height */
          display:grid; place-items:center; position:relative; z-index:2;
          padding-bottom: 10vh; /* so the waves sit underneath */
        }
        .stack{ width:min(760px, 92vw); text-align:center; display:grid; gap:12px }

        .title{ margin:0 }
        .title .line1{ display:block; font-size:clamp(42px, 6.6vw, 68px); font-weight:800; color:#0f172a }
        .title .line2{ display:block; margin-top:6px; font-size:clamp(20px, 3.4vw, 28px); font-weight:600; color:#111827 }
        .title .line2 b{ color:var(--blue) }
        .subtitle{ margin:6px 0 12px; color:#475569; font-weight:500 }

        /* ===== CTAs ===== */
        .cta{ display:flex; gap:10px; justify-content:center; margin:6px 0 10px }
        .btn{
          display:inline-flex; align-items:center; justify-content:center; height:44px; padding:0 18px;
          border-radius:12px; border:1px solid transparent; text-decoration:none; font-weight:700; transition:filter .2s, transform .05s;
        }
        .btn.solid{
          background: linear-gradient(180deg, #2b6bed, #1f54d8);
          color:#fff; box-shadow:0 10px 24px rgba(37,99,235,.35);
        }
        .btn.solid:hover{ filter:brightness(1.05) }
        .btn.ghost{
          background: rgba(255,255,255,.88);
          color:#1e40af; border-color:#c7d2fe;
          box-shadow:0 3px 10px rgba(15,23,42,.10);
        }
        .btn:active{ transform:translateY(1px) }

        .features{
          margin:4px 0 0; padding:0; list-style:none; display:flex; gap:18px; flex-wrap:wrap; justify-content:center;
          color:#334155; font-size:15px; font-weight:500;
        }
        .features li::before{ content:"✓ "; color:#10b981; font-weight:700 }

        /* ===== Waves ===== */
        .waves{
          position: fixed; left: 50%; transform: translateX(-50%);
          bottom: -2vh;                  /* slightly offset so it sits underneath */
          width: 130vw; height: 58vh;    /* fairly tall */
          pointer-events: none; opacity:.95;
          filter: drop-shadow(0 18px 46px rgba(2,6,23,.18));
          z-index: 1;                    /* below .topbar/.mid */
        }

        @media (max-width:560px){
          .mid{ padding-bottom: 12vh }
          .stack{ width:min(94vw, 560px) }
          .cta{ flex-direction:column }
          .btn{ width:100% }
          .features{ gap:10px; font-size:14px }
          .waves{ height: 52vh }
        }
      `}</style>
    </div>
  );
}
