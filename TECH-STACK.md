# Tech Stack

## Runtime & Language

| Technology | Version | Why |
|---|---|---|
| **Node.js** | 22 (LTS) | Template standard. Alpine-based for small Docker images. Native ESM support. |
| **TypeScript** | ^5.6.0 | Type safety for JDE column names and AIS response shapes. Catches mismatches at compile time. |

## MCP (Model Context Protocol)

| Technology | Version | Why |
|---|---|---|
| **@modelcontextprotocol/sdk** | ^1.12.0 | Official MCP SDK. Provides `McpServer`, `StdioServerTransport`, `StreamableHTTPServerTransport`. |

## Web Framework

| Technology | Version | Why |
|---|---|---|
| **Express** | ^4.21.0 | HTTP transport for container deployment. Hosts `POST /mcp` (StreamableHTTP) and `GET /health`. Only used when `TRANSPORT=http`. |

## Validation

| Technology | Version | Why |
|---|---|---|
| **Zod** | ^3.23.0 | Schema validation for MCP tool inputs. MCP SDK uses Zod natively for `inputSchema`. |

## JDE Integration

| Technology | Version | Why |
|---|---|---|
| **JDE AIS REST API** | v2 | Oracle's official REST API for JDE EnterpriseOne. We use the Data Service endpoint for table queries. |
| **Basic Auth** | — | Stateless authentication. Base64 of `username:password` sent with every request over HTTPS. |
| **node:http / node:https** | Built-in | No external HTTP library needed. Template pattern uses Node's built-in modules. |

## Development Tools

| Technology | Version | Why |
|---|---|---|
| **tsx** | ^4.19.0 | TypeScript execution with hot reload for development (`npm run dev`). |
| **shx** | ^0.4.0 | Cross-platform shell commands in npm scripts. |
| **@types/node** | ^22.0.0 | TypeScript definitions for Node.js 22 APIs. |
| **@types/express** | ^5.0.0 | TypeScript definitions for Express. |

## Container & Deployment

| Technology | Version | Why |
|---|---|---|
| **Docker** | Multi-stage | Alpine-based images. Builder stage compiles TS, production stage runs only compiled JS. Non-root `mcp` user. |
| **Azure Container Apps** | — | Target deployment platform (CI/CD to be added later). |
