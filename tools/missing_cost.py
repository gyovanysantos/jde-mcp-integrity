"""Missing cost records integrity check."""

from __future__ import annotations

import asyncio
from typing import Any

from mcp.server.fastmcp import FastMCP

from services.ais_client import query_integrity_table
from tools.common import clean, rows, run_tool


async def fetch_missing_cost_data(branch: str | None = None) -> list[dict[str, Any]]:
    f4102, f4105 = await asyncio.gather(
        query_integrity_table("F4102", ["IBMCU", "IBLITM", "IBITM"]),
        query_integrity_table("F4105", ["COMCU", "COITM", "COLEDG"]),
    )

    cost_set = {f"{clean(row.get('F4105_MCU'))}_{clean(row.get('F4105_ITM'))}" for row in rows(f4105)}

    results: list[dict[str, Any]] = []
    for row in rows(f4102):
        mcu = clean(row.get("F4102_MCU"))
        if branch and mcu != branch:
            continue
        itm = clean(row.get("F4102_ITM"))
        if f"{mcu}_{itm}" not in cost_set:
            results.append({
                "branch": mcu,
                "item_number": clean(row.get("F4102_LITM")),
                "missing_frozen": True,
                "missing_purchased": True,
            })
    return results


def register(mcp: FastMCP) -> None:
    @mcp.tool(
        name="jde_integrity_missing_cost",
        description="Finds F4102 branch items that have no matching cost record in F4105.",
        annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": True},
    )
    async def jde_integrity_missing_cost(branch: str | None = None) -> str:
        return await run_tool("Failed to check missing cost records", fetch_missing_cost_data, branch)