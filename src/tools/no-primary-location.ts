import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BranchFilterSchema, type BranchFilterInput } from "../schemas/tools.js";
import { queryTable } from "../services/ais-client.js";
import { INTEGRITY_MAX_ROWS, CHARACTER_LIMIT } from "../constants.js";
import type { NoPrimaryLocationItem, IntegrityResult } from "../types/integrity.js";

// ──────────────────────────────────────────────────────────────
// Data Logic — exported so integrity-summary can call it directly
// ──────────────────────────────────────────────────────────────

export async function fetchNoPrimaryLocationData(
  branch?: string
): Promise<NoPrimaryLocationItem[]> {
  // Step 1: Query F4102 and F41021 in parallel (no server-side filters)
  const [f4102, f41021] = await Promise.all([
    queryTable({
      tableName: "F4102",
      columns: ["IBMCU", "IBLITM", "IBITM"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
    queryTable({
      tableName: "F41021",
      columns: ["LIMCU", "LIITM", "LIPBIN"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
  ]);

  // Step 2: Build a Set of branch+item keys from F41021 primary locations
  // NOTE: AIS column keys strip the 2-char JDE prefix (e.g. LIPBIN → F41021_PBIN)
  const primarySet = new Set<string>();
  for (const row of f41021.fs_DATABROWSE.data.gridData.rowset) {
    const pbin = String(row["F41021_PBIN"] ?? "").trim();
    if (pbin !== "P") continue;
    const mcu = String(row["F41021_MCU"] ?? "").trim();
    if (branch && mcu !== branch) continue;
    const itm = String(row["F41021_ITM"] ?? "").trim();
    primarySet.add(`${mcu}_${itm}`);
  }

  // Step 3: Find F4102 items with no matching primary location
  const results: NoPrimaryLocationItem[] = [];
  for (const row of f4102.fs_DATABROWSE.data.gridData.rowset) {
    const mcu = String(row["F4102_MCU"] ?? "").trim();
    if (branch && mcu !== branch) continue;
    const itm = String(row["F4102_ITM"] ?? "").trim();
    const key = `${mcu}_${itm}`;

    if (!primarySet.has(key)) {
      results.push({
        branch: mcu,
        item_number: String(row["F4102_LITM"] ?? "").trim(),
        short_item: Number(row["F4102_ITM"] ?? 0),
      });
    }
  }

  return results;
}

// ──────────────────────────────────────────────────────────────
// MCP Tool Registration
// ──────────────────────────────────────────────────────────────

export function registerNoPrimaryLocation(server: McpServer): void {
  server.registerTool(
    "jde_integrity_no_primary_location",
    {
      title: "Items Without Primary Location",
      description: `Finds items in the Branch Item Master (F4102) that have no primary location record (LIPBIN='P') in the Item Location table (F41021).

WHY THIS MATTERS:
Items without a primary location will fail during putaway and picking operations. JDE uses the primary location to determine where to store and retrieve inventory.

Args:
  - branch (string, optional): JDE branch/plant code (e.g. "30"). If omitted, checks all branches.

Returns:
  JSON with { success, count, data: [{ branch, item_number, short_item }], checked_at }`,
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
        const data = await fetchNoPrimaryLocationData(params.branch);
        const result: IntegrityResult<NoPrimaryLocationItem> = {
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
        const result: IntegrityResult<NoPrimaryLocationItem> = {
          success: false,
          error: `Failed to check items without primary location: ${msg}`,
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
