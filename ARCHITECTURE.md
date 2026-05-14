# Architecture

## System Overview

```
┌──────────────────────────────────────────────────────────┐
│                   MCP Client (Claude)                     │
│              Claude Desktop / Claude Code / AI Agent      │
└────────────────┬─────────────────────────────────────────┘
                 │  MCP Protocol (stdio or StreamableHTTP)
                 ▼
┌──────────────────────────────────────────────────────────┐
│              jde-mcp-integrity (this server)              │
│                                                          │
│  ┌─────────────────────────────────────────────────────┐ │
│  │  index.ts — MCP Server + Transport                  │ │
│  │  Registers 6 tools, handles stdio/HTTP connections  │ │
│  └────────────────┬────────────────────────────────────┘ │
│                   │                                      │
│  ┌────────────────▼────────────────────────────────────┐ │
│  │  tools/ — 5 Integrity Checks + 1 Summary            │ │
│  │                                                      │ │
│  │  Each tool:                                          │ │
│  │  1. Accepts optional branch filter (Zod validated)   │ │
│  │  2. Queries JDE tables via AIS Data Service          │ │
│  │  3. Performs client-side joins (Map/Set lookups)      │ │
│  │  4. Returns IntegrityResult<T> JSON                  │ │
│  └────────────────┬────────────────────────────────────┘ │
│                   │                                      │
│  ┌────────────────▼────────────────────────────────────┐ │
│  │  services/ais-client.ts                              │ │
│  │  - Basic Auth (Base64 of username:password)          │ │
│  │  - queryTable() → AIS Data Service POST              │ │
│  └────────────────┬────────────────────────────────────┘ │
└───────────────────┼──────────────────────────────────────┘
                    │  HTTPS (Basic Auth)
                    ▼
┌──────────────────────────────────────────────────────────┐
│            JDE AIS REST API Server                        │
│         /{version}/dataservice (POST)                     │
│                                                          │
│  Tables accessed (read-only):                            │
│  ├── F4101  Item Master                                  │
│  ├── F4102  Branch Item Master                           │
│  ├── F41021 Item Location                                │
│  └── F4105  Item Cost                                    │
└──────────────────────────────────────────────────────────┘
```

## Data Flow

1. **MCP Client** sends a tool call (e.g., `jde_integrity_summary`)
2. **index.ts** routes to the registered tool handler
3. **Tool handler** calls `queryTable()` one or more times to fetch data from JDE tables
4. **ais-client.ts** sends POST requests to the JDE AIS Data Service with Basic Auth
5. **Tool handler** performs client-side joins using `Map`/`Set` for O(1) lookups
6. **Tool handler** returns `IntegrityResult<T>` wrapped in MCP content format

## Client-Side Joins

JDE AIS Data Service queries individual tables — it doesn't support SQL JOINs. Each integrity check queries the relevant tables separately, then joins the results in TypeScript.

**Pattern used:**
1. Query Table A → build a `Map<key, value>` or `Set<key>`
2. Query Table B → iterate rows, look up each row's key in the Map/Set
3. Rows that match (or don't match) the expected condition → add to results

This approach was chosen over AIS Orchestrations because:
- No orchestration setup required on the JDE server
- Full control over join logic and error handling
- Easier to test and debug

## Tool Architecture

Each tool file in `src/tools/` exports two things:

- **`registerXxx(server)`** — Registers the MCP tool with name, schema, and handler
- **`fetchXxxData(branch?)`** — The raw query + join logic, returns a typed array

The summary tool (`integrity-summary.ts`) imports all 5 `fetchXxxData()` functions and runs them in parallel via `Promise.all()`.

## Transport Modes

| Mode | Use Case | Endpoint |
|---|---|---|
| `stdio` (default) | Claude Desktop, Claude Code, local dev | Standard input/output |
| `http` | Azure Container Apps, remote deployment | `POST /mcp` + `GET /health` |

## Security

- **No hardcoded credentials** — all secrets via environment variables
- **Basic Auth** — stateless, credentials sent with every AIS request (Base64-encoded, over HTTPS)
- **Read-only** — all tools are read-only queries, no write/mutation operations
- **Non-root Docker user** — container runs as `mcp` user
