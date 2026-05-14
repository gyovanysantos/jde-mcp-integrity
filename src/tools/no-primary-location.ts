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
  const primarySet = new Set<string>();
  for (const row of f41021.fs_DATABROWSE.data.gridData.rowset) {
    const lipbin = String(row["F41021_LIPBIN"] ?? "").trim();
    if (lipbin !== "P") continue; // client-side filter: only primary locations
    const limcu = String(row["F41021_LIMCU"] ?? "").trim();
    if (branch && limcu !== branch) continue;
    const liitm = String(row["F41021_LIITM"] ?? "").trim();
    primarySet.add(`${limcu}_${liitm}`);
  }

  // Step 3: Find F4102 items with no matching primary location
  const results: NoPrimaryLocationItem[] = [];
  for (const row of f4102.fs_DATABROWSE.data.gridData.rowset) {
    const ibmcu = String(row["F4102_IBMCU"] ?? "").trim();
    if (branch && ibmcu !== branch) continue; // client-side branch filter
    const ibitm = String(row["F4102_IBITM"] ?? "").trim();
    const key = `${ibmcu}_${ibitm}`;

    if (!primarySet.has(key)) {
      results.push({
        branch: ibmcu,
        item_number: String(row["F4102_IBLITM"] ?? "").trim(),
        short_item: Number(row["F4102_IBITM"] ?? 0),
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
        const text = JSON.stringify(result, null, 2).slice(0, CHARACTER_LIMIT);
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
