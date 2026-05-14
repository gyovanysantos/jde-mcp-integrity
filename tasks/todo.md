# Tasks

## Phase 1 — MCP Integrity Tools

- [x] Read template repo and understand patterns
- [x] Scaffold project (package.json, tsconfig.json, config files)
- [x] Create types (AIS + integrity response types)
- [x] Create AIS client (queryTable only, Basic Auth)
- [x] Create Zod schemas for tool inputs
- [x] Create 5 integrity tools (no-primary-location, gl-class-mismatch, item-number-disconnect, negative-qoh, missing-cost)
- [x] Create integrity-summary tool (runs all 5 in parallel)
- [x] Create MCP server entry point (index.ts, stdio + HTTP transport)
- [x] Create Dockerfile
- [x] Create documentation (README, ARCHITECTURE, TECH-STACK)
- [x] npm install + npm run build — zero errors
- [ ] Local smoke test against JDE test environment
- [ ] Deploy to Azure Container Apps (CI/CD workflow)

## Review

- `npm install` — 183 packages, 0 vulnerabilities
- `npm run build` (tsc) — zero TypeScript errors
- All 14 source files compile cleanly
