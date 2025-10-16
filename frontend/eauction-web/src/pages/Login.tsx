import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { login, getToken, isTokenValidNow } from "@/api/auth";
import { useAuth } from "@/app/authStore";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { toMessage } from "@/api/errorMap";

/** Basic client-side validation messages (English) */
const schema = z.object({
  username: z.string().min(3, "Username must be ≥ 3 characters"),
  password: z.string().min(6, "Password must be ≥ 6 characters"),
});
type Values = z.infer<typeof schema>;

export default function Login() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } =
    useForm<Values>({ resolver: zodResolver(schema) });

  const { setAuth, logout } = useAuth();
  const nav = useNavigate();
  const location = useLocation();

  const [formError, setFormError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showPwd, setShowPwd] = useState(false);

  // Auto-logout if a token is present and the user navigates to /login
  useEffect(() => {
    const t = getToken();
    if (isTokenValidNow(t)) {
      logout();
      nav("/login", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Read an informational message from the query string (?msg=...)
  const initialMsg = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("msg");
  }, []);

  // If a message exists, show it once and then clean the URL
  useEffect(() => {
    if (initialMsg) {
      setInfoMsg(initialMsg);
      const url = new URL(window.location.href);
      url.searchParams.delete("msg");
      window.history.replaceState({}, "", url.toString());
    }
  }, [initialMsg]);

  // Submit handler: authenticate, store auth, and redirect
  const onSubmit = async (v: Values) => {
    setFormError(null);
    setInfoMsg(null);
    try {
      const res = await login({ username: v.username, password: v.password });
      setAuth(res.token, res.user);

      // Prefer redirecting back to the originally requested route
      const from = (location.state as { from?: { pathname: string } })?.from?.pathname;
      if (from) {
        nav(from, { replace: true });
        return;
      }
      // Otherwise route by role (admins to users page, everyone else to home)
      const role = res.user?.role?.toLowerCase?.();
      if (role === "admin") nav("/admin/users", { replace: true });
      else nav("/home", { replace: true });
    } catch (err: unknown) {
      const msg = toMessage(err);
      setFormError(msg);
    }
  };

  return (
    <div className="login-shell">
      <div className="panel">
        {/* Left hero */}
        <section className="hero">
          <div className="hero-inner">
            <h2>Your auction hub</h2>
            <p>Secure auctions — find it, bid it, win it.</p>
            <ul className="points">
              <li>✔ Buyer & seller protection</li>
              <li>✔ Smart bidding notifications</li>
              <li>✔ Fast checkout & delivery</li>
            </ul>
          </div>
        </section>

        {/* Right card: login form */}
        <main className="card" role="main">
          <h1 className="title">Login</h1>

          {/* Info/error banners */}
          {infoMsg && <div role="status" className="alert info">{infoMsg}</div>}
          {formError && <div role="alert" className="alert error">{formError}</div>}

          {/* Form */}
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className={`field ${errors.username ? "has-error" : ""}`}>
              <label htmlFor="username">Username</label>
              <div className="input-wrap">
                <span className="icon" aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <path d="M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5Zm0 2c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5Z" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </span>
                <input id="username" autoComplete="username" placeholder="e.g. maria" {...register("username")} />
              </div>
              {errors.username && <small className="error-text">{errors.username.message}</small>}
            </div>

            <div className={`field ${errors.password ? "has-error" : ""}`}>
              <label htmlFor="password">Password</label>
              <div className="input-wrap">
                <span className="icon" aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <path d="M17 11H7V8a5 5 0 0 1 10 0v3Zm-9 0v10h8V11H8Z" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </span>
                <input
                  id="password"
                  type={showPwd ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="●●●●●●"
                  {...register("password")}
                />
                <button
                  type="button"
                  className="reveal"
                  aria-label={showPwd ? "Hide password" : "Show password"}
                  onClick={() => setShowPwd((s) => !s)}
                >
                  {showPwd ? (
                    <svg width="18" height="18" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/></svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24"><path d="M3 3l18 18M9.88 9.88A3 3 0 0 0 12 15a3 3 0 0 0 2.12-5.12M10.73 5.08A11.2 11.2 0 0 1 12 5c6 0 10 7 10 7a18.1 18.1 0 0 1-4.16 4.66M6.5 6.5A18.2 18.2 0 0 0 2 12s4 7 10 7a11.7 11.7 0 0 0 3.53-.55"/></svg>
                  )}
                </button>
              </div>
              {errors.password && <small className="error-text">{errors.password.message}</small>}
            </div>

            <button className="btn" disabled={isSubmitting}>
              {isSubmitting ? "Checking…" : "Login"}
            </button>
          </form>

          {/* Registration hint */}
          <p className="meta">
            Don't have an account? <Link to="/register">Register</Link>
          </p>
        </main>
      </div>

      {/* Styles */}
      <style>{`
        /* Cover the whole viewport to avoid white edges */
        html, body, #root {
          background: #eef2ff;
          margin: 0; min-height: 100%; width: 100%;
          overflow-x: hidden;
        }

        :root{
          /* fuller background across the page */
          --page:
            radial-gradient(2000px 1200px at 8% -12%, #e6e9ff 0%, transparent 68%),
            radial-gradient(2200px 1400px at 110% -8%, #e0f2fe 0%, transparent 70%),
            #eef2f7;

          --card:#ffffff;
          --text:#0f172a;
          --muted:#6b7280;

          --blue:#2563eb;    /* CTA */
          --violet:#7c3aed;  /* purple glow */
          --green:#22c55e;   /* green glow */
          --danger:#ef4444;

          --ring: 0 10px 25px rgba(37,99,235,.25);
        }

        .login-shell{
          position:relative;
          min-height:100svh; background:var(--page);
          display:grid; place-items:center; padding:24px; width:100%;
        }
        /* Overlay across the viewport to tint the edges */
        .login-shell::before{
          content:""; position:fixed; inset:-25% -10% -25% -10%; z-index:0; pointer-events:none;
          background:
            radial-gradient(1200px 900px at 12% 12%, rgba(124,58,237,.10), transparent 62%),
            radial-gradient(1600px 1100px at 88% 10%, rgba(37,99,235,.12), transparent 64%),
            radial-gradient(1400px 1000px at 50% 100%, rgba(34,197,94,.10), transparent 66%);
          filter: blur(30px);
        }

        .panel{
          width:min(1160px, 96vw);
          background:var(--card);
          border-radius:28px;
          box-shadow: 0 16px 56px rgba(2,6,23,.14);
          display:grid; grid-template-columns: 1fr 420px;
          overflow:hidden; position:relative; z-index:1;
        }

        /* Wide, gentle glow around the whole panel */
        .panel::before{
          content:""; position:absolute;
          inset:-46% -32% -36% -32%;
          background:
            radial-gradient(64% 58% at 18% 32%, rgba(37,99,235,.24), transparent 70%),
            radial-gradient(60% 52% at 78% 24%, rgba(124,58,237,.22), transparent 72%),
            radial-gradient(78% 66% at 50% 86%, rgba(34,197,94,.18), transparent 76%);
          filter: blur(36px);
          pointer-events:none; z-index:0;
        }

        @media (max-width: 930px){
          .panel{ grid-template-columns: 1fr; }
          .panel::before{ inset:-40% -25% -30% -25%; }
        }

        /* Left hero */
        .hero{
          position:relative; z-index:1;
          padding:64px 56px 72px;
          background:
            radial-gradient(1200px 860px at -12% 8%, rgba(124,58,237,.12), transparent 62%),
            radial-gradient(1100px 760px at 118% 8%, rgba(34,197,94,.12), transparent 62%);
        }
        .hero::before{
          content:""; position:absolute; inset:-22% -22% -22% -22%; z-index:-1;
          background:
            radial-gradient(52% 60% at 32% 55%, rgba(37,99,235,.42), transparent 66%),
            radial-gradient(46% 54% at 67% 42%, rgba(124,58,237,.36), transparent 68%),
            radial-gradient(58% 68% at 50% 80%, rgba(34,197,94,.30), transparent 76%);
          filter: blur(28px);
        }

        .hero-inner{ max-width:560px; color:#0b1220 }
        .hero h2{
          font-size: clamp(28px, 4.6vw, 46px);
          line-height:1.05; font-weight: 800; margin:0 0 14px;
        }
        .hero h2 span{ color:var(--blue) }
        .hero p{ color:#475569; margin:0 0 16px; }
        .points{ margin:10px 0 0; padding-left:0; list-style:none; color:#334155 }
        .points li{ margin:6px 0 }

        /* Right login card */
        .card{ background:var(--card); padding: 40px 32px 30px; display:block; z-index:1 }
        .title{ font-size:24px; font-weight:800; text-align:center; color:var(--text); margin: 4px 0 16px; }

        form{ display:grid; gap: 14px }
        .field label{ display:block; font-weight:600; font-size:13px; color: var(--muted); margin: 0 0 6px }
        .input-wrap{ position:relative; display:flex; align-items:center }
        .input-wrap .icon{ position:absolute; left:12px; display:inline-grid; place-items:center; color:#94a3b8 }
        .input-wrap input{
          width:100%; padding:12px 42px 12px 40px; border-radius:12px;
          border:1px solid #e5e7eb; background:#f9fafb; color:var(--text);
          outline:none; transition: box-shadow .2s, border-color .2s, background .2s;
        }
        .input-wrap input:focus{ border-color: var(--blue); background:#fff; box-shadow: var(--ring) }
        .reveal{ position:absolute; right:8px; top:50%; transform:translateY(-50%); border:none; background:transparent; padding:6px; border-radius:8px; cursor:pointer; color:#64748b }
        .reveal:hover{ background:#eef2f7 }

        .error-text{ color: var(--danger); margin-top:6px; display:block }
        .has-error .input-wrap input{ border-color: var(--danger) }

        .btn{
          margin-top:6px; display:inline-flex; justify-content:center; align-items:center; height:44px;
          border-radius:12px; background: var(--blue); color:white; font-weight:700; letter-spacing:.2px;
          border:none; cursor:pointer; box-shadow:0 14px 30px rgba(37,99,235,.40);
          transition: transform .05s ease, filter .2s ease, opacity .2s;
        }
        .btn:disabled{ opacity:.75; cursor:not-allowed; box-shadow:none }
        .btn:not(:disabled):hover{ filter: brightness(1.05) }
        .btn:not(:disabled):active{ transform: translateY(1px) }

        .meta{ margin-top:14px; text-align:center; color:#64748b; font-size:14px }
        .meta a{ color: var(--blue); font-weight:600; text-decoration:none }
        .meta a:hover{ text-decoration: underline }

        .alert{ border-radius:12px; padding:10px 12px; font-size:14px; margin-bottom:8px }
        .alert.info{ background:#eef4ff; border:1px solid #c7d2fe; color:#1e3a8a }
        .alert.error{ background:#fee2e2; border:1px solid #fecaca; color:#991b1b }
      `}</style>
    </div>
  );
}
