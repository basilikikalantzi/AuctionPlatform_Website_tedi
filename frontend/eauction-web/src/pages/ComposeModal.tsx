import { useEffect, useState } from "react";
import { compose } from "@/api/messages";

type Props = {
  open: boolean;
  onClose: () => void;
  auctionId?: number | null;
  // Either pass receiverId…
  receiverId?: number;
  // …or receiverUsername when id isn't available
  receiverUsername?: string;
  // Optional subject override
  defaultSubject?: string;
};

export default function ComposeModal({
  open,
  onClose,
  auctionId,
  receiverId,
  receiverUsername,
  defaultSubject,
}: Props) {
  const computedSubject =
    defaultSubject ??
    `Regarding auction #${auctionId ?? ""}`.trimEnd().replace(/#$/, "");

  const [subject, setSubject] = useState(computedSubject);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [toUser, setToUser] = useState(receiverUsername ?? "");

  // Keep the default subject in sync when props change (do not override user edits while sending)
  useEffect(() => {
    if (!busy && !subject) setSubject(computedSubject);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auctionId, defaultSubject]);

  // Close on ESC
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  async function send() {
    setErr(null);

    const finalReceiverId = receiverId ?? undefined;
    const finalReceiverUsername =
      finalReceiverId == null ? (toUser || receiverUsername || "").trim() : undefined;

    // Basic validation
    if (finalReceiverId == null && !finalReceiverUsername) {
      setErr("Add a recipient (username) or provide receiverId.");
      return;
    }
    if (!subject.trim()) {
      setErr("Enter a subject.");
      return;
    }
    if (!body.trim()) {
      setErr("Enter a message.");
      return;
    }

    try {
      setBusy(true);
      await compose({
        auctionId: auctionId ?? null,
        receiverId: finalReceiverId,
        receiverUsername: finalReceiverUsername,
        subject: subject.trim(),
        body: body.trim(),
      });
      onClose();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Failed to send message.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Compose message"
      onMouseDown={(e) => {
        // Close when clicking on the overlay
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card">
        <h3 className="modal-title">
          New message {receiverUsername ? `to ${receiverUsername}` : ""}
        </h3>

        <div className="fields">
          {/* Show username field when we don't have a numeric receiverId */}
          {receiverId == null && (
            <div className="field">
              <label>Recipient (username)</label>
              <input
                className="input"
                placeholder="e.g. maria"
                value={toUser}
                onChange={(e) => setToUser(e.target.value)}
                disabled={busy}
              />
            </div>
          )}

          <div className="field">
            <label>Subject</label>
            <input
              className="input"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              disabled={busy}
            />
          </div>

          <div className="field">
            <label>Message</label>
            <textarea
              className="textarea"
              rows={8}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Type your message…"
              disabled={busy}
            />
          </div>

          {err && <div className="alert error small">{err}</div>}
        </div>

        <div className="modal-actions">
          <button className="btn outline" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn" onClick={() => void send()} disabled={busy || !body.trim()}>
            {busy ? "Sending…" : "Send"}
          </button>
        </div>

        <p className="hint">
          You can target a recipient via <b>receiverId</b> in props or by typing a <b>username</b>.
        </p>
      </div>

      {/* Lightweight style shim: only needed if the Messages stylesheet isn't on this page */}
      <style>{`
        .modal{position:fixed; inset:0; background:rgba(0,0,0,.6); display:flex; align-items:center; justify-content:center; z-index:50; padding:16px}
        .modal-card{width:min(720px,95vw); background:#fff; color:#0f172a; border-radius:20px; padding:18px 16px 14px; box-shadow:0 24px 80px rgba(2,6,23,.35)}
        .modal-title{font-size:18px; font-weight:800; margin:0 0 10px}
        .fields{display:grid; gap:12px}
        .field label{display:block; font-weight:700; font-size:14px; color:#334155; margin:0 0 6px}
        .input,.textarea{width:100%; border:1px solid #e5e7eb; background:#f9fafb; color:#0f172a; padding:10px 12px; border-radius:12px; outline:none; transition: box-shadow .2s,border-color .2s,background .2s}
        .textarea{resize:vertical}
        .input:focus,.textarea:focus{ border-color:#2563eb; background:#fff; box-shadow: 0 10px 25px rgba(37,99,235,.25) }
        .modal-actions{ margin-top:10px; display:flex; gap:10px; justify-content:flex-end }
        .btn{ display:inline-flex; align-items:center; justify-content:center; height:38px; padding:0 14px; border-radius:12px; background:#2563eb; color:#fff; font-weight:700; border:1px solid transparent; cursor:pointer; box-shadow:0 14px 30px rgba(37,99,235,.35) }
        .btn.outline{ background:#fff; color:#334155; border:1px solid #cbd5e1; box-shadow:none }
        .btn:disabled{ opacity:.75; cursor:not-allowed; box-shadow:none }
        .alert{ border-radius:12px; padding:10px 12px; font-size:14px; margin:6px 0 2px }
        .alert.error{ background:#fee2e2; border:1px solid #fecaca; color:#991b1b }
        .alert.small{ font-size:13px; padding:8px 10px }
        .hint{ margin-top:8px; color:#64748b; font-size:12px }
      `}</style>
    </div>
  );
}
