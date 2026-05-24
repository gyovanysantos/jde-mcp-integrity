"""Negative quantity on hand integrity check."""

from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import FastMCP

from services.ais_client import query_integrity_table
from tools.common import clean, number, rows, run_tool


async def fetch_negative_qoh_data(branch: str | None = None, threshold: float = 0) -> list[dict[str, Any]]:
    f41021 = await query_integrity_table("F41021", ["LIMCU", "LIITM", "LILOCN", "LILOTN", "LIPQOH"])
    negative_rows = []
    for row in rows(f41021):
        qoh = number(row.get("F41021_PQOH"))
        if qoh >= threshold:
            continue
        mcu = clean(row.get("F41021_MCU"))
        if branch and mcu != branch:
            continue
        negative_rows.append(row)

    if not negative_rows:
        return []

    f4101 = await query_integrity_table("F4101", ["IMITM", "IMLITM"])
    item_name_map = {clean(row.get("F4101_ITM")): clean(row.get("F4101_LITM")) for row in rows(f4101)}

    results: list[dict[str, Any]] = []
    for row in negative_rows:
        itm = clean(row.get("F41021_ITM"))
        results.append({
            "branch": clean(row.get("F41021_MCU")),
            "item_number": item_name_map.get(itm, itm),
            "short_item": int(float(itm or 0)),
            "location": clean(row.get("F41021_LOCN")),
            "lot": clean(row.get("F41021_LOTN")),
            "qoh": number(row.get("F41021_PQOH")),
        })
    return results


def register(mcp: FastMCP) -> None:
    @mcp.tool(
        name="jde_integrity_negative_qoh",
        description="Finds F41021 item locations where quantity on hand is below a threshold, defaulting to 0.",
        annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": True},
    )
    async def jde_integrity_negative_qoh(branch: str | None = None, threshold: float = 0) -> str:
        return await run_tool("Failed to check negative QOH", fetch_negative_qoh_data, branch, threshold)