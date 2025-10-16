import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getUser, approve, setRole } from "@/api/admin";
import type { AdminUserRow } from "@/api/admin";
import { useAuth } from "@/app/authStore";

type UserDetailsT = AdminUserRow & {
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  address?: string | null;
};

function getErrorMessage(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

export default function UserDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();

  const [data, setData] = useState<UserDetailsT | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) { nav("/login", { replace: true }); return; }
    if (user.role !== "admin") { nav("/home", { replace: true }); return; }
  }, [user, nav]);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const d = await getUser(Number(id));
      setData(d);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function onApprove(v: boolean) {
    if (!data) return;
    await approve(data.id, v);
    await load();
  }

  async function onRole(v: UserDetailsT["role"]) {
    if (!data) return;
    await setRole(data.id, v);
    await load();
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="page-shell">
        <div className="card slim"><p>Redirecting…</p></div>
        <StyleBlock />
      </div>
    );
  }

  return (
    <div className="page-shell">
      <div className="panel panel-admin">
        {/* Header */}
        <header className="panel-header">
          <div className="headings">
            <h1 className="title">User details</h1>
            <p className="subtitle">View profile, role & approval status</p>
          </div>
          <div className="toolbar">
            <button className="btn outline" onClick={() => nav(-1)}>← Back</button>
          </div>
        </header>

        {/* Alerts */}
        {error && <div role="alert" className="alert error">{error}</div>}

        {/* Content */}
        <div className="card details-card">
          {loading || !data ? (
            <div className="loader">Loading…</div>
          ) : (
            <div className="details">
              <section className="identity">
                <div className="avatar big" aria-hidden>
                  {data.username?.[0]?.toUpperCase?.() ?? "U"}
                </div>
                <div className="idbits">
                  <h2 className="uname">{data.username}</h2>
                  <div className="uid">User ID: #{data.id}</div>
                  <div className="badges">
                    <span className={`badge ${data.approved ? "ok" : "no"}`}>
                      {data.approved ? "approved" : "not approved"}
                    </span>
                    <span className="badge role">{data.role}</span>
                  </div>
                </div>
              </section>

              <div className="grid">
                <label>Email</label>
                <div className="value muted">{data.email ?? "-"}</div>

                <label>First name</label>
                <div className="value">{data.firstName ?? "-"}</div>

                <label>Last name</label>
                <div className="value">{data.lastName ?? "-"}</div>

                <label>Phone</label>
                <div className="value">{data.phone ?? "-"}</div>

                <label>Address</label>
                <div className="value">{data.address ?? "-"}</div>

                <label>Role</label>
                <div className="value">
                  <select
                    className="select"
                    value={data.role}
                    onChange={(e) => onRole(e.target.value as UserDetailsT["role"])}
                    disabled={data.role === "admin"}
                  >
                    <option value="visitor">visitor</option>
                    <option value="bidder">bidder</option>
                    <option value="seller">seller</option>
                  </select>
                </div>

                <label>Approval</label>
                <div className="value actions">
                  {data.approved ? (
                    <button className="btn tiny outline" onClick={() => onApprove(false)}>Unapprove</button>
                  ) : (
                    <button className="btn tiny" onClick={() => onApprove(true)}>Approve</button>
                  )}
                </div>

                <label>Created at</label>
                <div className="value muted">
                  {new Date(data.createdAt).toLocaleString()}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <StyleBlock />
    </div>
  );
}

/** Same visual system as the Login/UserList pages (CSS variables + components) */
function StyleBlock() {
  return (
    <style>{`
      html, body, #root { background:#eef2ff; margin:0; min-height:100%; width:100%; overflow-x:hidden }
      :root{
        --page:
          radial-gradient(2000px 1200px at 8% -12%, #e6e9ff 0%, transparent 68%),
          radial-gradient(2200px 1400px at 110% -8%, #e0f2fe 0%, transparent 70%),
          #eef2f7;
        --card:#ffffff;
        --text:#0f172a;
        --muted:#6b7280;
        --blue:#2563eb; --violet:#7c3aed; --green:#22c55e; --danger:#ef4444;
        --ring: 0 10px 25px rgba(37,99,235,.25);
        --border:#e5e7eb;
      }

      .page-shell{
        position:relative; min-height:100svh; background:var(--page);
        display:grid; place-items:start center; padding:28px; width:100%;
      }
      .page-shell::before{
        content:""; position:fixed; inset:-25% -10% -25% -10%; z-index:0; pointer-events:none;
        background:
          radial-gradient(1200px 900px at 12% 12%, rgba(124,58,237,.10), transparent 62%),
          radial-gradient(1600px 1100px at 88% 10%, rgba(37,99,235,.12), transparent 64%),
          radial-gradient(1400px 1000px at 50% 100%, rgba(34,197,94,.10), transparent 66%);
        filter: blur(30px);
      }

      .panel{
        width:min(1000px, 96vw);
        background:var(--card);
        border-radius:28px;
        box-shadow: 0 16px 56px rgba(2,6,23,.14);
        display:flex; flex-direction:column; gap:16px; overflow:hidden; position:relative; z-index:1;
      }
      .panel::before{
        content:""; position:absolute; inset:-46% -32% -36% -32%;
        background:
          radial-gradient(64% 58% at 18% 32%, rgba(37,99,235,.24), transparent 70%),
          radial-gradient(60% 52% at 78% 24%, rgba(124,58,237,.22), transparent 72%),
          radial-gradient(78% 66% at 50% 86%, rgba(34,197,94,.18), transparent 76%);
        filter: blur(36px); pointer-events:none; z-index:0;
      }
      .panel-admin{ padding:24px }
      .panel-header{
        display:flex; align-items:center; justify-content:space-between; gap:16px; position:relative; z-index:1;
      }
      .headings .title{ margin:0; font-size:24px; font-weight:800; color:var(--text) }
      .headings .subtitle{ margin:4px 0 0; color:#64748b; font-size:14px }

      .toolbar{ display:flex; gap:10px; flex-wrap:wrap }
      .btn{
        display:inline-flex; align-items:center; justify-content:center; height:38px; padding:0 14px;
        border-radius:12px; background:var(--blue); color:#fff; font-weight:700; border:1px solid transparent;
        cursor:pointer; box-shadow:0 14px 30px rgba(37,99,235,.35);
        transition: transform .05s, filter .15s, opacity .2s, background .2s;
        text-decoration:none;
      }
      .btn:hover{ filter:brightness(1.05) }
      .btn:active{ transform: translateY(1px) }
      .btn:disabled{ opacity:.75; cursor:not-allowed; box-shadow:none }
      .btn.outline{
        background:#fff; color:var(--blue); border-color:#c7d2fe; box-shadow:none;
      }
      .btn.tiny{ height:32px; padding:0 10px; border-radius:10px; font-weight:700 }
      .btn.tiny.outline{ background:#fff; color:#334155; border:1px solid #cbd5e1 }

      .alert{ border-radius:12px; padding:10px 12px; font-size:14px; margin:6px 0 2px }
      .alert.error{ background:#fee2e2; border:1px solid #fecaca; color:#991b1b }

      .card{
        background:var(--card);
        border-radius:18px;
        border:1px solid rgba(2,6,23,.06);
        box-shadow: 0 10px 26px rgba(2,6,23,.06);
        padding:14px;
        position:relative; z-index:1;
      }
      .card.slim{ padding:18px; max-width:480px; margin:40px auto }

      .details-card{ padding:18px }
      .details{ display:flex; flex-direction:column; gap:18px }
      .identity{ display:flex; gap:14px; align-items:center }
      .avatar.big{
        width:56px; height:56px; border-radius:50%;
        background:#e2e8f0; display:grid; place-items:center; font-weight:800; color:#334155; font-size:20px;
      }
      .idbits .uname{ margin:0; font-size:20px; font-weight:800; color:#0f172a }
      .idbits .uid{ margin-top:4px; font-size:13px; color:#94a3b8 }
      .badges{ display:flex; gap:8px; margin-top:8px }
      .badge{
        display:inline-flex; align-items:center; justify-content:center;
        height:26px; padding:0 10px; border-radius:999px; font-weight:700; font-size:12px;
        border:1px solid transparent;
      }
      .badge.ok{ background:#ecfdf5; color:#065f46; border-color:#a7f3d0 }
      .badge.no{ background:#fef2f2; color:#991b1b; border-color:#fecaca }
      .badge.role{ background:#eef2ff; color:#1e3a8a; border-color:#c7d2fe; text-transform:capitalize }

      .grid{
        display:grid;
        grid-template-columns: 160px 1fr;
        gap:10px 14px;
        align-items:center;
      }
      .grid label{ font-weight:700; color:#334155; font-size:14px }
      .value{ color:#0f172a }
      .muted{ color:#64748b }

      .select{
        width:100%; max-width:220px;
        border:1px solid var(--border); background:#f9fafb; color:var(--text);
        padding:10px 12px; border-radius:10px; outline:none;
        transition: box-shadow .2s, border-color .2s, background .2s;
        appearance:none; background-image:
          linear-gradient(45deg, transparent 50%, #64748b 50%),
          linear-gradient(135deg, #64748b 50%, transparent 50%),
          linear-gradient(to right, transparent, transparent);
        background-position:
          calc(100% - 18px) 50%,
          calc(100% - 12px) 50%,
          100% 0;
        background-size:6px 6px, 6px 6px, 2.5em 2.5em;
        background-repeat:no-repeat;
      }
      .select:focus{ border-color:var(--blue); background:#fff; box-shadow: var(--ring) }
      .select:disabled{ opacity:.6; cursor:not-allowed }

      .actions{ display:flex; align-items:center; gap:8px; flex-wrap:wrap }

      @media (max-width: 720px){
        .grid{ grid-template-columns: 1fr; }
        .identity{ align-items:flex-start }
      }
    `}</style>
  );
}
