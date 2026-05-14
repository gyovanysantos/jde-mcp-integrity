import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BranchFilterSchema, type BranchFilterInput } from "../schemas/tools.js";
import { CHARACTER_LIMIT } from "../constants.js";
import type { IntegritySummaryData, IntegrityResult } from "../types/integrity.js";

import { fetchNoPrimaryLocationData } from "./no-primary-location.js";
import { fetchGlClassMismatchData } from "./gl-class-mismatch.js";
import { fetchItemNumberDisconnectData } from "./item-number-disconnect.js";
import { fetchNegativeQohData } from "./negative-qoh.js";
import { fetchMissingCostData } from "./missing-cost.js";

// ──────────────────────────────────────────────────────────────
// MCP Tool Registration
// ──────────────────────────────────────────────────────────────

export function registerIntegritySummary(server: McpServer): void {
  server.registerTool(
    "jde_integrity_summary",
    {
      title: "Inventory Integrity Summary",
      description: `Runs all 5 inventory integrity checks in parallel and returns a count for each issue type. This is the best starting point — call this first to see the overall health, then drill into specific checks for details.

The 5 checks:
  1. Items without primary location (putaway/picking failures)
  2. GL class mismatches (wrong GL postings)
  3. Item number disconnects (search/integration failures)
  4. Negative QOH (bad adjustments/missing receipts)
  5. Missing cost records (pricing/valuation failures)

Args:
  - branch (string, optional): JDE branch/plant code. If omitted, checks all branches.

Returns:
  JSON with { success, count: 1, data: [{ no_primary_location, gl_class_mismatches, item_number_disconnects, negative_qoh, missing_cost, checked_at }], checked_at }`,
      inputSchema: BranchFilterSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params: BranchFilterInput) => {
      try {
        // Run all 5 checks in parallel for speed
        const [noPrimary, glMismatch, itemDisconnect, negativeQoh, missingCost] =
          await Promise.all([
            fetchNoPrimaryLocationData(params.branch),
            fetchGlClassMismatchData(params.branch),
            fetchItemNumberDisconnectData(),  // no branch filter
            fetchNegativeQohData(params.branch),
            fetchMissingCostData(params.branch),
          ]);

        const summary: IntegritySummaryData = {
          no_primary_location: noPrimary.length,
          gl_class_mismatches: glMismatch.length,
          item_number_disconnects: itemDisconnect.length,
          negative_qoh: negativeQoh.length,
          missing_cost: missingCost.length,
          checked_at: new Date().toISOString(),
        };

        const result: IntegrityResult<IntegritySummaryData> = {
          success: true,
          count: 1,
          data: [summary],
          checked_at: summary.checked_at,
        };

        const text = JSON.stringify(result, null, 2).slice(0, CHARACTER_LIMIT);
        return { content: [{ type: "text" as const, text }] };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        const result: IntegrityResult<IntegritySummaryData> = {
          success: false,
          error: `Failed to run integrity summary: ${msg}`,
          checked_at: new Date().toISOString(),
        };
        return {
          isError: true,
          content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
        };
      }
    }
  );
}
