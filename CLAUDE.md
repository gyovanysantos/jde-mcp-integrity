# CLAUDE.md — JDE Integrity MCP Server

> This file is auto-loaded by Claude Code at the start of every session.
> It is the operating contract between you and this codebase.

---

## First thing, every session

1. Read `PROJECT.md` — it has the full architecture, all 3 phases, and the decision log
2. Confirm which phase we are working on before writing any code
3. Read the template repo for patterns before creating any new file:
   `https://github.com/gyovanysantos/jde-mcp-server-template`

---

## This repo's identity

**Repo:** `jde-mcp-integrity`
**Purpose:** MCP server exposing JDE inventory integrity checks as callable tools
**Current scope:** Phase 1 — build and deploy the 6 integrity tools
**Phase 2 and 3** live in `PROJECT.md` — read them for context, do not build them yet

---

## Non-negotiable rules

### Security
- Never hardcode credentials, URLs, or passwords anywhere in the code
- All secrets go in environment variables — names defined in `PROJECT.md` section 4
- Never log token values, passwords, or full AIS request bodies containing credentials
- If you see a hardcoded secret anywhere, flag it immediately and stop

### Patterns
- Follow `jde-mcp-server-template` structure exactly — folder layout, AIS call pattern, error handling, Dockerfile, GitHub Actions workflow
- If the template has a pattern for something, use it — do not invent a new one
- If you are unsure whether a pattern exists in the template, ask before creating

### Scope
- Phase 1 only: the 6 read-only tools listed in `PROJECT.md` section 5
- Do not add write/mutation tools
- Do not add scheduling, alerting, or trend logic — that is Phase 3 and lives in a different repo
- Do not build UI or dashboard logic — that is Phase 2 behavior, not server code

### Code quality
- Every tool must handle a missing or invalid `branch` parameter gracefully — return empty array, not an error
- Every JDE AIS failure must return a human-readable error message, not a raw stack trace
- No tool should take more than 15 seconds — if the JDE query is slow, add a timeout and surface it clearly
- Keep tool implementations in separate files, one file per tool — do not pile everything into `index.ts`

---

## Repo structure to follow

```
jde-mcp-integrity/
├── CLAUDE.md                  ← this file
├── PROJECT.md                 ← architecture north star
├── README.md                  ← setup and deployment instructions
├── .env.example               ← env var template, no real values
├── .gitignore
├── Dockerfile                 ← follow template exactly
├── package.json
├── tsconfig.json
├── .github/
│   └── workflows/
│       └── deploy.yml         ← Azure Container Apps deployment
└── src/
    ├── index.ts               ← MCP server entry point, tool registration only
    ├── ais-client.ts          ← JDE AIS REST client, auth, request builder
    ├── tools/
    │   ├── no-primary-location.ts
    │   ├── gl-class-mismatch.ts
    │   ├── item-number-disconnect.ts
    │   ├── negative-qoh.ts
    │   ├── missing-cost.ts
    │   └── integrity-summary.ts
    └── types/
        └── integrity.ts       ← shared TypeScript types for all tool responses
```

---

## JDE AIS call pattern

Follow the template. The shape is always:

```typescript
// Auth — get token once, reuse within session
const token = await aisClient.getToken();

// Data request — use orchestration or direct table I/O
const result = await aisClient.runOrchestration(token, {
  orchestration: '<orchestration-name>',
  inputs: { ... }
});

// Or direct form/table query if no orchestration exists
const result = await aisClient.fetchData(token, {
  formName: 'W4102A',   // example
  query: { ... }
});
```

Do not build a custom HTTP client. Use the pattern from `ais-client.ts` in the template.

---

## Tool response shape

Every tool returns one of these two shapes — no exceptions:

```typescript
// Success
{
  success: true,
  count: number,
  data: <typed array>,
  checked_at: string   // ISO timestamp
}

// Error
{
  success: false,
  error: string,       // human-readable, no stack traces
  checked_at: string
}
```

---

## Environment variables

Defined in `PROJECT.md` section 4. The `.env.example` file must list all of them with placeholder values and a comment for each. Real values never enter the repo.

---

## How to run locally

Document this in `README.md` as you build. Minimum:

```bash
cp .env.example .env
# fill in .env with your JDE demo environment values
npm install
npm run dev
```

---

## Before you open a PR or push to main

- [ ] `npm run build` passes with no errors
- [ ] `npm run lint` passes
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

1. Check `PROJECT.md` first
2. Check the template repo second
3. Ask before inventing — a wrong pattern costs more to undo than a question costs to ask
