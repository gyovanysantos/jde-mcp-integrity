import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";

// Tool registrations — one per integrity check
import { registerNoPrimaryLocation } from "./tools/no-primary-location.js";
import { registerGlClassMismatch } from "./tools/gl-class-mismatch.js";
import { registerItemNumberDisconnect } from "./tools/item-number-disconnect.js";
import { registerNegativeQoh } from "./tools/negative-qoh.js";
import { registerMissingCost } from "./tools/missing-cost.js";
import { registerIntegritySummary } from "./tools/integrity-summary.js";

// ──────────────────────────────────────────────────────────────
// Server Setup
// ──────────────────────────────────────────────────────────────

const server = new McpServer({
  name: "jde-mcp-integrity",
  version: "1.0.0",
});

// ── Integrity Tools ──────────────────────────────────────────
registerNoPrimaryLocation(server);     // jde_integrity_no_primary_location
registerGlClassMismatch(server);       // jde_integrity_gl_class_mismatch
registerItemNumberDisconnect(server);  // jde_integrity_item_number_disconnect
registerNegativeQoh(server);           // jde_integrity_negative_qoh
registerMissingCost(server);           // jde_integrity_missing_cost
registerIntegritySummary(server);      // jde_integrity_summary

// ──────────────────────────────────────────────────────────────
// Transport
// ──────────────────────────────────────────────────────────────

async function runStdio(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("jde-mcp-integrity v1.0.0 running on stdio — 6 integrity tools ready");

  process.on("SIGINT", () => process.exit(0));
  process.on("SIGTERM", () => process.exit(0));
}

async function runHTTP(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.post("/mcp", async (req, res) => {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", server: "jde-mcp-integrity", version: "1.0.0" });
  });

  const port = parseInt(process.env.PORT || "3000", 10);
  app.listen(port, () => {
    console.error(`jde-mcp-integrity v1.0.0 running on http://localhost:${port}/mcp`);
  });
}

const transportMode = process.env.TRANSPORT || "stdio";

if (transportMode === "http") {
  runHTTP().catch((err) => { console.error("Server error:", err); process.exit(1); });
} else {
  runStdio().catch((err) => { console.error("Server error:", err); process.exit(1); });
}
