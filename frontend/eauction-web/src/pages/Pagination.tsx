// src/components/Pagination.tsx
import React from "react";

type Props = {
  /** 0-based current page from state */
  page: number;
  /** total pages from server */
  totalPages: number;
  /** called with 0-based target page */
  onPageChange: (nextPage: number) => void;
  /** size of numbered block (default 5 like your spec) */
  blockSize?: number;
  /** show jump-to-first/last arrows (default true) */
  showEdgeJumps?: boolean;
  /** optional className for container */
  className?: string;
};

export default function Pagination({
  page,
  totalPages,
  onPageChange,
  blockSize = 5,
  showEdgeJumps = true,
  className = "",
}: Props) {
  const total = Math.max(0, totalPages | 0);
  if (total <= 1) return null;

  // normalize current (1-based for display)
  const current = Math.min(Math.max(1, page + 1), total);

  // compute sliding block like: 1..5, then 5..9, etc.
  const blockStart = Math.floor((current - 1) / blockSize) * blockSize + 1;
  const blockEnd = Math.min(blockStart + blockSize - 1, total);

  const nums: number[] = [];
  for (let i = blockStart; i <= blockEnd; i++) nums.push(i);

  const go = (d1Based: number) => onPageChange(d1Based - 1);

  const btn = (label: React.ReactNode, disabled: boolean, onClick: () => void, key?: React.Key) => (
    <button
      key={key ?? String(label)}
      disabled={disabled}
      className="border border-white/10 rounded-xl px-3 py-2 text-sm disabled:opacity-40 hover:bg-white/10 transition"
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <nav
      className={`mt-6 flex flex-wrap items-center gap-2 justify-center ${className}`}
      aria-label= "Pagination"
      >
      {showEdgeJumps && btn("« First", current <= 1, () => go(1))}
      {btn("‹ Back", current <= 1, () => go(current - 1))}

      {/* number block */}
      {nums.map((n) =>
        <button
          key={n}
          onClick={() => go(n)}
          className={
            "rounded-xl px-3 py-2 text-sm transition " +
            (n === current
              ? "bg-white/20 border border-white/10"
              : "border border-white/10 hover:bg-white/10")
          }
          aria-current={n === current ? "page" : undefined}
        >
          {n}
        </button>
      )}

      {/* trailing ... Last */}
      {blockEnd < total && (
        <>
          <span className="px-1 select-none">…</span>
          <button
            onClick={() => go(total)}
            className="rounded-xl px-3 py-2 text-sm border border-white/10 hover:bg-white/10 transition"
            aria-label="Last Page"
          >
            {total}
          </button>
        </>
      )}

      {btn("Next›", current >= total, () => go(current + 1))}
      {showEdgeJumps && btn("Last»", current >= total, () => go(total))}
    </nav>
  );
}
