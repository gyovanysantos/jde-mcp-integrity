# Tasks

## Phase 1 — MCP Integrity Tools

- [x] Build 6 read-only MCP integrity tools
- [x] Create AIS client with keyset pagination and token-based auth
- [x] Create Python FastMCP server entry point (`server.py`, stdio + HTTP transport)
- [x] Create Dockerfile
- [x] Create documentation (`README.md`, `docs/ARCHITECTURE.md`, `docs/TECH-STACK.md`)
- [x] Local smoke test against JDE test environment
- [x] Fix AIS column name format (strip 2-char JDE prefix)
- [x] Fix returnControlIDs causing empty rowsets
- [x] Implement keyset pagination (GREATER condition on ITM)
- [x] Fix missing-cost logic (check for ANY cost record, not COCSIN types)
- [x] Fix JSON truncation (truncate data array, not JSON string)
- [ ] Deploy to Azure Container Apps (CI/CD workflow)

## Python FastMCP Refactor — Match `jde-ube-analyzer` Patterns

- [x] Confirm `gsantos_cent` can access `cl-aida/jde-ube-analyzer`
- [x] Compare current TypeScript MCP structure with `jde-ube-analyzer` Python patterns
- [x] Add Python config layer (`config.py`) with env validation and existing variable names
- [x] Add token-based AIS client (`services/ais_client.py`) using `/v2/tokenrequest` and `jde-AIS-Auth`
- [x] Add shared Python response helpers preserving `{ success, count, data, checked_at }`
- [x] Add Python FastMCP entrypoint (`server.py`) with `/health`
- [x] Port all 6 integrity tools into Python modules under `tools/`
- [x] Validate Python syntax/imports
- [x] Run Python unit tests
- [x] Update Dockerfile to Python 3.12 pattern
- [x] Update README, ARCHITECTURE, TECH-STACK, and PROJECT docs
- [x] Run HTTP health check in Python mode
- [x] Run MCP JSON-RPC smoke checks (`initialize`, `tools/list`)
- [x] Run real AIS smoke checks for all 6 tools
- [x] Build Python Docker image
- [x] Generate Python MCP HTML report from the embedded 20-question report set
- [x] Organize docs under `docs/` and test/report files under `tests/`
- [x] Remove TypeScript runtime files after Python parity is proven

## Review

- Python source compiles cleanly with `compileall`
- `pytest tests` passes
- Docker image builds successfully as `jde-mcp-integrity:python`
- **Historical smoke test (2025-05-13)**: All 6 tools returned `success: true` against JDE demo env (stdio transport)
- **Security fix**: Removed hardcoded credentials from `.env.example`
- **Full data smoke test (2025-05-14)**: All 6 tools return real data with keyset pagination:
  - `no_primary_location`: 85 items
  - `gl_class_mismatch`: 0 items (clean — matches PDF)
  - `item_number_disconnect`: 21 items
  - `negative_qoh`: 50 items (exact match with PDF)
  - `missing_cost`: 902 items
  - `integrity_summary`: aggregates all 5 checks successfully
- **Tables fully scanned**: F4101, F4102 (24k), F41021 (72k), F4105 via keyset pagination
- **Python refactor started (2026-05-23)**: Python FastMCP foundation, token-based AIS client, shared response helpers, and all 6 tools added alongside the TypeScript reference implementation.
- **Python validation (2026-05-23)**: `.venv` dependency install succeeded; `compileall` passed; `pytest` passed (3 tests); HTTP `/health` returned ok; MCP `initialize` and `tools/list` returned all 6 tools; `docker build -t jde-mcp-integrity:python .` succeeded.
- **Python MCP report (2026-05-23)**: `tests/test-report-mcpy.py` generated `tests/reports/test-report-mcpy.html`; all 20 embedded natural-language questions passed against the Python FastMCP HTTP server. Summary was optimized to scan each JDE table once and completed in 51.9s / 40.7s.
- **Cleanup (2026-05-23)**: Removed Node.js/TypeScript runtime files (`package*.json`, `tsconfig.json`, `src/`) and old TS/CJS test helpers after Python parity was proven. Python report question set now lives in `tests/test-report-mcpy.py`.
