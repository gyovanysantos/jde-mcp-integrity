"""GL class mismatch integrity check."""

from __future__ import annotations

import asyncio
from typing import Any

from mcp.server.fastmcp import FastMCP

from services.ais_client import query_integrity_table
from tools.common import clean, rows, run_tool


async def fetch_gl_class_mismatch_data(branch: str | None = None) -> list[dict[str, Any]]:
    f4102, f41021 = await asyncio.gather(
        query_integrity_table("F4102", ["IBMCU", "IBLITM", "IBITM", "IBGLPT"]),
        query_integrity_table("F41021", ["LIMCU", "LIITM", "LIGLPT"]),
    )

    location_gl_map: dict[str, set[str]] = {}
    for row in rows(f41021):
        mcu = clean(row.get("F41021_MCU"))
        if branch and mcu != branch:
            continue
        itm = clean(row.get("F41021_ITM"))
        gl_class = clean(row.get("F41021_GLPT"))
        location_gl_map.setdefault(f"{mcu}_{itm}", set()).add(gl_class)

    results: list[dict[str, Any]] = []
    for row in rows(f4102):
        mcu = clean(row.get("F4102_MCU"))
        if branch and mcu != branch:
            continue
        itm = clean(row.get("F4102_ITM"))
        branch_gl = clean(row.get("F4102_GLPT"))
        for location_gl in location_gl_map.get(f"{mcu}_{itm}", set()):
            if branch_gl != location_gl:
                results.append({
                    "branch": mcu,
                    "item_number": clean(row.get("F4102_LITM")),
                    "short_item": int(float(itm or 0)),
                    "branch_gl_class": branch_gl,
                    "location_gl_class": location_gl,
                })
    return results


def register(mcp: FastMCP) -> None:
    @mcp.tool(
        name="jde_integrity_gl_class_mismatch",
        description="Finds F4102 branch item GL classes that differ from F41021 item location GL classes.",
        annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": True},
    )
    async def jde_integrity_gl_class_mismatch(branch: str | None = None) -> str:
        return await run_tool("Failed to check GL class mismatches", fetch_gl_class_mismatch_data, branch)