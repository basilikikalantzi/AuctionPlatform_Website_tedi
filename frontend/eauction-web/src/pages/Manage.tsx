import { useEffect, useState } from "react";
import type { AuctionSummary } from "@/api/auctions";
import { listMine, deleteAuction } from "@/api/auctions";
import { toMessage } from "@/api/errorMap";
import CreateAuctionForm from "./CreateAuctionForm";
import BidsModal from "./BidsModal";
import EditAuctionModal from "./EditAuctionModal";

// Response type for paginated auctions
type PageResp = { content: AuctionSummary[]; totalPages: number };

// Helper function to determine if an auction can be edited or deleted
function canMutate(a: AuctionSummary) {
  const now = new Date();
  return now < new Date(a.started) || a.numberOfBids === 0;
}

// Main component for managing auctions
export default function Manage() {
  const [tab, setTab] = useState<"create" | "mine">("create"); // State for active tab
  const [page, setPage] = useState(0); // State for current page in pagination
  const [size] = useState(10); // Number of items per page
  const [data, setData] = useState<PageResp | null>(null); // Auction data
  const [loading, setLoading] = useState(false); // Loading state
  const [err, setErr] = useState<string | null>(null); // Error message

  const [bidsFor, setBidsFor] = useState<number | null>(null); // State for showing bids modal
  const [editFor, setEditFor] = useState<number | null>(null); // State for showing edit modal

  // Function to load user's auctions
  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const d = await listMine(page, size);
      setData(d);
      if (d.totalPages > 0 && page > d.totalPages - 1) setPage(d.totalPages - 1);
    } catch (e: unknown) {
      setErr(toMessage(e));
    } finally {
      setLoading(false);
    }
  }

  // Effect to load data when tab, page, or size changes
  useEffect(() => {
    if (tab === "mine") load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, page, size]);

  return (
    <main className="p-4 sm:p-6 max-w-screen-2xl mx-auto relative">
      {/* Background layer for styling */}
      {tab === "mine" && <div className="bg-layer" aria-hidden />}

      {/* Tabs for switching between "New Auction" and "My Auctions" */}
      <header className="center-head">
        <div className="head-actions">
          <button
            type="button"
            className={`tab-btn ${tab === "create" ? "active" : ""}`}
            onClick={() => setTab("create")}
            aria-pressed={tab === "create"}
          >
            New Auction
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === "mine" ? "active" : ""}`}
            onClick={() => setTab("mine")}
            aria-pressed={tab === "mine"}
          >
            My Auctions
          </button>
        </div>
      </header>

      {/* Create Auction Form */}
      {tab === "create" && (
        <div className="rounded-2xl border border-white/10 p-4 sm:p-6 bg-white/5">
          <CreateAuctionForm
            onCreated={() => {
              setTab("mine");
              load();
            }}
          />
        </div>
      )}

      {/* List of User's Auctions */}
      {tab === "mine" && (
        <div className="relative z-10">
          {/* Display error message if any */}
          {err && (
            <div className="mb-3 bg-red-500/10 text-red-300 border border-red-500/30 px-3 py-2 rounded-xl">
              {err}
            </div>
          )}

          {/* Show loading skeletons while data is being fetched */}
          {loading ? (
            <div className="grid gap-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-14 rounded-xl bg-white/10 animate-pulse" />
              ))}
            </div>
          ) : !data ? null : data.content.length === 0 ? (
            // Message when no auctions are available
            <div className="text-center p-8 rounded-3xl border border-white/30 bg-white/85 backdrop-blur-md text-slate-800">
              <div className="text-lg font-semibold mb-1">You have no auctions yet.</div>
              <div className="text-sm text-slate-600">Create your first one from the “New Auction” tab.</div>
            </div>
          ) : (
            <section className="rounded-3xl border border-white/30 bg-white/85 backdrop-blur-md p-3 sm:p-4 overflow-hidden">
              {/* Table header for auctions */}
              <div className="hidden md:grid table-grid gap-3 px-4 py-2 rounded-2xl bg-white/70 text-slate-600 text-sm font-medium mb-3 shadow-sm">
                <div>Title</div>
                <div>Start</div>
                <div>End</div>
                <div>Current</div>
                <div># Bids</div>
                <div>Categories</div>
                <div className="text-right pr-2">Actions</div>
              </div>

              {/* Auction rows */}
              <div className="space-y-3">
                {data.content.map((a) => {
                  const editable = canMutate(a);
                  return (
                    <article key={a.id} className="auction-card">
                      <div className="table-grid gap-3 items-center px-1">
                        <div className="font-semibold text-slate-900 truncate">
                          {a.title}
                          <div className="md:hidden text-xs text-slate-500 mt-1">
                            {a.categories.join(", ") || "—"}
                          </div>
                        </div>

                        <div className="text-slate-700 whitespace-nowrap">
                          {new Date(a.started).toLocaleDateString()}
                        </div>
                        <div className="text-slate-700 whitespace-nowrap">
                          {new Date(a.ends).toLocaleDateString()}
                        </div>
                        <div className="text-slate-900 whitespace-nowrap">
                          {a.currentPrice.toLocaleString()} €
                        </div>

                        <div>
                          <span className="badge">{a.numberOfBids}</span>
                        </div>

                        <div className="hidden md:block text-slate-700 truncate">
                          {a.categories.join(", ") || "—"}
                        </div>

                        {/* Action buttons for each auction */}
                        <div className="actions-cell">
                          <div className="btn-group">
                            <button className="btn btn--ghost" onClick={() => setBidsFor(a.id)}>
                              Bids
                            </button>
                            <button
                              disabled={!editable}
                              title={
                                editable
                                  ? "Edit auction"
                                  : "Allowed only before the start or if there are no bids."
                              }
                              className={`btn ${editable ? "btn--green" : "btn--disabled"}`}
                              onClick={() => editable && setEditFor(a.id)}
                            >
                              Edit
                            </button>
                            <button
                              disabled={!editable}
                              title={
                                editable
                                  ? "Delete auction"
                                  : "Allowed only before the start or if there are no bids."
                              }
                              className={`btn ${editable ? "btn--red" : "btn--disabled"}`}
                              onClick={async () => {
                                if (!editable) return;
                                if (!window.confirm("Are you sure you want to delete?")) return;
                                try {
                                  await deleteAuction(a.id);
                                  load();
                                } catch (e: unknown) {
                                  alert(toMessage(e));
                                }
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Pagination controls */}
              {data.totalPages > 1 && (
                <div className="mt-4 flex gap-2 items-center justify-center">
                  <button
                    disabled={page <= 0}
                    className="btn btn--ghost"
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    Previous
                  </button>
                  <span className="text-sm text-slate-600">
                    Page {Math.min(page + 1, data.totalPages)} / {data.totalPages}
                  </span>
                  <button
                    disabled={page >= data.totalPages - 1}
                    className="btn btn--ghost"
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Modals for bids and editing auctions */}
      {(bidsFor !== null || editFor !== null) && (
        <div className="modal-layer">
          {bidsFor !== null && <BidsModal auctionId={bidsFor} onClose={() => setBidsFor(null)} />}
          {editFor !== null && (
            <EditAuctionModal
              auctionId={editFor}
              open={true}
              onClose={(updated) => {
                setEditFor(null);
                if (updated) load();
              }}
            />
          )}
        </div>
      )}

      {/* Inline styles for the component */}
      <style>{`
        .center-head{
          position:relative; z-index:2; text-align:center;
          padding:0 16px 6px !important;
          margin-top: 14px; margin-bottom: 12px;
        }
        .head-actions{ display:flex; gap:10px; justify-content:center }
        .tab-btn{
          border:1px solid #dbeafe; background:#fff; color:#1e40af; padding:10px 16px;
          border-radius:999px; font-weight:700; text-decoration:none;
          transition: background .15s ease, box-shadow .15s ease, color .15s ease;
        }
        .tab-btn.active{
          background:linear-gradient(180deg,#2b6bed,#1f54d8); color:#fff; border-color:transparent;
          box-shadow:0 8px 22px rgba(37,99,235,.35)
        }

        .bg-layer{
          position:fixed; inset:0; z-index:0;
          background:
            radial-gradient(2000px 1200px at 8% -12%, #e6e9ff 0%, transparent 68%),
            radial-gradient(2200px 1400px at 110% -8%, #e0f2fe 0%, transparent 70%),
            #0f172a;
        }
        .bg-layer::after{
          content:""; position:absolute; inset:-20% -10%;
          background:
            radial-gradient(52% 60% at 32% 55%, rgba(37,99,235,.42), transparent 66%),
            radial-gradient(46% 54% at 67% 42%, rgba(124,58,237,.36), transparent 68%),
            radial-gradient(58% 68% at 50% 80%, rgba(34,197,94,.30), transparent 76%);
          filter: blur(26px);
        }

        .auction-card{
          background: linear-gradient(180deg,#ffffff 0%, #ffffffb8 100%);
          border: 1px solid rgba(15,23,42,.08);
          border-radius: 16px;
          padding: 12px 14px;
          box-shadow: 0 6px 20px rgba(2,6,23,.06);
          transition: transform .12s ease, box-shadow .12s ease, background .2s ease;
        }
        .auction-card:hover{
          transform: translateY(-1px);
          box-shadow: 0 10px 26px rgba(2,6,23,.10);
          background: #ffffff;
        }

        .badge{
          display:inline-flex; align-items:center; justify-content:center;
          min-width:26px; height:26px; padding:0 8px; border-radius:999px;
          background: rgba(37,99,235,.12); color:#1d4ed8; font-weight:700; font-size:12px;
          border:1px solid rgba(37,99,235,.22);
        }

        /* ---------- GRID ---------- */
        .table-grid{
          display:grid;
          grid-template-columns:
            minmax(180px, 1.25fr)
            minmax(90px, 0.8fr)
            minmax(90px, 0.8fr)
            minmax(90px, 0.8fr)
            minmax(64px, 0.6fr)
            minmax(160px, 1fr)
            minmax(200px, 1.1fr);
        }

        .actions-cell{
          display:flex; align-items:center; justify-content:flex-end;
          min-width:0; padding-right: 8px;
        }
        .btn-group{
          display:inline-flex; gap:8px; align-items:center;
          padding:0;
          background: transparent;
          border: none;
          border-radius: 0;
          max-width:100%;
          flex-wrap:wrap;
          justify-content:flex-end;
        }

        .btn{
          height:34px; padding:0 12px;
          border-radius:10px; font-weight:600; font-size:14px;
          display:inline-flex; align-items:center; justify-content:center;
          transition: background .15s ease, color .15s ease, border-color .15s ease;
          cursor:pointer; user-select:none;
        }
        .btn--ghost{ background:#fff; color:#0f172a; border:1px solid #e5e7eb; }
        .btn--ghost:hover{ background:#f8fafc; }
        .btn--green{ background:#ecfdf5; color:#047857; border:1px solid #86efac; }
        .btn--green:hover{ background:#d1fae5; }
        .btn--red{ background:#fef2f2; color:#b91c1c; border:1px solid #fecaca; }
        .btn--red:hover{ background:#fee2e2; }
        .btn--disabled{ background:#eef2f7; color:#94a3b8; border:1px solid #e5e7eb; cursor:not-allowed; }

        /* Modal layer: always on top */
        .modal-layer{
          position: fixed;
          inset: 0;
          z-index: 9999;
        }
      `}</style>
    </main>
  );
}
