# Architecture

## System Overview

```text
MCP Client
  Claude Desktop / Claude Code / AI Agent
        |
        | MCP protocol: stdio or Streamable HTTP
        v
jde-mcp-integrity
  server.py
    - FastMCP app
    - Registers 6 read-only tools
    - Exposes GET /health in HTTP mode
    - Runs AIS auth lifecycle through FastMCP lifespan
        |
        v
  tools/*.py
    - One file per integrity check
    - Async @mcp.tool functions
    - Client-side joins using dict/set lookups
    - JSON success/error response helpers
        |
        v
  services/ais_client.py
    - Login via /v2/tokenrequest
    - Refresh AIS token every 25 minutes
    - Query /v2/dataservice with jde-AIS-Auth
    - Keyset pagination for large tables
        |
        v
JDE AIS REST API
  Tables: F4101, F4102, F41021, F4105
```

## Runtime Layout

```text
server.py                  # FastMCP entrypoint, health route, tool registration
config.py                  # Environment variables, defaults, fail-fast validation
services/
  ais_client.py            # AIS token auth, dataservice requests, pagination
models/
  integrity.py             # Shared response shapes and JSON truncation
tools/
  no_primary_location.py
  gl_class_mismatch.py
  item_number_disconnect.py
  negative_qoh.py
  missing_cost.py
  integrity_summary.py
tests/
  test_integrity_helpers.py
```

The old TypeScript implementation was removed after Python MCP parity was proven with real AIS smoke tests.

## Transport Modes

| Mode | Use Case | Endpoint |
|---|---|---|
| `stdio` | Claude Desktop, Claude Code, local MCP use | Standard input/output |
| `http` | Docker, Azure Container Apps, remote MCP use | `POST /mcp` and `GET /health` |

`server.py` maps `TRANSPORT=http` to FastMCP Streamable HTTP. Any other value defaults to stdio.

## AIS Authentication Flow

The server follows the same token-based pattern as `jde-ube-analyzer`.

1. FastMCP starts and enters its lifespan hook.
2. `services.ais_client.login()` calls `/{JDE_API_VERSION}/tokenrequest`.
3. The login request uses Basic Auth for `JDE_USERNAME:JDE_PASSWORD` and JSON body with `environment` and `role`.
4. The returned token is stored in process memory.
5. Data Service requests send the token in the `jde-AIS-Auth` header.
6. A background refresh task calls login again every `TOKEN_REFRESH_SECONDS`, defaulting to 25 minutes.
7. On shutdown, the refresh task is cancelled and logout is attempted.

Credentials and token values are never logged.

## Data Flow

1. MCP client calls a tool, for example `jde_integrity_summary`.
2. FastMCP routes to the async tool function in `tools/*.py`.
3. The tool calls `query_integrity_table()` for one or more JDE tables.
4. `services/ais_client.py` sends AIS Data Service requests with `jde-AIS-Auth`.
5. Tool logic performs client-side joins and filters.
6. The tool returns a JSON string with the standard integrity response shape.

## Response Shape

Every tool returns one of these JSON shapes:

```json
{
  "success": true,
  "count": 1,
  "data": [],
  "checked_at": "2026-05-23T00:00:00Z"
}
```

```json
{
  "success": false,
  "error": "Human-readable error message",
  "checked_at": "2026-05-23T00:00:00Z"
}
```

Large responses are truncated by reducing the `data` array while keeping valid JSON and adding `truncated_from`.

## Client-Side Joins

JDE AIS Data Service queries individual tables. It does not provide SQL joins, so each integrity check joins data in Python.

Pattern:

1. Query the first table.
2. Build a `dict` or `set` keyed by branch/item or short item.
3. Query the second table.
4. Compare each row against the lookup structure.
5. Return only rows that violate the integrity rule.

This keeps the tools read-only and avoids requiring customer-specific JDE orchestrations.

## AIS Dataservice Constraints

These constraints were discovered during Phase 1 and remain active in the Python implementation:

1. Do not send `returnControlIDs`; this AIS environment returned empty rowsets when it was present.
2. AIS response keys strip the two-character JDE prefix, for example `IBMCU` becomes `F4102_MCU` and `LIPBIN` becomes `F41021_PBIN`.
3. AIS caps rowsets at 5000 rows per request.
4. Large scans use keyset pagination with a `GREATER` condition on the `ITM` cursor.
5. Missing cost currently checks for any matching F4105 cost record by branch and item, matching the verified Python smoke-test behavior.

## Security

- No hardcoded credentials.
- Secrets come from environment variables or deployment secrets.
- Basic Auth is used only for token login.
- AIS tokens are kept in memory and sent only as `jde-AIS-Auth` headers.
- Tools are read-only and marked with read-only MCP annotations.
- Docker runs as a non-root `mcp` user.

## Verification Strategy

Unit tests run without real AIS credentials. Real AIS smoke tests are separate and should validate:

- `/health` returns healthy JSON in HTTP mode.
- `tools/list` exposes all six tool names.
- Each tool returns the expected success/error JSON contract.
- Counts are captured in `tests/reports/test-report-mcpy.html` for the current Python implementation.