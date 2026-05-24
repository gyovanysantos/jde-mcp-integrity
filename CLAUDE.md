# CLAUDE.md — JDE Integrity MCP Server

> This file is auto-loaded by Claude Code at the start of every session.
> It is the operating contract between you and this codebase.

---

## First thing, every session

1. Read `docs/PROJECT.md` — it has the full architecture, all 3 phases, and the decision log
2. Confirm which phase we are working on before writing any code
3. Read the Python reference repo for patterns before creating new server/runtime files:
  `https://github.com/cl-aida/jde-ube-analyzer`

---

## This repo's identity

**Repo:** `jde-mcp-integrity`
**Purpose:** MCP server exposing JDE inventory integrity checks as callable tools
**Current scope:** Phase 1 — build and deploy the 6 integrity tools
**Phase 2 and 3** live in `docs/PROJECT.md` — read them for context, do not build them yet

---

## Non-negotiable rules

### Security
- Never hardcode credentials, URLs, or passwords anywhere in the code
- All secrets go in environment variables — names defined in `docs/PROJECT.md` section 4
- Never log token values, passwords, or full AIS request bodies containing credentials
- If you see a hardcoded secret anywhere, flag it immediately and stop

### Patterns
- Follow `jde-ube-analyzer` Python FastMCP structure — folder layout, AIS token pattern, error handling, Dockerfile, GitHub Actions workflow
- If the analyzer repo has a pattern for something, use it — do not invent a new one
- If you are unsure whether a pattern exists in the template, ask before creating

### Scope
- Phase 1 only: the 6 read-only tools listed in `docs/PROJECT.md` section 5
- Do not add write/mutation tools
- Do not add scheduling, alerting, or trend logic — that is Phase 3 and lives in a different repo
- Do not build UI or dashboard logic — that is Phase 2 behavior, not server code

### Code quality
- Every tool must handle a missing or invalid `branch` parameter gracefully — return empty array, not an error
- Every JDE AIS failure must return a human-readable error message, not a raw stack trace
- No tool should take more than 15 seconds — if the JDE query is slow, add a timeout and surface it clearly
- Keep tool implementations in separate files, one file per tool — do not pile everything into `server.py`

---

## Repo structure to follow

```
jde-mcp-integrity/
├── CLAUDE.md                  ← this file
├── README.md                  ← setup and deployment instructions
├── .env.example               ← env var template, no real values
├── .gitignore
├── Dockerfile                 ← follow template exactly
├── requirements.txt
├── .github/
│   └── workflows/
│       └── deploy.yml         ← Azure Container Apps deployment
├── docs/
│   ├── PROJECT.md             ← architecture north star
│   ├── ARCHITECTURE.md
│   ├── TECH-STACK.md
│   ├── LEARNING.md
│   └── MEMORY.md
├── server.py                  ← MCP server entry point, health route, tool registration only
├── config.py                  ← environment validation and defaults
├── services/
│   └── ais_client.py          ← JDE AIS REST client, token auth, request builder
├── models/
│   └── integrity.py           ← shared response helpers
└── tools/
  ├── no_primary_location.py
  ├── gl_class_mismatch.py
  ├── item_number_disconnect.py
  ├── negative_qoh.py
  ├── missing_cost.py
  └── integrity_summary.py
```

---

## JDE AIS call pattern

Follow the Python analyzer token pattern. The shape is always:

```python
# Startup auth — Basic Auth only for tokenrequest
token = await login()

# Data request — token header for dataservice calls
result = await query_table("F4102", max_rows=100000)
```

Basic Auth is used only to acquire the AIS token. Subsequent requests use the `jde-AIS-Auth` header. Use `services/ais_client.py`; do not create a second AIS client.

---

## Tool response shape

Every tool returns one of these two shapes — no exceptions:

```json
{
  "success": true,
  "count": 0,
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

---

## Environment variables

Defined in `docs/PROJECT.md` section 4. The `.env.example` file must list all of them with placeholder values and a comment for each. Real values never enter the repo.

---

## How to run locally

Document this in `README.md` as you build. Minimum:

```powershell
cp .env.example .env
# fill in .env with your JDE demo environment values
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server.py
```

---

## Before you open a PR or push to main

- [ ] `python -m pytest` passes with no errors
- [ ] Python files compile with `python -m compileall server.py services tools models tests`
- [ ] No hardcoded credentials
- [ ] `.env.example` is up to date
- [ ] All 6 tools return valid JSON against the JDE test environment
- [ ] `README.md` reflects any setup changes

---

## Useful context for JDE queries

- **Business data lives in the business data schema** — default `testdta` in demo, customer-specific in prod. Schema name comes from env var, not hardcoded.
- **F4102** = Branch Item Master (item + branch combination)
- **F41021** = Item Location (item + branch + location)
- **F4101** = Item Master (item master record)
- **F4105** = Item Cost (frozen and purchased cost records, `COCSIN` field = cost type)
- **LIPBIN = 'P'** = Primary location flag in F41021
- **COCSIN = 'I'** = Frozen cost, **'P'** = Purchased cost in F4105

---

## What to do if you are unsure

1. Check `docs/PROJECT.md` first
2. Check the analyzer repo second
3. Ask before inventing — a wrong pattern costs more to undo than a question costs to ask
