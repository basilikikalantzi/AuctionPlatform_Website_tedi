import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Link, Navigate } from "react-router-dom";
import MailBadge from "@/pages/MailBadge";
import Messages from "@/pages/Messages";

import reactLogo from "./assets/react.svg";
import viteLogo from "/vite.svg";
import "./App.css";

import api from "@/api/axios";

import AuctionDetail from "@/pages/AuctionDetail";

// If you have these pages, uncomment the imports and matching routes below.
// import Browse from "@/pages/Browse";
// import Manage from "@/pages/Manage";
// import Login from "@/pages/Login";

/** Simple home placeholder for routing sanity checks */
function Home() {
  return (
    <div className="p-4">
      <div>
        <a href="https://vite.dev" target="_blank" rel="noreferrer">
          <img src={viteLogo} className="logo" alt="Vite logo" />
        </a>
        <a href="https://react.dev" target="_blank" rel="noreferrer">
          <img src={reactLogo} className="logo react" alt="React logo" />
        </a>
      </div>
      <h1>Vite + React</h1>
      <p className="read-the-docs">Click on the Vite and React logos to learn more</p>

      <div className="card">
        {/* Demo link to verify routing.
           Change 123 to a real auction id */}
        <Link to="/auctions/123" className="underline">
          Go to auction #123
        </Link>
      </div>
    </div>
  );
}

/** 404 fallback */
function NotFound() {
  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold mb-2">Page not found</h2>
      <Link to="/" className="underline">
        Back to home
      </Link>
    </div>
  );
}

export default function App() {
  // ---- ADDITION: on-focus approval check (kept behavior, translated messages) ----
  useEffect(() => {
    let me: { username?: string; role?: string } | null = null;
    try {
      const raw = localStorage.getItem("user");
      me = raw ? (JSON.parse(raw) as { username?: string; role?: string }) : null;
    } catch {
      /* ignore JSON errors */
    }

    // Skip if no user or for admin users (who aren't subject to the approval flow)
    if (!me?.username || me?.role?.toLowerCase() === "admin") return;

    // On window focus, re-check approval status; if deactivated, clear auth and redirect to login with a notice.
    const onFocus = () => {
      api
        .get(`/auth/status`, { params: { username: me!.username! } })
        .then((r) => {
          if (r.data && r.data.approved === false) {
            try {
              localStorage.removeItem("token");
              localStorage.removeItem("user");
            } catch {
              /* ignore storage errors */
            }
            window.location.assign(
              "/login?msg=" +
                encodeURIComponent("Your account was deactivated by an administrator.")
            );
          }
        })
        .catch(() => {
          /* ignore network/API errors */
        });
    };

    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  // ---- END ADDITION ----

  return (
    <BrowserRouter>
      {/* Minimal header for demo navigation */}
      <header className="p-3 border-b flex gap-3">
        <Link to="/" className="underline">Home</Link>
        <Link to="/messages" className="underline">Messages</Link>
        {/* Uncomment if these routes/pages exist */}
        {/* <Link to="/browse" className="underline">Browse</Link>
        <Link to="/manage" className="underline">Manage</Link> */}

        {/* ✅ Unread messages badge */}
        <MailBadge />
      </header>

      <Routes>
        {/* Home */}
        <Route path="/" element={<Home />} />

        {/* Auction view + bidding form */}
        <Route path="/auctions/:id" element={<AuctionDetail />} />

        {/* If you have these pages, uncomment the routes:
        <Route path="/browse" element={<Browse />} />
        <Route path="/manage" element={<Manage />} />
        <Route path="/login" element={<Login />} />
        */}

        {/* Redirect from an old path if needed */}
        <Route path="/auction/:id" element={<Navigate to="/auctions/:id" replace />} />
        <Route path="/messages" element={<Messages />} />

        {/* 404 */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
