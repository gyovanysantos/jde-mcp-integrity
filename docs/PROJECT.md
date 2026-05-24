# JDE Inventory Integrity — Project North Star

> **Read this file at the start of every Claude Code session.**
> This is the single source of truth for architecture, scope, and decisions across all phases.
> Always ask: "Does what I'm about to build align with Phase 1 scope and not contradict Phase 2 or 3?"

---

## 1. What We're Building

A JDE inventory data quality product with three layers that stack on top of each other:

| Layer | Name | What it does |
|---|---|---|
| **Option B** | Smart Integrity Tools | Named checks Claude (or any agent) can call on demand. The data foundation. **Start here.** |
| **Option A** | AI Dashboard | Claude renders a visual integrity report when a user asks. Consumes Option B. |
| **Option C** | Continuous Monitor | Azure-scheduled background service. Alerts team on Teams. Consumes Option B. |

**The rule:** Option B is the only layer that talks to JDE directly. A and C are consumers of B, never direct JDE callers.

---

## 2. The Business Problem

JDE customers run 5 critical inventory integrity checks manually via SQL today. If ignored, these compound into GL posting errors, shipment failures, and inventory valuation problems.

### The 5 Checks

| Check | Tables | What it finds |
|---|---|---|
| Items without Primary Location | F4102 → F41021 | Items with no `LIPBIN='P'` record — putaway/picking will fail |
| GL Class Mismatch | F4102 vs F41021 | `IBGLPT ≠ LIGLPT` — inventory posts to wrong GL accounts |
| Item Number Disconnect | F4101, F4102, F4105 | `IMLITM ≠ IBLITM` or `IMLITM ≠ COLITM` — breaks searches and integrations |
| Negative QOH | F41021 → F4101 | `LIPQOH < 0` — signals bad adjustments or missing receipts |
| Missing Cost | F4102 → F4105 | No Frozen (I) or Purchased (P) cost record — breaks pricing and valuation |

### SQL Reference (source, with known syntax fixes applied)

```sql
-- 1. Items without Primary Location
SELECT ibmcu AS branch, iblitm AS item, ibitm AS short_item
FROM F4102
LEFT OUTER JOIN F41021 ON ibmcu = limcu AND ibitm = liitm AND lipbin = 'P'
WHERE liitm IS NULL;

-- 2. GL Class Mismatch
SELECT ibmcu AS branch, iblitm AS item, ibitm AS short_item,
       ibglpt AS branch_gl_class, liglpt AS location_gl_class
FROM F4102
LEFT OUTER JOIN F41021 ON ibmcu = limcu AND ibitm = liitm
WHERE ibglpt <> liglpt;

-- 3. Item Number Disconnect
SELECT imitm AS short_item, imlitm AS master_item,
       iblitm AS branch_item, colitm AS cost_item
FROM F4101
LEFT OUTER JOIN F4102 ON imitm = ibitm
LEFT OUTER JOIN F4105 ON imitm = coitm
WHERE imlitm <> iblitm OR imlitm <> colitm;

-- 4. Negative QOH
SELECT limcu AS branch, imlitm AS item, liitm AS short_item,
       lilocn AS location, lilotn AS lot, lipqoh AS qoh
FROM F41021
LEFT OUTER JOIN F4101 ON liitm = imitm
WHERE lipqoh < 0;

-- 5. Missing Cost
SELECT ibmcu AS branch, iblitm AS item
FROM F4102 a
LEFT OUTER JOIN F4105 b ON a.ibitm = b.coitm AND a.ibmcu = b.comcu AND b.cocsin = 'I'
LEFT OUTER JOIN F4105 c ON a.ibitm = c.coitm AND a.ibmcu = c.comcu AND c.cocsin = 'P'
WHERE b.coitm IS NULL OR c.coitm IS NULL;
```

> **Note:** Original SQLs had `LEFT OUTER JOIN ON` syntax errors (double `ON`) in checks 4 and 5. Fixed above. Validate against your JDE environment before deploying.

---

## 3. Repository Strategy

Three separate repos — one per layer. Clean separation, independent deployments.

```
jde-mcp-integrity/          ← Phase 1 & 2 — MCP server (this repo)
jde-integrity-monitor/      ← Phase 3 — Azure monitor service (separate repo, created later)
jde-mcp-server-template/    ← Reference template (read-only, do not modify)
```

