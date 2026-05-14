# JDE MCP Integrity Server

MCP server exposing JDE inventory integrity checks as callable tools. Part of the JDE Inventory Integrity product — this is the **data foundation** (Option B) that all other layers consume.

## Prerequisites

- **Node.js 22+**
- **JDE AIS REST API** accessible from your machine
- A JDE service account with read access to F4101, F4102, F41021, F4105

## Quick Start

```bash
# 1. Clone and install
git clone https://github.com/gyovanysantos/jde-mcp-integrity.git
cd jde-mcp-integrity
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your JDE AIS credentials

# 3. Run in development mode (stdio transport)
npm run dev
```

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `JDE_AIS_URL` | Yes | — | JDE AIS REST API base URL (e.g. `https://ais.example.com/jderest`) |
| `JDE_USERNAME` | Yes | — | JDE service account username |
| `JDE_PASSWORD` | Yes | — | JDE service account password |
| `JDE_ENVIRONMENT` | No | `JDV920` | JDE environment code |
| `JDE_ROLE` | No | `*ALL` | JDE role |
| `JDE_API_VERSION` | No | `v2` | AIS API version prefix |
| `TRANSPORT` | No | `stdio` | Transport mode: `stdio` for Claude Desktop/Code, `http` for container deployment |
| `PORT` | No | `3000` | HTTP port (only when `TRANSPORT=http`) |

## Available Tools

### `jde_integrity_summary`
**Start here.** Runs all 5 checks in parallel, returns issue counts. Best for a quick health overview.

### `jde_integrity_no_primary_location`
Items in the Branch Item Master (F4102) with no primary location (LIPBIN='P') in F41021. These items will fail during putaway and picking.

### `jde_integrity_gl_class_mismatch`
Items where GL class differs between Branch Item Master (F4102.IBGLPT) and Item Location (F41021.LIGLPT). Causes inventory to post to wrong GL accounts.

### `jde_integrity_item_number_disconnect`
Items where the 2nd item number (LITM) is inconsistent across F4101, F4102, and F4105. Breaks item searches and integrations.

### `jde_integrity_negative_qoh`
Item locations with negative quantity on hand (LIPQOH < 0). Signals bad adjustments or missing receipts.

### `jde_integrity_missing_cost`
Items missing Frozen (I) or Purchased (P) cost records in F4105. Breaks pricing and inventory valuation.

## Using with Claude Desktop

Add to your Claude Desktop MCP config (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "jde-integrity": {
      "command": "node",
      "args": ["dist/index.js"],
      "cwd": "/path/to/jde-mcp-integrity",
      "env": {
        "JDE_AIS_URL": "https://your-ais-server/jderest",
        "JDE_USERNAME": "your_username",
        "JDE_PASSWORD": "your_password"
      }
    }
  }
}
```

## Docker

```bash
# Build
docker build -t jde-mcp-integrity .

# Run (HTTP mode for container deployment)
docker run -d \
  -p 3000:3000 \
  -e TRANSPORT=http \
  -e JDE_AIS_URL=https://your-ais-server/jderest \
  -e JDE_USERNAME=your_username \
  -e JDE_PASSWORD=your_password \
  jde-mcp-integrity
```

## Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start in development mode with hot reload (stdio) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled server from `dist/` |
| `npm run typecheck` | Type-check without emitting files |

## Project Structure

```
src/
├── index.ts                  ← MCP server entry point, tool registration, transport
├── constants.ts              ← Environment variables, defaults, fail-fast
├── types/
│   ├── ais.ts                ← JDE AIS request/response types
│   └── integrity.ts          ← Integrity tool result types
├── schemas/
│   └── tools.ts              ← Zod input schemas for tool parameters
├── services/
│   └── ais-client.ts         ← JDE AIS REST client (queryTable, Basic Auth)
└── tools/
    ├── no-primary-location.ts
    ├── gl-class-mismatch.ts
    ├── item-number-disconnect.ts
    ├── negative-qoh.ts
    ├── missing-cost.ts
    └── integrity-summary.ts
```
