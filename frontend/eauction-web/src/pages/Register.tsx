import React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import api from "@/api/axios";
import { useNavigate, Link } from "react-router-dom";
import { toMessage, getCode } from "@/api/errorMap";

/** Validation schema (messages translated to English) */
const schema = z
  .object({
    username: z.string().min(3, "Username must be ≥ 3 characters"),
    password: z.string().min(6, "Password must be ≥ 6 characters"),
    confirmPassword: z.string().min(6, "Password must be ≥ 6 characters"),
    email: z.string().email("Invalid e-mail"),
    firstName: z.string().min(2, "Required"),
    lastName: z.string().min(2, "Required"),
    phone: z.string().optional(),
    address: z.string().min(3, "Required"),
    afm: z.string().regex(/^\d{9}$/, "AFM must be 9 digits"),
    country: z.string().optional(),
    city: z.string().optional(),
    role: z.enum(["visitor","seller","bidder"]),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

type Values = z.infer<typeof schema>;

export default function Register() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
    watch,
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const nav = useNavigate();
  const [formError, setFormError] = React.useState<string | null>(null);

  // For the “eye” toggle on password fields
  const [showPwd, setShowPwd] = React.useState(false);
  const [showPwd2, setShowPwd2] = React.useState(false);

  const pwd = watch("password");

  // Submit: call backend, then route to welcome screen on success
  const onSubmit = async (v: Values) => {
    setFormError(null);
    try {
      await api.post("auth/register", {
        username: v.username,
        password: v.password,
        confirmPassword: v.confirmPassword,
        email: v.email,
        firstName: v.firstName,
        lastName: v.lastName,
        phone: v.phone,
        address: v.address,
        afm: v.afm,
        country: v.country,
        city: v.city,
        role: v.role,
      });

      nav(`/welcome?registered=1&u=${encodeURIComponent(v.username)}`, { replace: true });
    } catch (err: unknown) {
      const msg = toMessage(err);
      const code = getCode(err);
      setFormError(msg);

      // Map common server codes to field errors
      if (code === "USERNAME_IN_USE" || code === "username_taken") setError("username", { message: msg });
      if (code === "EMAIL_IN_USE" || code === "email_used") setError("email", { message: msg });
      if (code === "AFM_IN_USE" || code === "afm_used") setError("afm", { message: msg });
    }
  };

  // Simple password strength meter (0..4)
  const pwdScore = React.useMemo(() => {
    let s = 0;
    if (!pwd) return 0;
    if (pwd.length >= 8) s++;
    if (/[A-Z]/.test(pwd)) s++;
    if (/\d/.test(pwd)) s++;
    if (/[^A-Za-z0-9]/.test(pwd)) s++;
    return Math.min(s, 4);
  }, [pwd]);

  return (
    <div className="login-shell">
      <div className="panel">
        {/* Left hero */}
        <section className="hero">
          <div className="hero-inner">
            <h2>Create your <span>VasEL</span> account</h2>
            <p>Join the marketplace — buy & sell with confidence.</p>
            <ul className="points">
              <li>✔ Buyer & seller protection</li>
              <li>✔ Alerts for new bids</li>
              <li>✔ Fast payments & shipping</li>
            </ul>
          </div>
        </section>

        {/* Right card: registration form */}
        <main className="card" role="main">
          <h1 className="title">Register</h1>

          {formError && <div role="alert" className="alert error">{formError}</div>}

          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className={`field ${errors.username ? "has-error" : ""}`}>
              <label htmlFor="username">Username</label>
              <input id="username" placeholder="e.g. maria" {...register("username")} />
              {errors.username && <small className="error-text">{errors.username.message}</small>}
            </div>

            <div className="grid2">
              <div className={`field ${errors.firstName ? "has-error" : ""}`}>
                <label htmlFor="firstName">First name</label>
                <input id="firstName" {...register("firstName")} />
                {errors.firstName && <small className="error-text">{errors.firstName.message}</small>}
              </div>
              <div className={`field ${errors.lastName ? "has-error" : ""}`}>
                <label htmlFor="lastName">Last name</label>
                <input id="lastName" {...register("lastName")} />
                {errors.lastName && <small className="error-text">{errors.lastName.message}</small>}
              </div>
            </div>

            <div className={`field ${errors.email ? "has-error" : ""}`}>
              <label htmlFor="email">E-mail</label>
              <input id="email" type="email" placeholder="you@example.com" {...register("email")} />
              {errors.email && <small className="error-text">{errors.email.message}</small>}
            </div>

            <div className="grid2">
              {/* Password with “eye” toggle */}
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
                    autoComplete="new-password"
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

                {/* simple password strength bars */}
                <div className="pwd-strength" aria-hidden>
                  <span data-active={pwdScore>0} />
                  <span data-active={pwdScore>1} />
                  <span data-active={pwdScore>2} />
                  <span data-active={pwdScore>3} />
                </div>
                {errors.password && <small className="error-text">{errors.password.message}</small>}
              </div>

              {/* Confirm password with “eye” toggle */}
              <div className={`field ${errors.confirmPassword ? "has-error" : ""}`}>
                <label htmlFor="confirmPassword">Confirm password</label>
                <div className="input-wrap">
                  <span className="icon" aria-hidden>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                      <path d="M17 11H7V8a5 5 0 0 1 10 0v3Zm-9 0v10h8V11H8Z" stroke="currentColor" strokeWidth="1.5"/>
                    </svg>
                  </span>
                  <input
                    id="confirmPassword"
                    type={showPwd2 ? "text" : "password"}
                    autoComplete="new-password"
                    {...register("confirmPassword")}
                  />
                  <button
                    type="button"
                    className="reveal"
                    aria-label={showPwd2 ? "Hide password" : "Show password"}
                    onClick={() => setShowPwd2((s) => !s)}
                  >
                    {showPwd2 ? (
                      <svg width="18" height="18" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/></svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24"><path d="M3 3l18 18M9.88 9.88A3 3 0 0 0 12 15a3 3 0 0 0 2.12-5.12M10.73 5.08A11.2 11.2 0 0 1 12 5c6 0 10 7 10 7a18.1 18.1 0 0 1-4.16 4.66M6.5 6.5A18.2 18.2 0 0 0 2 12s4 7 10 7a11.7 11.7 0 0 0 3.53-.55"/></svg>
                    )}
                  </button>
                </div>
                {errors.confirmPassword && <small className="error-text">{errors.confirmPassword.message}</small>}
              </div>
            </div>

            <div className="grid2">
              <div className={`field ${errors.phone ? "has-error" : ""}`}>
                <label htmlFor="phone">Phone</label>
                <input id="phone" placeholder="69xxxxxxxx" {...register("phone")} />
                {errors.phone && <small className="error-text">{errors.phone.message}</small>}
              </div>
              <div className={`field ${errors.afm ? "has-error" : ""}`}>
                <label htmlFor="afm">AFM</label>
                <input id="afm" placeholder="123456789" {...register("afm")} />
                {errors.afm && <small className="error-text">{errors.afm.message}</small>}
              </div>
            </div>

            <div className="grid2">
              <div className={`field ${errors.country ? "has-error" : ""}`}>
                <label htmlFor="country">Country</label>
                <input id="country" {...register("country")} />
                {errors.country && <small className="error-text">{errors.country.message}</small>}
              </div>
              <div className={`field ${errors.city ? "has-error" : ""}`}>
                <label htmlFor="city">City</label>
                <input id="city" {...register("city")} />
                {errors.city && <small className="error-text">{errors.city.message}</small>}
              </div>
            </div>

            <div className={`field ${errors.address ? "has-error" : ""}`}>
              <label htmlFor="address">Address</label>
              <input id="address" {...register("address")} />
              {errors.address && <small className="error-text">{errors.address.message}</small>}
            </div>

            <div className={`field ${errors.role ? "has-error" : ""}`}>
              <label htmlFor="role">Role</label>
              <select id="role" {...register("role")}>
                <option value="visitor">visitor</option>
                <option value="seller">seller</option>
                <option value="bidder">bidder</option>
              </select>
              {errors.role && <small className="error-text">{errors.role.message}</small>}
            </div>

            <button className="btn" disabled={isSubmitting}>
              {isSubmitting ? "Submitting…" : "Register"}
            </button>
          </form>

          <p className="meta">
            Already have an account? <Link to="/login">Login</Link>
          </p>
        </main>
      </div>

      {/* Styles: same palette/overlays as Login + input-wrap/reveal for the “eye” icons */}
      <style>{`
        html, body, #root {
          background: #eef2ff;
          margin: 0; min-height: 100%; width: 100%;
          overflow-x: hidden;
        }

        :root{
          --page:
            radial-gradient(2000px 1200px at 8% -12%, #e6e9ff 0%, transparent 68%),
            radial-gradient(2200px 1400px at 110% -8%, #e0f2fe 0%, transparent 70%),
            #eef2f7;

          --card:#ffffff;
          --text:#0f172a;
          --muted:#6b7280;

          --blue:#2563eb;
          --violet:#7c3aed;
          --green:#22c55e;
          --danger:#ef4444;

          --ring: 0 10px 25px rgba(37,99,235,.25);
        }

        .login-shell{
          position:relative;
          min-height:100svh; background:var(--page);
          display:grid; place-items:center; padding:24px; width:100%;
        }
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
          display:grid; grid-template-columns: 1fr 520px;
          overflow:hidden; position:relative; z-index:1;
        }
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

        @media (max-width: 1080px){
          .panel{ grid-template-columns: 1fr; }
          .panel::before{ inset:-40% -25% -30% -25%; }
        }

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
          font-size: clamp(26px, 4.4vw, 42px);
          line-height:1.05; font-weight: 800; margin:0 0 14px;
        }
        .hero h2 span{ color:var(--blue) }
        .hero p{ color:#475569; margin:0 0 16px; }
        .points{ margin:10px 0 0; padding-left:0; list-style:none; color:#334155 }
        .points li{ margin:6px 0 }

        .card{ background:var(--card); padding: 34px 32px 30px; display:block; z-index:1 }
        .title{ font-size:24px; font-weight:800; text-align:center; color:var(--text); margin: 4px 0 16px; }

        form{ display:grid; gap: 14px }
        .grid2{ display:grid; gap:14px; grid-template-columns: 1fr 1fr }
        @media (max-width: 520px){ .grid2{ grid-template-columns: 1fr } }

        .field label{ display:block; font-weight:600; font-size:13px; color: var(--muted); margin: 0 0 6px }
        .field input, .field select{
          width:100%; padding:12px 12px; border-radius:12px;
          border:1px solid #e5e7eb; background:#f9fafb; color:var(--text);
          outline:none; transition: box-shadow .2s, border-color .2s, background .2s;
        }
        .field input:focus, .field select:focus{ border-color: var(--blue); background:#fff; box-shadow: var(--ring) }
        .has-error input, .has-error select{ border-color: var(--danger) }
        .error-text{ color: var(--danger); margin-top:6px; display:block }

        /* input-wrap + reveal = “eye” toggle, same as Login */
        .input-wrap{ position:relative; display:flex; align-items:center }
        .input-wrap .icon{ position:absolute; left:12px; display:inline-grid; place-items:center; color:#94a3b8 }
        .input-wrap input{ padding-left:40px }
        .reveal{ position:absolute; right:8px; top:50%; transform:translateY(-50%); border:none; background:transparent; padding:6px; border-radius:8px; cursor:pointer; color:#64748b }
        .reveal:hover{ background:#eef2f7 }

        /* password strength */
        .pwd-strength{ display:flex; gap:6px; margin-top:8px }
        .pwd-strength span{
          height:6px; flex:1; border-radius:8px; background:#e5e7eb;
        }
        .pwd-strength span[data-active="true"]:nth-child(1){ background:#fca5a5 }
        .pwd-strength span[data-active="true"]:nth-child(2){ background:#fdba74 }
        .pwd-strength span[data-active="true"]:nth-child(3){ background:#fde68a }
        .pwd-strength span[data-active="true"]:nth-child(4){ background:#86efac }

        .btn{
          margin-top:6px; display:inline-flex; justify-content:center; align-items:center; height:46px;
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
        .alert.error{ background:#fee2e2; border:1px solid #fecaca; color:#991b1b }
      `}</style>
    </div>
  );
}
