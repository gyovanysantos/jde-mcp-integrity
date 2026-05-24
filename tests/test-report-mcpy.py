r"""Run the Python MCP server through the embedded 20-question report set.

Usage:
    .\.venv\Scripts\python.exe tests\test-report-mcpy.py
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import html
import json
import time
from typing import Any

import httpx


MCP_URL = "http://localhost:3000/mcp"
HEALTH_URL = "http://localhost:3000/health"
REPORT_PATH = "tests/reports/test-report-mcpy.html"
REQUEST_TIMEOUT_SECONDS = 120


@dataclass(frozen=True)
class TestCase:
    question: str
    tool: str
    args: dict[str, Any]


@dataclass
class TestResult:
    question: str
    tool: str
    args: dict[str, Any]
    success: bool
    count: int | None
    error: str | None
    duration_ms: int
    sample: list[Any] | None


TEST_CASES = [
    TestCase("Which items don't have a primary location set up?", "jde_integrity_no_primary_location", {}),
    TestCase("Show me items in branch 100 that are missing a primary location.", "jde_integrity_no_primary_location", {"branch": "100"}),
    TestCase("Are there any items that would fail putaway because they have no primary bin?", "jde_integrity_no_primary_location", {}),
    TestCase("List all branch/item combinations without a primary location in the warehouse.", "jde_integrity_no_primary_location", {}),
    TestCase("Do any items have a different GL class between branch master and item location?", "jde_integrity_gl_class_mismatch", {}),
    TestCase("Check if there are GL posting mismatches in branch 30.", "jde_integrity_gl_class_mismatch", {"branch": "30"}),
    TestCase("Are there items where F4102 and F41021 disagree on GL class?", "jde_integrity_gl_class_mismatch", {}),
    TestCase("Will any transactions post to the wrong GL account because of class mismatches?", "jde_integrity_gl_class_mismatch", {}),
    TestCase("Are there items where the 2nd item number doesn't match across F4101, F4102, and F4105?", "jde_integrity_item_number_disconnect", {}),
    TestCase("Show me item number inconsistencies in the system.", "jde_integrity_item_number_disconnect", {}),
    TestCase("Which items would fail a search because their item numbers are out of sync?", "jde_integrity_item_number_disconnect", {}),
    TestCase("Which items have negative quantity on hand?", "jde_integrity_negative_qoh", {}),
    TestCase("Show me all locations with negative inventory.", "jde_integrity_negative_qoh", {}),
    TestCase("Are there items with QOH below -10?", "jde_integrity_negative_qoh", {"threshold": -10}),
    TestCase("List negative on-hand quantities in branch 100.", "jde_integrity_negative_qoh", {"branch": "100"}),
    TestCase("Which items have no cost records at all?", "jde_integrity_missing_cost", {}),
    TestCase("Are there items that would price at $0 because they have no cost setup?", "jde_integrity_missing_cost", {}),
    TestCase("Check branch 30 for items without cost records.", "jde_integrity_missing_cost", {"branch": "30"}),
    TestCase("Give me an overall inventory health check.", "jde_integrity_summary", {}),
    TestCase("Run the integrity summary for branch 100 only.", "jde_integrity_summary", {"branch": "100"}),
]


TOOL_META = {
    "jde_integrity_no_primary_location": {
        "label": "No Primary Location",
        "description": "Finds items in F4102 that have no corresponding primary location (PBIN='P') in F41021.",
    },
    "jde_integrity_gl_class_mismatch": {
        "label": "GL Class Mismatch",
        "description": "Detects items where GLPT differs between F4102 and F41021, which could post transactions to incorrect GL accounts.",
    },
    "jde_integrity_item_number_disconnect": {
        "label": "Item Number Disconnect",
        "description": "Identifies items where LITM is inconsistent across F4101, F4102, and F4105.",
    },
    "jde_integrity_negative_qoh": {
        "label": "Negative Quantity on Hand",
        "description": "Finds F41021 locations where quantity on hand is negative or below the requested threshold.",
    },
    "jde_integrity_missing_cost": {
        "label": "Missing Cost Records",
        "description": "Identifies F4102 branch/item combinations with no matching cost record in F4105.",
    },
    "jde_integrity_summary": {
        "label": "Integrity Summary",
        "description": "Runs all five integrity checks and returns aggregate issue counts.",
    },
}


def mcp_call(client: httpx.Client, session_id: str | None, method: str, params: dict[str, Any] | None, call_id: int) -> tuple[dict[str, Any], str | None]:
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    if session_id:
        headers["Mcp-Session-Id"] = session_id
    body: dict[str, Any] = {"jsonrpc": "2.0", "id": call_id, "method": method}
    if params is not None:
        body["params"] = params

    response = client.post(MCP_URL, headers=headers, json=body)
    response.raise_for_status()
    new_session_id = response.headers.get("Mcp-Session-Id", session_id)
    payload = response.json()
    if "error" in payload:
        raise RuntimeError(payload["error"].get("message", json.dumps(payload["error"])))
    return payload, new_session_id


def parse_tool_payload(payload: dict[str, Any]) -> dict[str, Any]:
    result = payload.get("result", {})
    structured = result.get("structuredContent")
    if isinstance(structured, dict) and isinstance(structured.get("result"), str):
        return json.loads(structured["result"])

    content = result.get("content", [])
    if isinstance(content, list) and content:
        text = content[0].get("text") if isinstance(content[0], dict) else None
        if isinstance(text, str):
            return json.loads(text)

    direct = result.get("result")
    if isinstance(direct, str):
        return json.loads(direct)

    raise RuntimeError(f"Unexpected MCP tool response shape: {json.dumps(payload)[:500]}")


def run_tests() -> list[TestResult]:
    results: list[TestResult] = []
    with httpx.Client(timeout=REQUEST_TIMEOUT_SECONDS) as client:
        health = client.get(HEALTH_URL)
        health.raise_for_status()

        _, session_id = mcp_call(
            client,
            None,
            "initialize",
            {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "test-report-mcpy", "version": "1.0.0"},
            },
            1,
        )
        mcp_call(client, session_id, "tools/list", {}, 2)

        for index, case in enumerate(TEST_CASES, start=3):
            print(f"{case.tool} - {case.question[:65]}...", end=" ", flush=True)
            started = time.perf_counter()
            try:
                payload, session_id = mcp_call(
                    client,
                    session_id,
                    "tools/call",
                    {"name": case.tool, "arguments": case.args},
                    index,
                )
                parsed = parse_tool_payload(payload)
                elapsed = int((time.perf_counter() - started) * 1000)
                data = parsed.get("data") if isinstance(parsed.get("data"), list) else []
                result = TestResult(
                    question=case.question,
                    tool=case.tool,
                    args=case.args,
                    success=bool(parsed.get("success", True)),
                    count=parsed.get("count", len(data)),
                    error=parsed.get("error"),
                    duration_ms=elapsed,
                    sample=data[:3],
                )
                results.append(result)
                print(f"PASS {result.count} rows ({elapsed / 1000:.1f}s)")
            except Exception as exc:
                elapsed = int((time.perf_counter() - started) * 1000)
                results.append(TestResult(case.question, case.tool, case.args, False, None, str(exc), elapsed, None))
                print(f"FAIL {exc} ({elapsed / 1000:.1f}s)")
    return results


def esc(value: Any) -> str:
    return html.escape(str(value), quote=True)


def build_html(results: list[TestResult]) -> str:
    tool_order = list(TOOL_META.keys())
    total = len(results)
    passed = sum(1 for result in results if result.success)
    failed = total - passed
    duration_ms = sum(result.duration_ms for result in results)
    generated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    nav = "".join(f'<a href="#tool-{idx}">{esc(TOOL_META[tool]["label"])}</a>' for idx, tool in enumerate(tool_order))
    sections = []
    for idx, tool in enumerate(tool_order):
        meta = TOOL_META[tool]
        tool_results = [result for result in results if result.tool == tool]
        all_passed = all(result.success for result in tool_results)
        rows_html = []
        for row_index, result in enumerate(tool_results, start=1):
            status = '<span class="badge pass">PASS</span>' if result.success else '<span class="badge fail">FAIL</span>'
            count = f"{result.count:,}" if result.count is not None else "-"
            args = f'<code class="args">{esc(json.dumps(result.args))}</code>' if result.args else '<code class="args">{}</code>'
            error = f'<div class="error-msg">{esc(result.error)}</div>' if result.error else ""
            sample = ""
            if result.sample:
                sample = f'<details class="sample-details"><summary>Sample data ({len(result.sample)} rows)</summary><pre>{esc(json.dumps(result.sample, indent=2))}</pre></details>'
            rows_html.append(f"""
            <tr class="{'row-fail' if not result.success else ''}">
              <td class="row-num">{row_index}</td>
              <td class="question-cell"><div class="question-text">&quot;{esc(result.question)}&quot;</div>{args}{error}{sample}</td>
              <td class="status-cell">{status}</td>
              <td class="count-cell">{count}</td>
              <td class="duration-cell">{result.duration_ms / 1000:.1f}s</td>
            </tr>""")

        section_status = '<span class="section-badge section-pass">ALL PASS</span>' if all_passed else '<span class="section-badge section-fail">HAS FAILURES</span>'
        sections.append(f"""
        <section class="tool-section" id="tool-{idx}">
          <div class="tool-header">
            <div class="tool-title-row"><h2>{esc(meta['label'])}</h2>{section_status}</div>
            <p class="tool-desc">{esc(meta['description'])}</p>
            <code class="tool-id">{esc(tool)}</code>
          </div>
          <table class="results-table">
            <thead><tr><th class="th-num">#</th><th>Question</th><th class="th-status">Status</th><th class="th-count">Count</th><th class="th-duration">Time</th></tr></thead>
            <tbody>{''.join(rows_html)}</tbody>
          </table>
        </section>""")

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JDE Integrity MCP Python - Test Report</title>
  <style>
    :root {{
      --amber-50: #fff8eb; --amber-100: #ffedc7; --amber-300: #f7c46c; --amber-500: #d9822b; --amber-700: #8f4b12;
      --ink-50: #f8f7f4; --ink-100: #eeebe4; --ink-200: #ded8cc; --ink-400: #8b8172; --ink-700: #403a32; --ink-900: #1f1a16;
      --green-100: #dcfce7; --green-700: #15803d; --red-100: #fee2e2; --red-700: #b91c1c;
    }}
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{ font-family: 'Segoe UI', system-ui, sans-serif; background: var(--ink-50); color: var(--ink-700); line-height: 1.6; }}
    .container {{ max-width: 1120px; margin: 0 auto; padding: 2rem 1.5rem; }}
    .report-header {{ background: linear-gradient(135deg, var(--amber-500), var(--amber-700)); color: white; padding: 2rem; border-radius: 10px; margin-bottom: 1.5rem; }}
    .report-header h1 {{ font-size: 1.7rem; margin-bottom: .35rem; }}
    .subtitle {{ opacity: .92; }}
    .stats-row {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }}
    .stat-card {{ background: white; border: 1px solid var(--ink-100); border-radius: 8px; padding: 1rem 1.25rem; }}
    .stat-label {{ font-size: .75rem; text-transform: uppercase; color: var(--ink-400); font-weight: 700; }}
    .stat-value {{ font-size: 1.8rem; font-weight: 750; color: var(--ink-900); }}
    .stat-card.pass .stat-value {{ color: var(--green-700); }} .stat-card.fail .stat-value {{ color: var(--red-700); }} .stat-card.time .stat-value {{ color: var(--amber-700); }}
    .tool-nav {{ display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: 1.5rem; }}
    .tool-nav a {{ background: var(--amber-100); color: var(--amber-700); text-decoration: none; border-radius: 999px; padding: .35rem .85rem; font-size: .85rem; font-weight: 650; }}
    .tool-section {{ background: white; border: 1px solid var(--ink-100); border-radius: 8px; margin-bottom: 1.25rem; overflow: hidden; }}
    .tool-header {{ padding: 1.25rem; background: var(--amber-50); border-bottom: 1px solid var(--ink-100); }}
    .tool-title-row {{ display: flex; align-items: center; gap: .75rem; margin-bottom: .4rem; }}
    .tool-header h2 {{ font-size: 1.15rem; color: var(--ink-900); }}
    .tool-desc {{ font-size: .9rem; margin-bottom: .5rem; }}
    .tool-id, .args {{ font-family: 'Cascadia Code', Consolas, monospace; font-size: .75rem; background: var(--ink-100); color: var(--ink-700); padding: .14rem .45rem; border-radius: 4px; }}
    .badge, .section-badge {{ display: inline-block; padding: .15rem .55rem; border-radius: 6px; font-size: .7rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }}
    .pass, .section-pass {{ background: var(--green-100); color: var(--green-700); }} .fail, .section-fail {{ background: var(--red-100); color: var(--red-700); }}
    .results-table {{ width: 100%; border-collapse: collapse; }}
    th {{ text-align: left; padding: .7rem .9rem; color: var(--ink-400); font-size: .75rem; text-transform: uppercase; border-bottom: 1px solid var(--ink-100); background: var(--ink-50); }}
    td {{ padding: .75rem .9rem; border-bottom: 1px solid var(--ink-100); vertical-align: top; font-size: .9rem; }}
    tr:last-child td {{ border-bottom: none; }} .row-fail {{ background: #fff5f5; }}
    .row-num, .status-cell {{ text-align: center; }} .count-cell, .duration-cell {{ text-align: right; font-variant-numeric: tabular-nums; }}
    .question-text {{ font-style: italic; margin-bottom: .35rem; color: var(--ink-900); }}
    .error-msg {{ margin-top: .5rem; color: var(--red-700); font-weight: 650; }}
    details {{ margin-top: .6rem; }} pre {{ overflow-x: auto; background: var(--ink-50); border: 1px solid var(--ink-100); border-radius: 6px; padding: .75rem; margin-top: .4rem; font-size: .75rem; }}
  </style>
</head>
<body>
  <main class="container">
    <header class="report-header">
      <h1>JDE Integrity MCP Python Test Report</h1>
    <p class="subtitle">Generated {esc(generated_at)} using Python FastMCP HTTP transport and the embedded 20-question report set.</p>
    </header>
    <section class="stats-row">
      <div class="stat-card"><div class="stat-label">Total Tests</div><div class="stat-value">{total}</div></div>
      <div class="stat-card pass"><div class="stat-label">Passed</div><div class="stat-value">{passed}</div></div>
      <div class="stat-card fail"><div class="stat-label">Failed</div><div class="stat-value">{failed}</div></div>
      <div class="stat-card time"><div class="stat-label">Total Time</div><div class="stat-value">{duration_ms / 1000:.1f}s</div></div>
    </section>
    <nav class="tool-nav">{nav}</nav>
    {''.join(sections)}
  </main>
</body>
</html>
"""


def main() -> None:
    results = run_tests()
    report = build_html(results)
    with open(REPORT_PATH, "w", encoding="utf-8") as handle:
        handle.write(report)
    passed = sum(1 for result in results if result.success)
    print(f"Report saved to {REPORT_PATH}: {passed}/{len(results)} passed")


if __name__ == "__main__":
    main()