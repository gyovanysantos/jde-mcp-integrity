# Learning

## Git & GitHub

_(No entries yet)_

## JDE AIS REST API

- **Basic Auth vs Token Auth**: JDE AIS supports both. The template repo uses Basic Auth (Base64 of `username:password` sent with every request). This is simpler — no token management, no session expiry, no logout needed. Downside: credentials travel with every request, so HTTPS is mandatory.
- **Data Service endpoint**: `/{version}/dataservice` accepts POST with table name, columns, and filters. Returns data in `fs_DATABROWSE.data.gridData.rowset[]`. Column names are prefixed with `{TABLE}_{COLUMN}` (e.g., `F4102_IBMCU`).
- **No server-side JOINs**: AIS Data Service queries one table at a time. For integrity checks that compare multiple tables, we query each table separately and join client-side using `Map`/`Set` for O(1) lookups.
- **Query conditions cause 503 on some AIS servers**: The `query` object in the Data Service request body (with `condition` arrays using operators like EQUAL, LESS, etc.) causes a **503 "Unable to initialize request (invalid inputs)"** on some JDE AIS configurations. This was tested with multiple operator formats, with/without table prefixes, v1 and v2 endpoints — all fail. **Solution**: Fetch all rows without conditions and filter client-side in TypeScript. This works reliably and keeps the AIS client simple. Set `maxPageSize` high enough (e.g. 5000) to get all needed rows.
- **Client-side filtering pattern**: Since server-side conditions are unreliable, all filtering is done after fetching data. Use `Array.filter()` for simple conditions and `Set`/`Map` for cross-table lookups. This trades network bandwidth for reliability.

## MCP (Model Context Protocol)

- **`server.registerTool()` vs `server.tool()`**: The MCP SDK's `McpServer` class uses `registerTool()` — not `.tool()`. The `.tool()` method is a different lower-level API.
- **StreamableHTTP vs SSE**: Despite some docs mentioning SSE, the current MCP SDK (1.12+) uses `StreamableHTTPServerTransport` for HTTP. Set `sessionIdGenerator: undefined` and `enableJsonResponse: true` for stateless operation.

## TypeScript / Node.js

- **ESM with Node16**: When using `"module": "Node16"` in tsconfig, you must use `.js` extensions in import paths even though the source files are `.ts`. TypeScript resolves them correctly at compile time.
- **`--env-file .env`**: Node.js 22 loads `.env` files natively — no need for the `dotenv` package. Add `--env-file .env` to your `start` and `dev` scripts in package.json.
