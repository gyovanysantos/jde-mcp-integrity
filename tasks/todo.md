# Tasks

## Phase 1 — MCP Integrity Tools

- [x] Read template repo and understand patterns
- [x] Scaffold project (package.json, tsconfig.json, config files)
- [x] Create types (AIS + integrity response types)
- [x] Create AIS client (queryTable with keyset pagination, Basic Auth)
- [x] Create Zod schemas for tool inputs
- [x] Create 5 integrity tools (no-primary-location, gl-class-mismatch, item-number-disconnect, negative-qoh, missing-cost)
- [x] Create integrity-summary tool (runs all 5 in parallel)
- [x] Create MCP server entry point (index.ts, stdio + HTTP transport)
- [x] Create Dockerfile
- [x] Create documentation (README, ARCHITECTURE, TECH-STACK)
- [x] npm install + npm run build — zero errors
- [x] Local smoke test against JDE test environment
- [x] Fix AIS column name format (strip 2-char JDE prefix)
- [x] Fix returnControlIDs causing empty rowsets
- [x] Implement keyset pagination (GREATER condition on ITM)
- [x] Fix missing-cost logic (check for ANY cost record, not COCSIN types)
- [x] Fix JSON truncation (truncate data array, not JSON string)
- [ ] Deploy to Azure Container Apps (CI/CD workflow)

## Review

- `npm install` — 183 packages, 0 vulnerabilities
- `npm run build` (tsc) — zero TypeScript errors
- All 14 source files compile cleanly
- **Smoke test (2025-05-13)**: All 6 tools return `success: true` against JDE demo env (stdio transport)
- **Security fix**: Removed hardcoded credentials from `.env.example`
- **Full data smoke test (2025-05-14)**: All 6 tools return real data with keyset pagination:
  - `no_primary_location`: 85 items
  - `gl_class_mismatch`: 0 items (clean — matches PDF)
  - `item_number_disconnect`: 21 items
  - `negative_qoh`: 50 items (exact match with PDF)
  - `missing_cost`: 902 items
  - `integrity_summary`: aggregates all 5 checks successfully
- **Tables fully scanned**: F4101, F4102 (24k), F41021 (72k), F4105 via keyset pagination
