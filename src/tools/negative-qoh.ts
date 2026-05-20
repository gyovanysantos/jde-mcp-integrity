import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { NegativeQohSchema, type NegativeQohInput } from "../schemas/tools.js";
import { queryTable } from "../services/ais-client.js";
import { INTEGRITY_MAX_ROWS, CHARACTER_LIMIT } from "../constants.js";
import type { NegativeQohItem, IntegrityResult } from "../types/integrity.js";

// ──────────────────────────────────────────────────────────────
// Data Logic — exported so integrity-summary can call it directly
// ──────────────────────────────────────────────────────────────

export async function fetchNegativeQohData(
  branch?: string,
  threshold: number = 0
): Promise<NegativeQohItem[]> {
  // Step 1: Query F41021 — all locations (no server-side filters)
  const f41021 = await queryTable({
    tableName: "F41021",
    columns: ["LIMCU", "LIITM", "LILOCN", "LILOTN", "LIPQOH"],
    maxRows: INTEGRITY_MAX_ROWS,
  });

  // Client-side filter: QOH below threshold and optional branch
  const rows = f41021.fs_DATABROWSE.data.gridData.rowset.filter((row) => {
    const qoh = Number(row["F41021_PQOH"] ?? 0);
    if (qoh >= threshold) return false;
    if (branch) {
      const mcu = String(row["F41021_MCU"] ?? "").trim();
      if (mcu !== branch) return false;
    }
    return true;
  });

  if (rows.length === 0) return [];

  // Step 2: Query F4101 for item names
  const f4101 = await queryTable({
    tableName: "F4101",
    columns: ["IMITM", "IMLITM"],
    maxRows: INTEGRITY_MAX_ROWS,
  });

  // Build Map: short item → 2nd item number
  const itemNameMap = new Map<string, string>();
  for (const row of f4101.fs_DATABROWSE.data.gridData.rowset) {
    const imitm = String(row["F4101_ITM"] ?? "").trim();
    const imlitm = String(row["F4101_LITM"] ?? "").trim();
    itemNameMap.set(imitm, imlitm);
  }

  // Step 3: Join and build results
  const results: NegativeQohItem[] = [];
  for (const row of rows) {
    const liitm = String(row["F41021_ITM"] ?? "").trim();
    results.push({
      branch: String(row["F41021_MCU"] ?? "").trim(),
      item_number: itemNameMap.get(liitm) ?? liitm,
      short_item: Number(liitm),
      location: String(row["F41021_LOCN"] ?? "").trim(),
      lot: String(row["F41021_LOTN"] ?? "").trim(),
      qoh: Number(row["F41021_PQOH"] ?? 0),
    });
  }

  return results;
}

// ──────────────────────────────────────────────────────────────
// MCP Tool Registration
// ──────────────────────────────────────────────────────────────

export function registerNegativeQoh(server: McpServer): void {
  server.registerTool(
    "jde_integrity_negative_qoh",
    {
      title: "Negative Quantity On Hand",
      description: `Finds item locations in F41021 where the quantity on hand (LIPQOH) is below a threshold (default: 0 — any negative quantity).

WHY THIS MATTERS:
Negative on-hand quantities signal bad adjustments, missing receipts, or duplicate shipments. They cause inventory valuation errors and can block operations like cycle counts and physical inventory.

Args:
  - branch (string, optional): JDE branch/plant code (e.g. "30"). If omitted, checks all branches.
  - threshold (number, optional): QOH threshold — returns items below this value (default: 0).

Returns:
  JSON with { success, count, data: [{ branch, item_number, short_item, location, lot, qoh }], checked_at }`,
      inputSchema: NegativeQohSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (params: NegativeQohInput) => {
      try {
        const data = await fetchNegativeQohData(params.branch, params.threshold);
        const result: IntegrityResult<NegativeQohItem> = {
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
        const result: IntegrityResult<NegativeQohItem> = {
          success: false,
          error: `Failed to check negative QOH: ${msg}`,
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
