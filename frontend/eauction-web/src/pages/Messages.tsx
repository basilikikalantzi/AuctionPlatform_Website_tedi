import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  inbox,
  sent,
  readMessage,
  removeMessage,
  compose,
  type MsgRow,
  type MsgDetail,
} from "@/api/messages";

type Box = "inbox" | "sent";

// Safe timestamp formatter that doesn't change MsgRow type
function formatWhen(row: MsgRow) {
  const anyRow = row as any;
  const ts = anyRow?.sentAt ?? anyRow?.createdAt ?? anyRow?.time ?? null;
  try {
    return ts ? new Date(ts).toLocaleString() : "";
  } catch {
    return "";
  }
}

// Initials helper for tiny avatars
function initials(name?: string) {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  const one = parts[0]?.[0]?.toUpperCase() ?? "";
  const two = parts[1]?.[0]?.toUpperCase() ?? "";
  return (one + two || one || "U");
}

export default function Messages() {
  const [box, setBox] = useState<Box>("inbox");
  const [rows, setRows] = useState<MsgRow[]>([]);
  const [selected, setSelected] = useState<MsgDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // compose state
  const [showCompose, setShowCompose] = useState(false);
  const [toUsername, setToUsername] = useState(""); // username (not id)
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [composeError, setComposeError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const location = useLocation();

  // Pre-fill from query (?toUser=john&subject=...&body=...)
  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    const qToUser = qs.get("toUser");
    const qSubject = qs.get("subject");
    const qBody = qs.get("body");
    if (qToUser || qSubject || qBody) {
      setToUsername(qToUser ?? "");
      setSubject(qSubject ?? "");
      setBody(qBody ?? "");
      setShowCompose(true);
    }
  }, [location.search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = box === "inbox" ? await inbox() : await sent();
      setRows(page.content);
      setSelected(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Load failed.");
    } finally {
      setLoading(false);
    }
  }, [box]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openMessage(id: number) {
    try {
      const m = await readMessage(id);
      setSelected(m);
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, read: true } : r)));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Read failed.");
    }
  }

  async function del(id: number) {
    try {
      await removeMessage(id, box);
      setRows((prev) => prev.filter((r) => r.id !== id));
      if (selected?.id === id) setSelected(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Delete failed.");
    }
  }

  // If there is a selected message → reply to the right person
  function receiverIdFromSelected(): number | null {
    if (!selected) return null;
    return box === "inbox" ? selected.senderId : selected.receiverId;
  }

  async function doSend() {
    setComposeError(null);

    const selectedReceiverId = receiverIdFromSelected();
    const receiverUsername = selectedReceiverId == null ? toUsername.trim() : undefined;

    if (selectedReceiverId == null && !receiverUsername) {
      setComposeError("Enter recipient username or open a reply from a message.");
      return;
    }
    if (!subject.trim()) {
      setComposeError("Enter a subject.");
      return;
    }
    if (!body.trim()) {
      setComposeError("Enter a message body.");
      return;
    }

    try {
      setSending(true);
      await compose({
        auctionId: null,
        receiverId: selectedReceiverId ?? undefined,
        receiverUsername, // server resolves this to id
        subject: subject.trim(),
        body: body.trim(),
      });

      // reset
      setShowCompose(false);
      setToUsername("");
      setSubject("");
      setBody("");
      setBox("sent");
      await load();
    } catch (e: unknown) {
      setComposeError(e instanceof Error ? e.message : "Send failed.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="page-shell">
      <div className="panel panel-messages">
        {/* Header / Toolbar */}
        <header className="panel-header">
          <div className="headings">
            <h1 className="title">Messages</h1>
            <p className="subtitle">Inbox and sent messages, with quick replies</p>
          </div>
          <div className="toolbar">
            <div className="segmented" role="tablist" aria-label="Mailbox">
              <button
                className={`seg ${box === "inbox" ? "active" : ""}`}
                onClick={() => setBox("inbox")}
                role="tab"
                aria-selected={box === "inbox"}
              >
                Inbox
              </button>
              <button
                className={`seg ${box === "sent" ? "active" : ""}`}
                onClick={() => setBox("sent")}
                role="tab"
                aria-selected={box === "sent"}
              >
                Sent
              </button>
            </div>
            <button
              className="btn"
              onClick={() => {
                setShowCompose(true);
                setComposeError(null);
              }}
            >
              New message
            </button>
          </div>
        </header>

        {/* Alerts */}
        {error && <div role="alert" className="alert error">{error}</div>}

        {/* Body */}
        <div className="layout">
          {/* List */}
          <aside className="card list" aria-label={`${box} messages`}>
            {loading && <div className="muted p">Loading…</div>}
            {!loading && rows.length === 0 && (
              <div className="muted p">No messages.</div>
            )}
            <ul className="list-ul">
              {rows.map((r) => {
                const name = r.otherUsername;
                const when = formatWhen(r);
                const isSelected = selected?.id === (r as any).id;
                return (
                  <li
                    key={r.id}
                    className={`row ${r.read ? "" : "unread"} ${isSelected ? "selected" : ""}`}
                    onClick={() => void openMessage(r.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && openMessage(r.id)}
                    aria-current={isSelected}
                  >
                    <div className="row-top">
                      <div className="peer">
                        <div className={`avatar ${r.read ? "" : "accent"}`} aria-hidden>
                          {initials(name)}
                        </div>
                        <span className="name">
                          {box === "inbox" ? name : `→ ${name}`}
                        </span>
                        {!r.read && <span className="dot" aria-label="unread" />}
                      </div>
                      {when && <span className="time">{when}</span>}
                    </div>
                    <div className="subject-line">
                      <span className="subject">{r.subject}</span>
                      <span className="pill">{box === "inbox" ? "Inbox" : "Sent"}</span>
                    </div>
                    <div className="preview">{r.bodyPreview}</div>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* Content */}
          <main className="card content" aria-live="polite">
            {selected ? (
              <>
                <div className="meta">
                  <div className="pair">
                    <span className="label">From</span>
                    <span className="value">
                      <b>{selected.senderUsername}</b>
                    </span>
                  </div>
                  <div className="pair">
                    <span className="label">To</span>
                    <span className="value">
                      <b>{selected.receiverUsername}</b>
                    </span>
                  </div>
                  <div className="pair when">
                    <span className="label">Date</span>
                    <span className="value">
                      {new Date((selected as any).sentAt ?? (selected as any).createdAt ?? Date.now()).toLocaleString()}
                    </span>
                  </div>
                </div>

                <h2 className="subject-lg">{selected.subject}</h2>
                <pre className="body-text">{selected.body}</pre>

                <div className="actions">
                  <button
                    className="btn outline"
                    onClick={() => setShowCompose(true)}
                  >
                    Reply
                  </button>
                  <button
                    className="btn danger"
                    onClick={() => void del(selected.id)}
                  >
                    Delete
                  </button>
                </div>
              </>
            ) : (
              <div className="placeholder">Select a message</div>
            )}
          </main>
        </div>
      </div>

      {/* Compose modal */}
      {showCompose && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Compose new message">
          <div className="modal-card">
            <h3 className="modal-title">New message</h3>

            <div className="fields">
              {/* If not replying to a selected message, ask for username */}
              {!selected && (
                <div className="field">
                  <label>Recipient (username)</label>
                  <input
                    placeholder="e.g. maria"
                    className="input"
                    value={toUsername}
                    onChange={(e) => setToUsername(e.target.value)}
                  />
                </div>
              )}
              <div className="field">
                <label>Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject"
                  className="input"
                />
              </div>
              <div className="field">
                <label>Message</label>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Type your message…"
                  rows={8}
                  className="textarea"
                />
              </div>
              {composeError && (
                <div className="alert error small">{composeError}</div>
              )}
            </div>

            <div className="modal-actions">
              <button
                className="btn outline"
                onClick={() => {
                  setShowCompose(false);
                  setComposeError(null);
                }}
                disabled={sending}
              >
                Cancel
              </button>
              <button
                className="btn"
                onClick={() => void doSend()}
                disabled={sending}
              >
                {sending ? "Sending…" : "Send"}
              </button>
            </div>

            <p className="hint">
              *If you have a message open, sending will reply to that conversation. Otherwise, enter the recipient’s <b>username</b>.
            </p>
          </div>
        </div>
      )}

      <StyleBlock />
    </div>
  );
}

/** Same visual system as the Login/User pages, with richer list & detail styling */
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

        --blue:#2563eb;
        --violet:#7c3aed;
        --green:#22c55e;
        --danger:#ef4444;

        --ring: 0 10px 25px rgba(37,99,235,.25);
        --border:#e5e7eb;
        --panel-shadow: 0 16px 56px rgba(2,6,23,.14);
        --card-shadow: 0 10px 26px rgba(2,6,23,.06);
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
        width:min(1160px, 96vw);
        background:var(--card);
        border-radius:28px;
        box-shadow: var(--panel-shadow);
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
      .panel-messages{ padding:24px }

      .panel-header{
        display:flex; align-items:center; justify-content:space-between; gap:16px; position:relative; z-index:1;
      }
      .headings .title{ margin:0; font-size:24px; font-weight:800; color:var(--text) }
      .headings .subtitle{ margin:4px 0 0; color:#64748b; font-size:14px }

      .toolbar{ display:flex; gap:10px; flex-wrap:wrap }
      .segmented{
        display:inline-flex; background:#f1f5f9; border:1px solid #e2e8f0; border-radius:12px; padding:3px;
      }
      .seg{
        min-width:96px; padding:8px 12px; border:none; background:transparent; border-radius:9px; cursor:pointer;
        color:#334155; font-weight:700;
      }
      .seg.active{ background:#fff; color:#0f172a; box-shadow: var(--card-shadow) }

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
        background:#fff; color:#334155; border:1px solid #cbd5e1; box-shadow:none;
      }
      .btn.danger{
        background:#ef4444; box-shadow:0 14px 30px rgba(239,68,68,.35);
      }

      .alert{ border-radius:12px; padding:10px 12px; font-size:14px; margin:6px 0 2px }
      .alert.error{ background:#fee2e2; border:1px solid #fecaca; color:#991b1b }
      .alert.small{ font-size:13px; padding:8px 10px }

      .layout{
        display:grid; grid-template-columns: 380px 1fr; gap:16px;
      }
      @media (max-width: 980px){ .layout{ grid-template-columns: 1fr } }

      .card{
        background:var(--card);
        border-radius:18px;
        border:1px solid rgba(2,6,23,.06);
        box-shadow: var(--card-shadow);
        padding:0;
        position:relative; z-index:1;
      }

      /* List */
      .list{ overflow:hidden }
      .list .p{ padding:14px }
      .list-ul{ list-style:none; margin:0; padding:0; max-height:66vh; overflow:auto }
      .row{
        padding:12px 14px; border-bottom:1px solid #eef2f7; cursor:pointer; background:#fff;
        transition: background .15s, box-shadow .15s, transform .03s;
      }
      .row:hover{ background:#f8fafc }
      .row.selected{ background:#f1f5ff; box-shadow: inset 0 0 0 1px #c7d2fe }
      .row.unread .subject{ font-weight:800; color:#0f172a }
      .row-top{
        display:flex; justify-content:space-between; gap:10px; color:#64748b; font-size:12px; margin-bottom:6px; align-items:center;
      }
      .peer{ display:flex; align-items:center; gap:8px }
      .avatar{
        width:26px; height:26px; border-radius:50%;
        background:#e2e8f0; display:grid; place-items:center; font-weight:800; color:#334155; font-size:12px;
      }
      .avatar.accent{ background:#e0e7ff; color:#1e3a8a }
      .dot{
        width:8px; height:8px; border-radius:999px; background:#2563eb; display:inline-block;
        box-shadow:0 0 0 3px rgba(37,99,235,.12);
      }
      .time{ white-space:nowrap }

      .subject-line{ display:flex; align-items:center; gap:8px; justify-content:space-between }
      .subject{ color:#0f172a; font-weight:700; font-size:14px; margin-bottom:4px; flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
      .pill{
        flex:0 0 auto; font-size:11px; font-weight:800; letter-spacing:.02em;
        padding:2px 8px; border-radius:999px; background:#eef2ff; color:#1e3a8a; border:1px solid #c7d2fe;
      }
      .preview{
        color:#64748b; font-size:13px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;
        overflow:hidden; min-height:1.3em;
      }

      /* Content */
      .content{ padding:16px; min-height:360px; display:flex; flex-direction:column }
      .meta{
        display:flex; gap:18px; color:#64748b; font-size:13px; margin:4px 0 8px; flex-wrap:wrap;
        border-bottom:1px solid #e5e7eb; padding-bottom:10px;
      }
      .pair{ display:flex; gap:6px; align-items:center }
      .pair .label{ color:#334155; font-weight:700 }
      .pair.when .label{ color:#475569 }
      .pair .value b{ color:#0f172a }

      .subject-lg{ margin:8px 0 12px; font-size:20px; font-weight:800; color:#0f172a }
      .body-text{
        white-space:pre-wrap; color:#0f172a; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial;
        margin:0; line-height:1.5; padding:10px 12px; background:#f8fafc; border:1px solid #e5e7eb; border-radius:12px;
      }
      .actions{ margin-top:16px; display:flex; gap:10px; flex-wrap:wrap }

      .muted{ color:#64748b }
      .placeholder{ color:#64748b; display:grid; place-items:center; height:100% }

      /* Modal */
      .modal{
        position:fixed; inset:0; background:rgba(0,0,0,.6);
        display:flex; align-items:center; justify-content:center; z-index:50;
        padding:16px;
      }
      .modal-card{
        width:min(720px,95vw); background:#fff; color:#0f172a; border-radius:20px;
        padding:18px 16px 14px; box-shadow:0 24px 80px rgba(2,6,23,.35);
      }
      .modal-title{ font-size:18px; font-weight:800; margin:0 0 10px }
      .fields{ display:grid; gap:12px }
      .field label{ display:block; font-weight:700; font-size:14px; color:#334155; margin:0 0 6px }
      .input,.textarea{
        width:100%; border:1px solid var(--border); background:#f9fafb; color:#0f172a;
        padding:10px 12px; border-radius:12px; outline:none;
        transition: box-shadow .2s, border-color .2s, background .2s;
      }
      .textarea{ resize:vertical }
      .input:focus,.textarea:focus{ border-color:var(--blue); background:#fff; box-shadow: var(--ring) }

      .modal-actions{ margin-top:10px; display:flex; gap:10px; justify-content:flex-end }
      .hint{ margin-top:8px; color:#64748b; font-size:12px }
    `}</style>
  );
}
