import { useEffect, useState } from "react";
import type { BidView } from "@/api/auctions";
import { listBids } from "@/api/auctions";
import { toMessage } from "@/api/errorMap";

// BidsModal component props:
// - auctionId: The ID of the auction whose bids are displayed.
// - onClose: Callback function to close the modal.
export default function BidsModal({
  auctionId,
  onClose,
}: {
  auctionId: number;
  onClose: () => void;
}) {
// State to store the list of bids fetched from the API.
  const [bids, setBids] = useState<BidView[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
// Load bids when auctionId changes
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        setErr(null);
        const data = await listBids(auctionId);
        if (!alive) return;
        setBids(data);
      } catch (e: unknown) {
        if (!alive) return;
        setErr(toMessage(e) || "Failed to load bids.");
        setBids([]);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [auctionId]);
  
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center edit-overlay-login"
      role="dialog"
      aria-modal="true"
      aria-label="Bids"
    >
      <div className="w-[min(900px,94vw)] max-h-[90vh] overflow-auto rounded-2xl edit-panel-solid text-slate-900 shadow-2xl p-4 sm:p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xl font-semibold">
            Bids {bids && bids.length ? <span className="text-slate-500 text-base">({bids.length})</span> : null}
          </h3>
        <button type="button" className="btn btn-close" onClick={onClose}>
            Close
          </button>
        </div>

        {/* Body */}
        {loading ? (
          <div className="h-40 rounded-xl bg-black/5 animate-pulse" />
        ) : err ? (
          <div className="bg-red-50 text-red-700 border border-red-200 px-3 py-2 rounded-xl">{err}</div>
        ) : !bids || bids.length === 0 ? (
          <div className="text-center p-8 rounded-2xl border border-slate-200 bg-white/70">
            <div className="text-lg font-semibold mb-1">No bids yet.</div>
            <div className="text-sm text-slate-600">New bids will appear here, newest first.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-600 bg-white/70">
                  <th className="py-2 px-2 font-medium">#</th>
                  <th className="py-2 px-2 font-medium">User</th>
                  <th className="py-2 px-2 font-medium">Amount</th>
                  <th className="py-2 px-2 font-medium whitespace-nowrap">Time</th>
                </tr>
              </thead>
              <tbody>
                {bids
                  .slice()
                  .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
                  .map((b, i) => (
                    <tr key={b.id} className="border-t border-slate-200 hover:bg-white">
                      <td className="py-2 px-2">{i + 1}</td>
                      <td className="py-2 px-2">{b.bidderUsername ?? `#${b.bidderId}`}</td>
                      <td className="py-2 px-2 font-semibold">
                        {Number(b.amount).toLocaleString()} €
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        {new Date(b.time).toLocaleString()}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {/* Styles */}
      <style>{`
        .edit-overlay-login{
          background:
            radial-gradient(1600px 1100px at 8% -10%, rgba(230,233,255,0.75) 0%, rgba(230,233,255,0) 68%),
            radial-gradient(1800px 1200px at 110% -8%, rgba(224,242,254,0.75) 0%, rgba(224,242,254,0) 70%),
            rgba(15,23,42,0.18);
          backdrop-filter: blur(3px) saturate(112%);
        }
        .edit-panel-solid{
          background:
            radial-gradient(1200px 900px at 12% -8%, #ede9fe 0%, rgba(237,233,254,0) 62%),
            radial-gradient(1400px 1000px at 110% -6%, #dbeafe 0%, rgba(219,234,254,0) 66%),
            linear-gradient(180deg, #eef2ff 0%, #eaf4ff 44%, #f2fbf7 100%);
          border: 1px solid rgba(15,23,42,0.08);
          border-radius: 24px;
          box-shadow: 0 16px 56px rgba(2,6,23,0.14);
        }
        .btn{
          appearance:none; cursor:pointer; height:40px; padding:0 16px; border-radius:12px;
          font-weight:700; font-size:14px; display:inline-flex; align-items:center; justify-content:center;
          transition:background .15s ease, filter .15s ease, box-shadow .15s ease, transform .05s ease, opacity .15s ease;
          user-select:none;
        }
        .btn-close{
          background:#0f172a; color:#ffffff; border:1px solid rgba(255,255,255,.14);
          box-shadow:0 10px 24px rgba(2,6,23,.25); height:36px; padding:0 12px; border-radius:10px;
        }
        .btn-close:hover{ background:#111827; }
        .btn-close:active{ transform:translateY(.5px); }
        .btn-close:focus{ outline:none; box-shadow:0 0 0 3px rgba(37,99,235,.35); }
        table thead tr{ border-bottom: 1px solid rgba(15,23,42,0.08); }
        tbody tr:hover{ background: rgba(255,255,255,.65); }
      `}</style>
    </div>
  );
}
