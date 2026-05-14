import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BranchFilterSchema, type BranchFilterInput } from "../schemas/tools.js";
import { queryTable } from "../services/ais-client.js";
import { INTEGRITY_MAX_ROWS, CHARACTER_LIMIT } from "../constants.js";
import type { MissingCostItem, IntegrityResult } from "../types/integrity.js";

// ──────────────────────────────────────────────────────────────
// Data Logic — exported so integrity-summary can call it directly
// ──────────────────────────────────────────────────────────────

export async function fetchMissingCostData(
  branch?: string
): Promise<MissingCostItem[]> {
  // Step 1: Query F4102 and F4105 in parallel (no server-side filters)
  const [f4102, f4105] = await Promise.all([
    queryTable({
      tableName: "F4102",
      columns: ["IBMCU", "IBLITM", "IBITM"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
    queryTable({
      tableName: "F4105",
      columns: ["COMCU", "COITM", "COCSIN"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
  ]);

  // Step 2: Build Sets of branch+item keys for each cost type (client-side filter)
  const frozenSet = new Set<string>();
  const purchasedSet = new Set<string>();
  for (const row of f4105.fs_DATABROWSE.data.gridData.rowset) {
    const cocsin = String(row["F4105_COCSIN"] ?? "").trim();
    const comcu = String(row["F4105_COMCU"] ?? "").trim();
    const coitm = String(row["F4105_COITM"] ?? "").trim();
    const key = `${comcu}_${coitm}`;
    if (cocsin === "I") frozenSet.add(key);
    else if (cocsin === "P") purchasedSet.add(key);
  }

  // Step 3: Find F4102 items missing either frozen or purchased cost
  const results: MissingCostItem[] = [];
  for (const row of f4102.fs_DATABROWSE.data.gridData.rowset) {
    const ibmcu = String(row["F4102_IBMCU"] ?? "").trim();
    if (branch && ibmcu !== branch) continue; // client-side branch filter
    const ibitm = String(row["F4102_IBITM"] ?? "").trim();
    const key = `${ibmcu}_${ibitm}`;

    const missingFrozen = !frozenSet.has(key);
    const missingPurchased = !purchasedSet.has(key);

    if (missingFrozen || missingPurchased) {
      results.push({
        branch: ibmcu,
        item_number: String(row["F4102_IBLITM"] ?? "").trim(),
        missing_frozen: missingFrozen,
        missing_purchased: missingPurchased,
      });
    }
  }

  return results;
}

// ──────────────────────────────────────────────────────────────
// MCP Tool Registration
// ──────────────────────────────────────────────────────────────

export function registerMissingCost(server: McpServer): void {
  server.registerTool(
    "jde_integrity_missing_cost",
    {
      title: "Missing Cost Records",
      description: `Finds items in the Branch Item Master (F4102) that are missing Frozen (COCSIN='I') or Purchased (COCSIN='P') cost records in the Item Cost table (F4105).

WHY THIS MATTERS:
Items without proper cost records break pricing calculations, purchase order costing, and inventory valuation. This often goes unnoticed until a customer receives a $0 invoice or cost roll produces wrong results.

Args:
  - branch (string, optional): JDE branch/plant code (e.g. "30"). If omitted, checks all branches.

Returns:
  JSON with { success, count, data: [{ branch, item_number, missing_frozen, missing_purchased }], checked_at }`,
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
        const data = await fetchMissingCostData(params.branch);
        const result: IntegrityResult<MissingCostItem> = {
          success: true,
          count: data.length,
          data,
          checked_at: new Date().toISOString(),
        };
        const text = JSON.stringify(result, null, 2).slice(0, CHARACTER_LIMIT);
        return { content: [{ type: "text" as const, text }] };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        const result: IntegrityResult<MissingCostItem> = {
          success: false,
          error: `Failed to check missing cost records: ${msg}`,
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
