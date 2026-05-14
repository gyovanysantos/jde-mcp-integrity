import { z } from "zod";

// ──────────────────────────────────────────────────────────────
// Input Schemas — Zod schemas for MCP tool inputs
// ──────────────────────────────────────────────────────────────

/**
 * Most integrity tools accept an optional branch filter.
 * If omitted, the check runs across all branches.
 */
export const BranchFilterSchema = z.object({
  branch: z
    .string()
    .optional()
    .describe("JDE branch/plant code (e.g. '30', '001'). If omitted, checks all branches."),
}).strict();

export type BranchFilterInput = z.infer<typeof BranchFilterSchema>;

/**
 * Negative QOH check supports an optional threshold in addition to branch.
 * Default threshold is 0 — finds any negative quantity.
 */
export const NegativeQohSchema = z.object({
  branch: z
    .string()
    .optional()
    .describe("JDE branch/plant code. If omitted, checks all branches."),
  threshold: z
    .number()
    .default(0)
    .describe("QOH threshold — returns items with quantity below this value (default: 0)."),
}).strict();

export type NegativeQohInput = z.infer<typeof NegativeQohSchema>;