**Why separate repos:**
- The MCP server can be versioned, deployed, and consumed independently
- The monitor service has different infra concerns (timers, queues, alert connectors)
- Customers may adopt Option B without ever needing Option C

---

## 4. Tech Stack & Patterns

### Follow the `jde-ube-analyzer` Python MCP patterns

This repo is being refactored to match the Python MCP patterns from:
`https://github.com/cl-aida/jde-ube-analyzer`

That repo is the canonical reference for:
- Project structure and folder layout
- JDE AIS REST call patterns (token login, refresh, dataservice requests, parsing responses)
- Azure Container Apps deployment configuration
- Environment variable naming conventions
- Error handling and logging patterns
- FastMCP stdio and Streamable HTTP setup

**Do not invent new patterns.** If the template does it a certain way, follow it.

### Stack summary

| Concern | Technology |
|---|---|
| Runtime | Python 3.12 |
| MCP transport | FastMCP stdio locally, Streamable HTTP for containers |
| JDE integration | JDE AIS REST API (dataservice endpoint) |
| JDE auth | AIS JSON token auth. Basic Auth is used only for `/tokenrequest`; data calls use `jde-AIS-Auth` |
| Deployment | Azure Container Apps |
| Container | Docker — `python:3.12-slim`, non-root user, `/health` healthcheck |
| Config | Environment variables via Azure Container Apps secrets |
| CI/CD | GitHub Actions — follow template workflow |

### AIS Dataservice Constraints (Verified)

These constraints were discovered during Phase 1 testing against DV920 and are critical for all future development:

1. **DO NOT use `returnControlIDs`** — Including this parameter in the request body causes the AIS server to silently return empty rowsets. All column filtering must be done client-side.
2. **Use AIS token auth** — Basic Auth is used only for `/tokenrequest`. All dataservice calls must use the returned token in the `jde-AIS-Auth` header.
3. **Column keys strip the 2-char JDE prefix** — AIS response column keys use the format `{TABLE}_{alias_without_prefix}`:
   - `IBMCU` → `F4102_MCU` (strip "IB")
   - `LIPBIN` → `F41021_PBIN` (strip "LI")
   - `IMITM` → `F4101_ITM` (strip "IM")
   - `COITM` → `F4105_ITM` (strip "CO")
4. **Max 5000 rows per request** — AIS caps rowset at 5000 regardless of `maxPageSize` value. Use keyset pagination with `query.condition` (operator: `GREATER`) on `ITM` column to fetch all rows.
5. **F4105 cost type (COCSIN)** — In DV920, only blank and 'I' (Frozen) exist. 'P' (Purchased) does not exist. Use `COLEDG` (cost ledger type) for cost method checks: 02=weighted avg, 07=standard, 08=purchase.

### Environment variables (follow template naming)

```
JDE_AIS_URL=https://<your-ais-server>/jderest
JDE_USERNAME=<service-account>
JDE_PASSWORD=<password>
JDE_ENVIRONMENT=<JDE environment e.g. PD920>
JDE_ROLE=*ALL
JDE_API_VERSION=v2
PORT=3000
```

---

## 5. Phase 1 — MCP Integrity Tools

**Repo:** `jde-mcp-integrity`
**Goal:** Build and deploy the 5 integrity check tools as a working MCP server on Azure Container Apps.

### Deliverables

- [ ] Repo scaffolded from `jde-mcp-server-template` patterns
- [ ] 5 MCP tools implemented (see tool specs below)
- [ ] 1 summary tool (`get_integrity_summary`) that runs all 5 and returns counts
- [ ] Local test passing against JDE demo/test environment
- [ ] Docker build working
- [ ] Deployed to Azure Container Apps
- [ ] Claude can call the tools and return results in a conversation

### Tool Specifications

Each tool follows the same shape: optional `branch` filter, returns structured JSON, handles JDE AIS errors gracefully.

```
get_items_without_primary_location(branch?: string)
  → { branch, item_number, short_item }[]

get_gl_class_mismatches(branch?: string)
  → { branch, item_number, short_item, branch_gl_class, location_gl_class }[]

get_item_number_disconnects()
  → { short_item, master_item, branch_item, cost_item }[]

get_negative_qoh(branch?: string, threshold?: number = 0)
  → { branch, item_number, short_item, location, lot, qoh }[]

get_missing_cost(branch?: string)
  → { branch, item_number, missing_frozen: boolean, missing_purchased: boolean }[]

get_integrity_summary(branch?: string)
  → {
      no_primary_location: number,
      gl_class_mismatches: number,
      item_number_disconnects: number,
      negative_qoh: number,
      missing_cost: number,
      checked_at: string
    }
```

