export interface ApiErrorPayload {
  status?: number;
  error?: string;
  code?: string;
  message?: string;
  fieldErrors?: Record<string, string>;   // <-- backend validation map
  path?: string;
  timestamp?: string;
}

type HttpErrorLike = {
  response?: { data?: unknown };
  message?: string;
};

// Export helpers so components can reuse them.
export function isApiErrorPayload(x: unknown): x is ApiErrorPayload {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.error === "string" ||
    typeof o.code === "string" ||
    typeof o.message === "string" ||
    typeof o.fieldErrors === "object"
  );
}

/** Extract a normalized ApiErrorPayload from various error shapes (axios, custom, etc.). */
export function extractPayload(err: unknown): ApiErrorPayload {
  const e = err as HttpErrorLike;
  const maybe = e?.response?.data;
  if (isApiErrorPayload(maybe)) return maybe;
  if (isApiErrorPayload(err)) return err as ApiErrorPayload;
  return {};
}

/** Convenience: read field-level validation errors (if any) from the payload. */
export function getFieldErrors(err: unknown): Record<string, string> | undefined {
  return extractPayload(err).fieldErrors;
}

/** Convenience: read top-level code/error identifier (if any). */
export function getCode(err: unknown): string | undefined {
  const p = extractPayload(err);
  return p.error ?? p.code ?? undefined;
}

/**
 * Human-friendly messages per backend error code.
 * Add new codes here to show localized / nicer messages in the UI.
 */
const CODE_MAP: Record<string, string> = {
  // existing…

  // Auctions
  "buyPrice_must_be_>=_firstBid": "Buy Price must be ≥ First Bid.",
  "started_must_be_before_ends": "The start date must be before the end date.",
  "not_owner_or_admin": "You are not the owner of the auction.",
  "cannot_edit_after_start_or_after_first_bid":
    "Editing is not allowed after the auction starts or when there is already a bid.",
};

/**
 * Map any error to a user-facing message.
 * Priority: known code → payload.message → generic fallback.
 */
export function toMessage(err: unknown): string {
  const payload = extractPayload(err);
  const code = String(
    payload.error ??
      payload.code ??
      (err as { message?: string })?.message ??
      "unknown_error"
  );
  return CODE_MAP[code] ?? payload.message ?? "Something went wrong. Please try again.";
}
