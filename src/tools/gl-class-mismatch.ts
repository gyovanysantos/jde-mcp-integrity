import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BranchFilterSchema, type BranchFilterInput } from "../schemas/tools.js";
import { queryTable } from "../services/ais-client.js";
import { INTEGRITY_MAX_ROWS, CHARACTER_LIMIT } from "../constants.js";
import type { GlClassMismatchItem, IntegrityResult } from "../types/integrity.js";

// ──────────────────────────────────────────────────────────────
// Data Logic — exported so integrity-summary can call it directly
// ──────────────────────────────────────────────────────────────

export async function fetchGlClassMismatchData(
  branch?: string
): Promise<GlClassMismatchItem[]> {
  // Step 1: Query F4102 and F41021 in parallel (no server-side filters)
  const [f4102, f41021] = await Promise.all([
    queryTable({
      tableName: "F4102",
      columns: ["IBMCU", "IBLITM", "IBITM", "IBGLPT"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
    queryTable({
      tableName: "F41021",
      columns: ["LIMCU", "LIITM", "LIGLPT"],
      maxRows: INTEGRITY_MAX_ROWS,
    }),
  ]);

  // Step 2: Build Map of branch+item → location GL class from F41021
  // Note: An item can have multiple locations. We flag if ANY location differs.
  const locationGlMap = new Map<string, Set<string>>();
  for (const row of f41021.fs_DATABROWSE.data.gridData.rowset) {
    const limcu = String(row["F41021_LIMCU"] ?? "").trim();
    if (branch && limcu !== branch) continue; // client-side branch filter
    const liitm = String(row["F41021_LIITM"] ?? "").trim();
    const liglpt = String(row["F41021_LIGLPT"] ?? "").trim();
    const key = `${limcu}_${liitm}`;

    if (!locationGlMap.has(key)) {
      locationGlMap.set(key, new Set());
    }
    locationGlMap.get(key)!.add(liglpt);
  }

  // Step 3: Compare F4102 GL class vs F41021 GL class
  const results: GlClassMismatchItem[] = [];
  for (const row of f4102.fs_DATABROWSE.data.gridData.rowset) {
    const ibmcu = String(row["F4102_IBMCU"] ?? "").trim();
    if (branch && ibmcu !== branch) continue; // client-side branch filter
    const ibitm = String(row["F4102_IBITM"] ?? "").trim();
    const ibglpt = String(row["F4102_IBGLPT"] ?? "").trim();
    const key = `${ibmcu}_${ibitm}`;

    const locationGlClasses = locationGlMap.get(key);
    if (locationGlClasses) {
      for (const liglpt of locationGlClasses) {
        if (ibglpt !== liglpt) {
          results.push({
            branch: ibmcu,
            item_number: String(row["F4102_IBLITM"] ?? "").trim(),
            short_item: Number(row["F4102_IBITM"] ?? 0),
            branch_gl_class: ibglpt,
            location_gl_class: liglpt,
          });
        }
      }
    }
  }

  return results;
}

// ──────────────────────────────────────────────────────────────
// MCP Tool Registration
// ──────────────────────────────────────────────────────────────

export function registerGlClassMismatch(server: McpServer): void {
  server.registerTool(
    "jde_integrity_gl_class_mismatch",
    {
      title: "GL Class Mismatches",
      description: `Finds items where the GL class in the Branch Item Master (F4102.IBGLPT) does not match the GL class in Item Location (F41021.LIGLPT).

WHY THIS MATTERS:
When GL classes differ between branch and location records, inventory transactions post to the wrong General Ledger accounts. This causes financial reporting errors that are difficult to trace.

Args:
  - branch (string, optional): JDE branch/plant code (e.g. "30"). If omitted, checks all branches.

Returns:
  JSON with { success, count, data: [{ branch, item_number, short_item, branch_gl_class, location_gl_class }], checked_at }`,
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
        const data = await fetchGlClassMismatchData(params.branch);
        const result: IntegrityResult<GlClassMismatchItem> = {
          success: true,
          count: data.length,
          data,
          checked_at: new Date().toISOString(),
        };
        const text = JSON.stringify(result, null, 2).slice(0, CHARACTER_LIMIT);
        return { content: [{ type: "text" as const, text }] };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        const result: IntegrityResult<GlClassMismatchItem> = {
          success: false,
          error: `Failed to check GL class mismatches: ${msg}`,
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
