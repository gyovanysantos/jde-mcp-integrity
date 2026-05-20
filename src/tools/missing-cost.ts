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
  // NOTE: AIS column keys strip the 2-char JDE prefix (e.g. IBMCU → F4102_MCU)
  const [f4102, f4105] = await Promise.all([
    queryTable({
      tableName: "F4102",
      columns: ["IBMCU", "IBLITM", "IBITM"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
    queryTable({
      tableName: "F4105",
      columns: ["COMCU", "COITM", "COLEDG"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
  ]);

  // Step 2: Build a Set of branch+item keys that have ANY cost record in F4105
  const costSet = new Set<string>();
  for (const row of f4105.fs_DATABROWSE.data.gridData.rowset) {
    const mcu = String(row["F4105_MCU"] ?? "").trim();
    const itm = String(row["F4105_ITM"] ?? "").trim();
    costSet.add(`${mcu}_${itm}`);
  }

  // Step 3: Find F4102 items with NO cost record in F4105 at all
  const results: MissingCostItem[] = [];
  for (const row of f4102.fs_DATABROWSE.data.gridData.rowset) {
    const mcu = String(row["F4102_MCU"] ?? "").trim();
    if (branch && mcu !== branch) continue;
    const itm = String(row["F4102_ITM"] ?? "").trim();
    const key = `${mcu}_${itm}`;

    if (!costSet.has(key)) {
      results.push({
        branch: mcu,
        item_number: String(row["F4102_LITM"] ?? "").trim(),
        missing_frozen: true,
        missing_purchased: true,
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
      description: `Finds items in the Branch Item Master (F4102) that have NO cost records at all in the Item Cost table (F4105).

WHY THIS MATTERS:
Items without any cost records break pricing calculations, purchase order costing, and inventory valuation. This often goes unnoticed until a customer receives a $0 invoice or cost roll produces wrong results.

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
        let text = JSON.stringify(result, null, 2);
        // If too large, truncate the data array but keep valid JSON
        if (text.length > CHARACTER_LIMIT) {
          const truncated = data.slice(0, Math.floor(data.length * CHARACTER_LIMIT / text.length));
          result.data = truncated;
          (result as Record<string, unknown>).truncated_from = data.length;
          text = JSON.stringify(result, null, 2);
        }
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
