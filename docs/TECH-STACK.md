# Tech Stack

## Runtime & Language

| Technology | Version | Why |
|---|---|---|
| Python | 3.12 target | Matches the `jde-ube-analyzer` MCP pattern and keeps server/tool code concise. Docker uses `python:3.12-slim`. |
| Type hints | Built-in | Keeps tool data shapes readable without adding a heavy validation layer during the migration. |

## MCP

| Technology | Version | Why |
|---|---|---|
| `mcp` | `>=1.12.0,<2.0.0` | Official Python MCP SDK. Provides `FastMCP`, tool decorators, stdio transport, Streamable HTTP transport, and custom routes. |
| FastMCP | From `mcp` | Mirrors `jde-ube-analyzer`: `server.py` creates one FastMCP app, registers tools, and exposes `/health`. |

## JDE Integration

| Technology | Version | Why |
|---|---|---|
| JDE AIS REST API | v2 default | Oracle JDE REST surface used for token login and Data Service table reads. |
| AIS token auth | JSON token | Basic Auth is used only for `/tokenrequest`; all data calls use `jde-AIS-Auth`, matching `jde-ube-analyzer`. |
| `httpx` | `>=0.27.0,<1.0.0` | Async HTTP client with request timeouts. Used for AIS token, logout, and dataservice calls. |

## Configuration

| Technology | Version | Why |
|---|---|---|
| `python-dotenv` | `>=1.0.1,<2.0.0` | Loads local `.env` while allowing real environment variables to override file values. |
| Environment variables | - | Keeps credentials and deployment config out of source control. |

## Testing

| Technology | Version | Why |
|---|---|---|
| `pytest` | `>=8.0.0,<9.0.0` | Unit and smoke test runner. |
| `pytest-asyncio` | `>=0.23.0,<1.0.0` | Supports async tool/service tests as the Python surface grows. |

## Container & Deployment

| Technology | Version | Why |
|---|---|---|
| Docker | `python:3.12-slim` | Small Python runtime image. Installs only `requirements.txt`, runs as non-root `mcp`, exposes port 3000. |
| Azure Container Apps | Target | Intended deployment platform for HTTP transport and health checks. |

## Migration Status

The old Node.js/TypeScript runtime has been removed after Python MCP parity was proven with unit tests, Docker validation, MCP `tools/list`, and the 20-question real AIS report run.