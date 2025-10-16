// src/pages/Home.tsx
import { useAuth } from "@/app/authStore";
import { useNavigate } from "react-router-dom";
import MailBadge from "@/pages/MailBadge";

export default function Home() {
  const { user } = useAuth();
  const nav = useNavigate();
  const canManage = user?.role === "seller" || user?.role === "admin";

  return (
    <div className="home-hero">
      {/* Top bar with logo and mail badge */}
      <header className="topbar">
        <div className="brand">
          <span className="dot" /> <span className="name">VasEL</span>
        </div>
        <div className="actions">
          <MailBadge />
        </div>
      </header>

      {/* Main content */}
      <main className="container">
        <section className="intro">
          <h1 className="welcome-title">
            <span className="line1">Hello,</span>{" "}
            <span className="highlight">{user?.username}</span>
          </h1>
          <p className="meta">
            Role: <b>{user?.role}</b> • Approved: <b>{user?.approved ? "yes" : "no"}</b>
          </p>
        </section>

        <section className="grid grid-2 center">
          {/* Browse / Search */}
          <button className="card card-md" onClick={() => nav("/auctions/browse")}>
            <div className="card-icon md">
              <svg width="26" height="26" viewBox="0 0 24 24">
                <path fill="currentColor" d="m21.53 20.47l-4.66-4.66A7.92 7.92 0 0 0 18 10a8 8 0 1 0-8 8a7.92 7.92 0 0 0 5.81-1.13l4.66 4.66ZM4 10a6 6 0 1 1 6 6a6 6 0 0 1-6-6Z"/>
              </svg>
            </div>
            <div className="card-body">
              <h3>Browse / Search</h3>
              <p>See active auctions & perform searches.</p>
            </div>
          </button>

          {/* Manage Auctions */}
          <button
            className="card card-md"
            onClick={() => nav("/auctions/manage")}
            disabled={!canManage}
            title={canManage ? "" : "Only for seller or admin roles"}
          >
            <div className="card-icon md">
              <svg width="26" height="26" viewBox="0 0 24 24">
                <path fill="currentColor" d="M3 7h18v2H3V7m0 4h18v2H3v-2m0 4h12v2H3v-2Z"/>
              </svg>
            </div>
            <div className="card-body">
              <h3>Manage Auctions</h3>
              <p>Create / edit / view your auctions.</p>
            </div>
          </button>
        </section>
      </main>

      {/* Decorative waves background */}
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
        /* base */
        html, body, #root { height: 100vh; margin: 0; overflow: hidden; background: transparent; }
        * { box-sizing: border-box; scrollbar-width: none; }
        *::-webkit-scrollbar { display:none; }

        @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&display=swap');
        :root{
          --text:#0f172a; --muted:#6b7280;
          --blue:#2563eb; --violet:#7c3aed; --green:#22c55e;
        }
        body { font-family: Poppins, system-ui, -apple-system, Segoe UI, Roboto, Arial; }

        .home-hero{
          position: fixed; inset: 0;
          width: 100vw; height: 100vh; overflow: hidden;
          background:
            radial-gradient(1400px 1000px at 10% -10%, #e7ebff 0%, transparent 60%),
            radial-gradient(1600px 1100px at 110% -8%, #e2f6ff 0%, transparent 62%),
            #eef2f7;
        }
        .home-hero::before{
          content:""; position: fixed; inset:-20% -10% -20% -10%;
          pointer-events:none; z-index:0;
          background:
            radial-gradient(52% 60% at 32% 55%, rgba(37,99,235,.42), transparent 66%),
            radial-gradient(46% 54% at 67% 42%, rgba(124,58,237,.36), transparent 68%),
            radial-gradient(58% 68% at 50% 80%, rgba(34,197,94,.30), transparent 76%);
          filter: blur(26px);
        }

        .topbar{
          position: relative; z-index: 2;
          display:flex; align-items:center; justify-content:space-between;
          padding:16px 20px;
        }
        .brand{ display:flex; align-items:center; gap:10px; font-weight:800; letter-spacing:.2px }
        .brand .dot{
          width:12px; height:12px; border-radius:999px;
          background:linear-gradient(135deg,#2563eb,#7c3aed 60%,#22c55e);
          box-shadow:0 2px 8px rgba(37,99,235,.35);
        }
        .brand .name{ color:#111827 }
        .actions{ display:flex; align-items:center; gap:10px }

        .container{
          position: relative; z-index: 2;
          max-width: 1200px;             /* slightly narrower */
          margin: 0 auto;
          padding: 12vh 10px 12vh;
          display: grid;
          gap: 22px;
          place-items: center;
        }

        .intro{ text-align:center; margin-top: 0; margin-bottom: 15px; }
        .welcome-title{ margin:0; line-height:1.05; }
        .welcome-title .line1{
          font-size: clamp(28px, 4.8vw, 48px);  /* smaller */
          font-weight: 700;                     /* lighter bold */
          color: var(--text);
        }
        .welcome-title .highlight{
          font-size: clamp(26px, 4.2vw, 42px);
          font-weight: 700;                     /* lighter bold */
          color: var(--blue);
        }
        .meta{ color:#475569; margin: 6px 0 4px; font-size: 15px }

        .grid{
          display:grid; gap: 20px; width: 100%;
        }
        .grid.center{ justify-items: center; }
        .grid-2{
          grid-template-columns: repeat(2, minmax(520px, 1fr)); /* wider cards */
          max-width: 1500px;                                    /* slightly wider grid */
          justify-items: center;                                /* center align cards */
        }

        .card{
          display:flex; gap:16px; align-items:flex-start;
          text-align:left; cursor:pointer;
          background: rgba(255,255,255,.92);
          border: 1px solid rgba(255,255,255,.7);
          border-radius: 18px;
          box-shadow: 0 12px 28px rgba(2,6,23,.12);
          backdrop-filter: blur(6px);
          transition: transform .06s ease, filter .2s ease, box-shadow .2s;
          width: 100%;
        }
        .card.card-md{
          padding: 30px 42px;               /* reduced padding */
          min-height: 110px;                /* reduced height */
        }
        .card:hover{ filter: brightness(1.03); box-shadow:0 16px 36px rgba(2,6,23,.16); }
        .card:active{ transform: translateY(1px) }
        .card:disabled{ opacity:.55; cursor:not-allowed; filter: none; box-shadow: none; }

        .card-icon{
          width:48px; height:48px; border-radius:14px;
          display:grid; place-items:center; flex-shrink:0;
          background: radial-gradient(120% 120% at 30% 20%, #e9f0ff, #d7ecff);
          color:#1f4ed8;
          box-shadow: 0 6px 14px rgba(37,99,235,.24);
        }
        .card-icon.md{ width:60px; height:60px }

        .card-body h3{ margin:2px 0 6px; font-size: 18px; color:#0f172a }
        .card-body p{ margin:0; color:#5b6778; font-size: 15px }

        .waves{
          position: fixed; left: 50%; transform: translateX(-50%);
          bottom: -1.5vh; width: 130vw; height: 52vh;
          pointer-events:none; opacity:.95;
          filter: drop-shadow(0 18px 46px rgba(2,6,23,.18));
          z-index: 1;
        }

        @media (max-width: 980px){
          .grid-2{ grid-template-columns: 1fr; max-width: 680px }
        }
      `}</style>
    </div>
  );
}
