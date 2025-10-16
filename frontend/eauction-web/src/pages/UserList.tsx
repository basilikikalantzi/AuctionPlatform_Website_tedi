import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getUsers, approve, setRole } from "@/api/admin";
import type { AdminUserRow, Page, Role } from "@/api/admin";
import { useAuth } from "@/app/authStore";
import Pagination from "@/pages/Pagination";

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function downloadWithAuth(url: string, filename: string, token: string) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export default function UserList() {
  const { user, token } = useAuth();
  const nav = useNavigate();

  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(0);
  const [size] = useState(20);
  const [totalPages, setTotalPages] = useState(0);

  const [downloading, setDownloading] = useState<"xml" | "json" | null>(null);

  useEffect(() => {
    if (!user) { nav("/login", { replace: true }); return; }
    if (user.role !== "admin") { nav("/home", { replace: true }); return; }
  }, [user, nav]);

  const load = useCallback(async (p: number) => {
    setLoading(true);
    setError(null);
    try {
      const data: Page<AdminUserRow> = await getUsers(p, size);
      setRows(data.content);
      setTotalPages(data.totalPages);
      setPage(data.number);
    } catch (e: unknown) {
      setError(getErrorMessage(e) ?? "Load error");
    } finally {
      setLoading(false);
    }
  }, [size]);

  useEffect(() => {
    if (user?.role === "admin") { void load(0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function onApprove(u: AdminUserRow, value: boolean) {
    setRows(prev => prev.map(x => x.id === u.id ? { ...x, approved: value } : x));
    try { await approve(u.id, value); }
    catch (e: unknown) {
      setRows(prev => prev.map(x => x.id === u.id ? { ...x, approved: !value } : x));
      setError(getErrorMessage(e) ?? "Approval update error");
    }
  }

  async function onRole(u: AdminUserRow, value: Role) {
    setRows(prev => prev.map(x => x.id === u.id ? { ...x, role: value } : x));
    try { await setRole(u.id, value); }
    catch (e: unknown) {
      setError(getErrorMessage(e) ?? "Role change error");
    }
  }

  async function onExport(kind: "xml" | "json") {
    if (!token) { setError("Session expired — please sign in again."); return; }
    try {
      setDownloading(kind);
      const url = `/api/admin/export/${kind}`;
      const filename = kind === "xml" ? "auctions.xml" : "auctions.json";
      await downloadWithAuth(url, filename, token);
    } catch (e) {
      setError(getErrorMessage(e) ?? "Export error");
    } finally {
      setDownloading(null);
    }
  }

  if (!user || user.role !== "admin") {
    return <div className="page-shell"><div className="card slim"><p>Redirecting…</p></div><StyleBlock/></div>;
  }

  return (
    <div className="page-shell">
      <div className="panel panel-admin">
        {/* Header / Toolbar */}
        <header className="panel-header">
          <div className="headings">
            <h1 className="title">User management</h1>
            <p className="subtitle">View users, roles & account approval</p>
          </div>
          <div className="toolbar">
            <button
              className="btn outline"
              disabled={!token || downloading === "xml"}
              onClick={() => void onExport("xml")}
            >
              {downloading === "xml" ? "Exporting…" : "Export XML"}
            </button>
            <button
              className="btn"
              disabled={!token || downloading === "json"}
              onClick={() => void onExport("json")}
            >
              {downloading === "json" ? "Exporting…" : "Export JSON"}
            </button>
          </div>
        </header>

        {/* Alerts */}
        {error && <div role="alert" className="alert error">{error}</div>}

        {/* Table */}
        <div className="card table-card">
          {loading ? (
            <div className="loader">Loading…</div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th className="center">Approved</th>
                    <th className="center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => {
                    const isAdminRow = u.role === "admin";
                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="usercell">
                            <div className="avatar" aria-hidden>{u.username?.[0]?.toUpperCase?.() ?? "U"}</div>
                            <div className="userbits">
                              <span className="uname">{u.username}</span>
                              <span className="uid">#{u.id}</span>
                            </div>
                          </div>
                        </td>
                        <td className="muted">{u.email ?? "-"}</td>
                        <td>
                          <select
                            className="select"
                            value={u.role}
                            disabled={isAdminRow}
                            onChange={(e) => onRole(u, e.target.value as Role)}
                          >
                            <option value="visitor">visitor</option>
                            <option value="bidder">bidder</option>
                            <option value="seller">seller</option>
                          </select>
                        </td>
                        <td className="center">
                          <span className={`badge ${u.approved ? "ok" : "no"}`}>
                            {u.approved ? "yes" : "no"}
                          </span>
                        </td>
                        <td className="center">
                          <div className="actions">
                            <Link to={`/admin/users/${u.id}`} className="link">View</Link>
                            {isAdminRow ? (
                              <span className="dash">—</span>
                            ) : u.approved ? (
                              <button className="btn tiny outline" onClick={() => onApprove(u, false)}>Unapprove</button>
                            ) : (
                              <button className="btn tiny" onClick={() => onApprove(u, true)}>Approve</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="empty">No users found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        <div className="pagination-wrap">
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={(p) => void load(p)}
          />
        </div>
      </div>

      <StyleBlock/>
    </div>
  );
}

/** Shared look & feel with the Login page (embedded styles & CSS variables) */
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
        --row:#f9fafb;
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
        width:min(1200px, 96vw);
        background:var(--card);
        border-radius:28px;
        box-shadow: 0 16px 56px rgba(2,6,23,.14);
        display:flex; flex-direction:column;
        gap:16px; overflow:hidden; position:relative; z-index:1;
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

      .panel-admin{ padding:24px }
      .panel-header{
        display:flex; align-items:center; justify-content:space-between; gap:16px; position:relative; z-index:1;
      }
      .headings .title{ margin:0; font-size:24px; font-weight:800; color:var(--text) }
      .headings .subtitle{ margin:4px 0 0; color:#64748b; font-size:14px }

      .toolbar{ display:flex; gap:10px }
      .btn{
        display:inline-flex; align-items:center; justify-content:center; height:38px; padding:0 14px;
        border-radius:12px; background:var(--blue); color:#fff; font-weight:700; border:1px solid transparent;
        cursor:pointer; box-shadow:0 14px 30px rgba(37,99,235,.35);
        transition: transform .05s, filter .15s, opacity .2s, background .2s;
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

      .table-card{ padding:0 }
      .table-wrap{ width:100%; overflow:auto; border-radius:18px }
      .tbl{ width:100%; border-collapse:separate; border-spacing:0 }
      .tbl thead th{
        text-align:left; font-weight:700; color:#334155;
        font-size:13px; padding:12px 12px; background:#f1f5f9; border-bottom:1px solid #e2e8f0;
        position:sticky; top:0; z-index:1;
      }
      .tbl tbody td{
        padding:12px; border-bottom:1px solid #eef2f7; vertical-align:middle;
      }
      .tbl tbody tr:nth-child(odd) td{ background: #fff }
      .tbl tbody tr:nth-child(even) td{ background: #fbfdff }

      .center{ text-align:center }
      .muted{ color:#64748b }

      .usercell{ display:flex; align-items:center; gap:10px }
      .avatar{
        width:32px; height:32px; border-radius:50%;
        background:#e2e8f0; display:grid; place-items:center; font-weight:800; color:#334155;
      }
      .userbits{ display:flex; flex-direction:column; line-height:1.1 }
      .uname{ font-weight:700; color:#0f172a }
      .uid{ font-size:12px; color:#94a3b8 }

      .badge{
        display:inline-flex; align-items:center; justify-content:center;
        height:26px; padding:0 10px; border-radius:999px; font-weight:700; font-size:12px;
        border:1px solid transparent;
      }
      .badge.ok{ background:#ecfdf5; color:#065f46; border-color:#a7f3d0 }
      .badge.no{ background:#fef2f2; color:#991b1b; border-color:#fecaca }

      .select{
        width:100%; max-width:160px;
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

      .actions{ display:flex; align-items:center; gap:8px; justify-content:center }
      .link{
        color:var(--blue); text-decoration:none; font-weight:700; font-size:13px;
        padding:6px 8px; border-radius:8px;
      }
      .link:hover{ background:#eef2ff }
      .dash{ color:#94a3b8 }

      .empty{ padding:18px; text-align:center; color:#64748b; background:#fff }

      .pagination-wrap{ padding:10px 6px 2px; display:flex; justify-content:center }
      @media (max-width: 820px){
        .toolbar{ width:100%; justify-content:flex-end; flex-wrap:wrap }
        .select{ max-width:100% }
      }
    `}</style>
  );
}
