"""Items without primary location integrity check."""

from __future__ import annotations

import asyncio
from typing import Any

from mcp.server.fastmcp import FastMCP

from services.ais_client import query_integrity_table
from tools.common import clean, rows, run_tool


async def fetch_no_primary_location_data(branch: str | None = None) -> list[dict[str, Any]]:
    f4102, f41021 = await asyncio.gather(
        query_integrity_table("F4102", ["IBMCU", "IBLITM", "IBITM"]),
        query_integrity_table("F41021", ["LIMCU", "LIITM", "LIPBIN"]),
    )

    primary_set: set[str] = set()
    for row in rows(f41021):
        if clean(row.get("F41021_PBIN")) != "P":
            continue
        mcu = clean(row.get("F41021_MCU"))
        if branch and mcu != branch:
            continue
        itm = clean(row.get("F41021_ITM"))
        primary_set.add(f"{mcu}_{itm}")

    results: list[dict[str, Any]] = []
    for row in rows(f4102):
        mcu = clean(row.get("F4102_MCU"))
        if branch and mcu != branch:
            continue
        itm = clean(row.get("F4102_ITM"))
        if f"{mcu}_{itm}" not in primary_set:
            results.append({
                "branch": mcu,
                "item_number": clean(row.get("F4102_LITM")),
                "short_item": int(float(itm or 0)),
            })
    return results


def register(mcp: FastMCP) -> None:
    @mcp.tool(
        name="jde_integrity_no_primary_location",
        description="Finds F4102 branch items that have no primary location record (LIPBIN='P') in F41021.",
        annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": True},
    )
    async def jde_integrity_no_primary_location(branch: str | None = None) -> str:
        return await run_tool(
            "Failed to check items without primary location",
            fetch_no_primary_location_data,
            branch,
        )