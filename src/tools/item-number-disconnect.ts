import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { queryTable } from "../services/ais-client.js";
import { INTEGRITY_MAX_ROWS, CHARACTER_LIMIT } from "../constants.js";
import type { ItemNumberDisconnectItem, IntegrityResult } from "../types/integrity.js";
import { z } from "zod";

// Item number disconnect has no branch filter — it's a cross-branch check
const EmptySchema = z.object({}).strict();

// ──────────────────────────────────────────────────────────────
// Data Logic — exported so integrity-summary can call it directly
// ──────────────────────────────────────────────────────────────

export async function fetchItemNumberDisconnectData(): Promise<ItemNumberDisconnectItem[]> {
  // Step 1: Query all three tables in parallel
  const [f4101, f4102, f4105] = await Promise.all([
    queryTable({
      tableName: "F4101",
      columns: ["IMITM", "IMLITM"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
    queryTable({
      tableName: "F4102",
      columns: ["IBITM", "IBLITM"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
    queryTable({
      tableName: "F4105",
      columns: ["COITM", "COLITM"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
  ]);

  // Step 2: Build Maps for O(1) lookups — short item → 2nd/3rd item number
  // F4102 can have multiple branches per item, so we take the first IBLITM found
  const branchItemMap = new Map<string, string>();
  for (const row of f4102.fs_DATABROWSE.data.gridData.rowset) {
    const ibitm = String(row["F4102_ITM"] ?? "").trim();
    const iblitm = String(row["F4102_LITM"] ?? "").trim();
    if (!branchItemMap.has(ibitm)) {
      branchItemMap.set(ibitm, iblitm);
    }
  }

  // F4105 can have multiple cost records per item, take first COLITM
  const costItemMap = new Map<string, string>();
  for (const row of f4105.fs_DATABROWSE.data.gridData.rowset) {
    const coitm = String(row["F4105_ITM"] ?? "").trim();
    const colitm = String(row["F4105_LITM"] ?? "").trim();
    if (!costItemMap.has(coitm)) {
      costItemMap.set(coitm, colitm);
    }
  }

  // Step 3: For each F4101 master item, check if 2nd/3rd item numbers match
  const results: ItemNumberDisconnectItem[] = [];
  for (const row of f4101.fs_DATABROWSE.data.gridData.rowset) {
    const imitm = String(row["F4101_ITM"] ?? "").trim();
    const imlitm = String(row["F4101_LITM"] ?? "").trim();

    const branchItem = branchItemMap.get(imitm) ?? "";
    const costItem = costItemMap.get(imitm) ?? "";

    // Only flag if the item exists in F4102 or F4105 AND the number differs
    const branchMismatch = branchItem !== "" && imlitm !== branchItem;
    const costMismatch = costItem !== "" && imlitm !== costItem;

    if (branchMismatch || costMismatch) {
      results.push({
        short_item: Number(imitm),
        master_item: imlitm,
        branch_item: branchItem || imlitm, // If not in F4102, show master as fallback
        cost_item: costItem || imlitm,      // If not in F4105, show master as fallback
      });
    }
  }

  return results;
}

// ──────────────────────────────────────────────────────────────
// MCP Tool Registration
// ──────────────────────────────────────────────────────────────

export function registerItemNumberDisconnect(server: McpServer): void {
  server.registerTool(
    "jde_integrity_item_number_disconnect",
    {
      title: "Item Number Disconnects",
      description: `Finds items where the 2nd item number (LITM) doesn't match across the Item Master (F4101), Branch Item Master (F4102), and Item Cost (F4105) tables.

WHY THIS MATTERS:
When item numbers are inconsistent across tables, item searches fail, integrations break, and reports return wrong data. This is often caused by manual edits or bad data imports.

This check has NO branch filter — it compares master data across all records.

Returns:
  JSON with { success, count, data: [{ short_item, master_item, branch_item, cost_item }], checked_at }`,
      inputSchema: EmptySchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async () => {
      try {
        const data = await fetchItemNumberDisconnectData();
        const result: IntegrityResult<ItemNumberDisconnectItem> = {
          success: true,
          count: data.length,
          data,
          checked_at: new Date().toISOString(),
        };
        let text = JSON.stringify(result, null, 2);
        if (text.length > CHARACTER_LIMIT) {
          const truncated = data.slice(0, Math.floor(data.length * CHARACTER_LIMIT / text.length));
          result.data = truncated;
          (result as Record<string, unknown>).truncated_from = data.length;
          text = JSON.stringify(result, null, 2);
        }
        return { content: [{ type: "text" as const, text }] };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        const result: IntegrityResult<ItemNumberDisconnectItem> = {
          success: false,
          error: `Failed to check item number disconnects: ${msg}`,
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
