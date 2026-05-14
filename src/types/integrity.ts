// ──────────────────────────────────────────────────────────────
// Integrity Tool Response Types
// ──────────────────────────────────────────────────────────────

/**
 * Every integrity tool returns this shape — a success/error union.
 *
 * Success: { success: true, count: N, data: T[], checked_at: ISO string }
 * Error:   { success: false, error: "human-readable message", checked_at: ISO string }
 *
 * This matches the contract in CLAUDE.md. The MCP layer wraps it as:
 *   { content: [{ type: "text", text: JSON.stringify(result) }] }
 */
export type IntegrityResult<T> =
  | { success: true; count: number; data: T[]; checked_at: string }
  | { success: false; error: string; checked_at: string };

// ── Per-tool item shapes ─────────────────────────────────────

/** Check 1: Items in F4102 with no primary location in F41021 */
export interface NoPrimaryLocationItem {
  branch: string;
  item_number: string;
  short_item: number;
}

/** Check 2: Branch GL class (F4102.IBGLPT) differs from location GL class (F41021.LIGLPT) */
export interface GlClassMismatchItem {
  branch: string;
  item_number: string;
  short_item: number;
  branch_gl_class: string;
  location_gl_class: string;
}

/** Check 3: Item number doesn't match across F4101, F4102, F4105 */
export interface ItemNumberDisconnectItem {
  short_item: number;
  master_item: string;
  branch_item: string;
  cost_item: string;
}

/** Check 4: Locations with negative quantity on hand */
export interface NegativeQohItem {
  branch: string;
  item_number: string;
  short_item: number;
  location: string;
  lot: string;
  qoh: number;
}

/** Check 5: Items missing frozen (I) or purchased (P) cost records in F4105 */
export interface MissingCostItem {
  branch: string;
  item_number: string;
  missing_frozen: boolean;
  missing_purchased: boolean;
}

// ── Summary ──────────────────────────────────────────────────

/** Returned by get_integrity_summary — counts from each of the 5 checks */
export interface IntegritySummaryData {
  no_primary_location: number;
  gl_class_mismatches: number;
  item_number_disconnects: number;
  negative_qoh: number;
  missing_cost: number;
  checked_at: string;
}
