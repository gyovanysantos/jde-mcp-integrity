"""Inventory integrity summary tool."""

from __future__ import annotations

import asyncio
from typing import Any

from mcp.server.fastmcp import FastMCP

from models.integrity import checked_at, tool_error, tool_success
from services.ais_client import query_integrity_table
from tools.common import clean, number, rows


async def fetch_integrity_summary_data(branch: str | None = None) -> list[dict[str, Any]]:
    f4101, f4102, f41021, f4105 = await asyncio.gather(
        query_integrity_table("F4101", ["IMITM", "IMLITM"]),
        query_integrity_table("F4102", ["IBMCU", "IBLITM", "IBITM", "IBGLPT"]),
        query_integrity_table("F41021", ["LIMCU", "LIITM", "LIPBIN", "LIGLPT", "LILOCN", "LILOTN", "LIPQOH"]),
        query_integrity_table("F4105", ["COMCU", "COITM", "COLITM", "COLEDG"]),
    )

    f4101_rows = rows(f4101)
    f4102_rows = rows(f4102)
    f41021_rows = rows(f41021)
    f4105_rows = rows(f4105)

    primary_set: set[str] = set()
    location_gl_map: dict[str, set[str]] = {}
    negative_qoh = 0
    for row in f41021_rows:
        mcu = clean(row.get("F41021_MCU"))
        itm = clean(row.get("F41021_ITM"))
        if clean(row.get("F41021_PBIN")) == "P" and (not branch or mcu == branch):
            primary_set.add(f"{mcu}_{itm}")
        if not branch or mcu == branch:
            location_gl_map.setdefault(f"{mcu}_{itm}", set()).add(clean(row.get("F41021_GLPT")))
            if number(row.get("F41021_PQOH")) < 0:
                negative_qoh += 1

    cost_set = {f"{clean(row.get('F4105_MCU'))}_{clean(row.get('F4105_ITM'))}" for row in f4105_rows}
    branch_item_map: dict[str, str] = {}
    for row in f4102_rows:
        branch_item_map.setdefault(clean(row.get("F4102_ITM")), clean(row.get("F4102_LITM")))

    cost_item_map: dict[str, str] = {}
    for row in f4105_rows:
        cost_item_map.setdefault(clean(row.get("F4105_ITM")), clean(row.get("F4105_LITM")))

    no_primary = 0
    gl_mismatch = 0
    missing_cost = 0
    for row in f4102_rows:
        mcu = clean(row.get("F4102_MCU"))
        if branch and mcu != branch:
            continue
        itm = clean(row.get("F4102_ITM"))
        key = f"{mcu}_{itm}"
        if key not in primary_set:
            no_primary += 1
        if key not in cost_set:
            missing_cost += 1
        branch_gl = clean(row.get("F4102_GLPT"))
        for location_gl in location_gl_map.get(key, set()):
            if branch_gl != location_gl:
                gl_mismatch += 1

    item_disconnect = 0
    for row in f4101_rows:
        itm = clean(row.get("F4101_ITM"))
        master_item = clean(row.get("F4101_LITM"))
        branch_item = branch_item_map.get(itm, "")
        cost_item = cost_item_map.get(itm, "")
        if (branch_item and master_item != branch_item) or (cost_item and master_item != cost_item):
            item_disconnect += 1

    return [{
        "no_primary_location": no_primary,
        "gl_class_mismatches": gl_mismatch,
        "item_number_disconnects": item_disconnect,
        "negative_qoh": negative_qoh,
        "missing_cost": missing_cost,
        "checked_at": checked_at(),
    }]


def register(mcp: FastMCP) -> None:
    @mcp.tool(
        name="jde_integrity_summary",
        description="Runs all five inventory integrity checks and returns a count for each issue type.",
        annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": True},
    )
    async def jde_integrity_summary(branch: str | None = None) -> str:
        try:
            return tool_success(await fetch_integrity_summary_data(branch))
        except Exception as exc:
            return tool_error(f"Failed to run integrity summary: {exc}")