### Acceptance criteria for Phase 1

- All 6 tools callable from Claude chat via MCP
- `get_integrity_summary` returns counts in under 10 seconds
- Invalid branch returns empty array, not an error
- JDE AIS auth failure returns a clear human-readable error message
- No hardcoded credentials anywhere in the codebase

### What NOT to do in Phase 1

- Do not build the dashboard UI (that's Option A, layered on top later)
- Do not build any scheduling or alerting (that's Phase 3)
- Do not build write/mutation tools — read-only only in this phase
- Do not add tools beyond the 6 specified above
- Do not create a new pattern if the template already has one

---

## 6. Phase 2 — AI Dashboard (Option A)

**Repo:** `jde-mcp-integrity` (same repo, new tools/prompts added)
**Depends on:** Phase 1 complete and deployed

### Goal

Add a Claude-native visual dashboard experience. When a user asks "show me the inventory integrity status", Claude calls `get_integrity_summary`, then individual tools as needed, and renders a structured visual response.

### Deliverables

- [ ] System prompt / instructions for the dashboard experience
- [ ] Prompt template that produces a visual markdown/HTML response from tool results
- [ ] AI severity labeling logic (Claude assesses which issues are critical based on business context)
- [ ] Natural language drill-down working ("which items in branch 001 have negative QOH?")

### Notes for Phase 2 planning

- The dashboard is a Claude behavior, not a new server — it's prompt and tool orchestration
- Severity labels: Critical = items on open sales orders, High = Negative QOH, Medium = Missing Cost, Low = GL Mismatch / No Location
- Consider adding a `get_items_on_open_orders(items: string[])` tool to cross-reference integrity issues with active SO exposure

---

## 7. Phase 3 — Continuous Monitor (Option C)

**Repo:** `jde-integrity-monitor` ← **new separate repo, created in Phase 3**
**Depends on:** Phase 1 MCP server deployed and stable

### Goal

Azure-hosted background service that runs all 5 checks on a schedule, compares results to previous run, and sends a Teams alert when new issues appear or trends worsen.

### Planned architecture

```
Azure Timer Trigger (every 2h)
  → calls get_integrity_summary() via MCP HTTP
  → compares to previous result (stored in Azure Table Storage or Cosmos DB)
  → if delta detected → calls Claude API for severity label + natural language summary
  → posts Teams webhook message with summary + links
  → stores result for trend tracking
```

### Deliverables (planned, not in scope yet)

- [ ] Azure Function App with Timer trigger
- [ ] MCP HTTP client calling Phase 1 tools
- [ ] Delta detection logic (new issues vs. previous check)
- [ ] Teams webhook integration
- [ ] Claude API call for AI severity assessment
- [ ] Simple trend store (Table Storage or Cosmos DB)
- [ ] Deployment pipeline for `jde-integrity-monitor` repo

### Do not pre-build Phase 3 concerns in Phase 1 or 2

The MCP server (Phase 1) should expose clean tools and nothing else. Do not embed scheduling, alerting, or trend logic into the MCP server repo.

---

## 8. Decision Log

| Date | Decision | Reason |
|---|---|---|
| 2025 | Three separate repos (MCP, monitor, template) | Clean separation of deployment concerns |
| 2025 | Option B is the only JDE caller | Prevents duplication, single auth point |
| 2025 | Follow jde-mcp-server-template patterns exactly | Consistency, faster onboarding for new devs |
| 2025 | Read-only tools in Phase 1 | Lower risk for first deployment, write tools in later phase |
| 2025 | branch filter optional on all tools | Supports single-branch customers and multi-branch enterprises equally |

---

## 9. How to Start a Claude Code Session

```
Read docs/PROJECT.md before anything else.
We are working on Phase 1.
The Python reference patterns are at: https://github.com/cl-aida/jde-ube-analyzer
Do not build anything outside Phase 1 scope.
```

For Phase 2 or 3, replace the phase reference accordingly.
