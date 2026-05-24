# JDE MCP Integrity Server

Python FastMCP server exposing JDE inventory integrity checks as callable tools. This repo is the data foundation for the JDE Inventory Integrity product: agents call these read-only tools, and later dashboard or monitoring layers consume the same MCP surface.

## Prerequisites

- Python 3.12+
- JDE AIS REST API access
- A JDE service account with read access to F4101, F4102, F41021, and F4105

## Quick Start

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

Copy-Item .env.example .env
# Edit .env with your JDE AIS credentials

.\.venv\Scripts\python.exe server.py
```

For HTTP transport:

```powershell
$env:TRANSPORT = "http"
.\.venv\Scripts\python.exe server.py
```

Health check:

```powershell
Invoke-RestMethod http://localhost:3000/health -TimeoutSec 60
```

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `JDE_AIS_URL` | Yes | - | JDE AIS REST API base URL, e.g. `https://ais.example.com/jderest` |
| `JDE_USERNAME` | Yes | - | JDE service account username |
| `JDE_PASSWORD` | Yes | - | JDE service account password |
| `JDE_ENVIRONMENT` | No | `JDV920` | JDE environment code |
| `JDE_ROLE` | No | `*ALL` | JDE role |
| `JDE_API_VERSION` | No | `v2` | AIS API version prefix |
| `TRANSPORT` | No | `stdio` | `stdio` for local MCP clients, `http` for container deployment |
| `PORT` | No | `3000` | HTTP port when `TRANSPORT=http` |
| `AIS_TIMEOUT_SECONDS` | No | `55` | Per-request AIS timeout |
| `TOKEN_REFRESH_SECONDS` | No | `1500` | Token refresh interval; 1500 seconds is 25 minutes |
| `CHARACTER_LIMIT` | No | `50000` | Max response characters before truncating the data array |

## AIS Authentication

The server follows the `jde-ube-analyzer` pattern:

1. On MCP startup, call `/{version}/tokenrequest` using Basic Auth and JSON body with `environment` and `role`.
2. Store the returned AIS token in process memory.
3. Send data requests with the `jde-AIS-Auth` header.
4. Refresh the token every 25 minutes.
5. Logout on MCP shutdown when possible.

Tokens, passwords, and full credential-bearing payloads must never be logged.

## Available Tools

### `jde_integrity_summary`

Runs all 5 checks in parallel and returns issue counts. Start here for a health overview.

### `jde_integrity_no_primary_location`

Items in F4102 with no primary location record (`LIPBIN='P'`) in F41021.

### `jde_integrity_gl_class_mismatch`

Items where the GL class differs between F4102 and F41021.

### `jde_integrity_item_number_disconnect`

Items where the second item number differs across F4101, F4102, and F4105.

### `jde_integrity_negative_qoh`

Item locations in F41021 where quantity on hand is below a threshold. Default threshold is `0`.

### `jde_integrity_missing_cost`

Items in F4102 with no matching cost record in F4105.

## Using With Claude Desktop

Example local stdio config:

```json
{
  "mcpServers": {
    "jde-integrity": {
      "command": "C:\\Users\\gsantos\\Documents\\jde-mcp-integrity\\.venv\\Scripts\\python.exe",
      "args": ["server.py"],
      "cwd": "C:\\Users\\gsantos\\Documents\\jde-mcp-integrity",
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

```powershell
docker build -t jde-mcp-integrity .

docker run -d `
  -p 3000:3000 `
  -e TRANSPORT=http `
  -e JDE_AIS_URL=https://your-ais-server/jderest `
  -e JDE_USERNAME=your_username `
  -e JDE_PASSWORD=your_password `
  jde-mcp-integrity
```

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe tests\test-report-mcpy.py
```

Real AIS smoke tests require valid `.env` credentials and should be run separately from unit tests.

## Project Structure

```text
server.py                  # FastMCP entrypoint, transport, health route, tool registration
config.py                  # Environment-backed config
services/
  ais_client.py            # AIS token auth, token refresh, dataservice queries, pagination
models/
  integrity.py             # Shared success/error response helpers
tools/
  no_primary_location.py
  gl_class_mismatch.py
  item_number_disconnect.py
  negative_qoh.py
  missing_cost.py
  integrity_summary.py
tests/
  test_integrity_helpers.py
  test-report-mcpy.py
  reports/
    test-report-mcpy.html
docs/
  ARCHITECTURE.md
  PROJECT.md
  TECH-STACK.md
  LEARNING.md
  MEMORY.md
```