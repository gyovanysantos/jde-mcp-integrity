"""Item number disconnect integrity check."""

from __future__ import annotations

import asyncio
from typing import Any

from mcp.server.fastmcp import FastMCP

from services.ais_client import query_integrity_table
from tools.common import clean, rows, run_tool


async def fetch_item_number_disconnect_data() -> list[dict[str, Any]]:
    f4101, f4102, f4105 = await asyncio.gather(
        query_integrity_table("F4101", ["IMITM", "IMLITM"]),
        query_integrity_table("F4102", ["IBITM", "IBLITM"]),
        query_integrity_table("F4105", ["COITM", "COLITM"]),
    )

    branch_item_map: dict[str, str] = {}
    for row in rows(f4102):
        itm = clean(row.get("F4102_ITM"))
        branch_item_map.setdefault(itm, clean(row.get("F4102_LITM")))

    cost_item_map: dict[str, str] = {}
    for row in rows(f4105):
        itm = clean(row.get("F4105_ITM"))
        cost_item_map.setdefault(itm, clean(row.get("F4105_LITM")))

    results: list[dict[str, Any]] = []
    for row in rows(f4101):
        itm = clean(row.get("F4101_ITM"))
        master_item = clean(row.get("F4101_LITM"))
        branch_item = branch_item_map.get(itm, "")
        cost_item = cost_item_map.get(itm, "")
        if (branch_item and master_item != branch_item) or (cost_item and master_item != cost_item):
            results.append({
                "short_item": int(float(itm or 0)),
                "master_item": master_item,
                "branch_item": branch_item or master_item,
                "cost_item": cost_item or master_item,
            })
    return results


def register(mcp: FastMCP) -> None:
    @mcp.tool(
        name="jde_integrity_item_number_disconnect",
        description="Finds items where the second item number differs across F4101, F4102, and F4105.",
        annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": True},
    )
    async def jde_integrity_item_number_disconnect() -> str:
        return await run_tool("Failed to check item number disconnects", fetch_item_number_disconnect_data)