# Learning

## Git & GitHub

_(No entries yet)_

## JDE AIS REST API

- **Basic Auth vs Token Auth**: JDE AIS supports both. This repo now follows `jde-ube-analyzer`: Basic Auth is used only for `/tokenrequest`, then Data Service calls use `jde-AIS-Auth` with the returned token. Refresh before token expiry and never log token values.
- **Data Service endpoint**: `/{version}/dataservice` accepts POST with table name and options. Returns data in `fs_DATABROWSE.data.gridData.rowset[]`. Column names are prefixed with `{TABLE}_{COLUMN_STRIPPED}` — the 2-char JDE prefix is removed (e.g., `IBMCU` becomes `F4102_MCU`, not `F4102_IBMCU`).
- **No server-side JOINs**: AIS Data Service queries one table at a time. For integrity checks that compare multiple tables, we query each table separately and join client-side using `Map`/`Set` for O(1) lookups.
- **`returnControlIDs` causes empty rowsets**: Including `returnControlIDs` in the request body makes the AIS server silently return 0 rows. All column filtering must be done client-side.
- **Query conditions DO work for filtering**: Despite earlier issues, `query.condition` with operators like `GREATER` works for server-side filtering. This enables keyset pagination.
- **Max 5000 rows per request**: AIS caps each response at 5000 rows regardless of `maxPageSize`. Use keyset pagination: query with `{TABLE}.ITM GREATER {lastSeenValue}` to fetch subsequent pages.
- **Client-side filtering pattern**: Since `returnControlIDs` breaks responses, all column filtering is done client-side. Server-side conditions are used only for keyset pagination (GREATER operator).
- **F4105 cost types in DV920**: COCSIN values are only blank and 'I' (Frozen). 'P' (Purchased) does not exist. For cost method checks, use COLEDG (cost ledger type): 02=weighted avg, 07=standard, 08=purchase.

## MCP (Model Context Protocol)

- **`server.registerTool()` vs `server.tool()`**: The MCP SDK's `McpServer` class uses `registerTool()` — not `.tool()`. The `.tool()` method is a different lower-level API.
- **StreamableHTTP vs SSE**: Despite some docs mentioning SSE, the current MCP SDK (1.12+) uses `StreamableHTTPServerTransport` for HTTP. Set `sessionIdGenerator: undefined` and `enableJsonResponse: true` for stateless operation.
- **Python FastMCP lifecycle**: Use FastMCP `lifespan` for startup/shutdown work like AIS login, refresh-loop startup, refresh cancellation, and logout. Do not start refresh tasks in a throwaway `asyncio.run()` loop.

## Python

- **Use a local venv**: The machine's `py` installation is externally managed. Create `.venv` and install with `.\.venv\Scripts\python.exe -m pip install -r requirements.txt` instead of installing globally.

## Migration

- **Remove old runtime after parity**: Once Python unit tests, Docker validation, MCP `tools/list`, and the real AIS report pass, remove the old Node.js/TypeScript runtime so future work has one source of truth.
