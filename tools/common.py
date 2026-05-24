"""Common helpers for tool modules."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from models.integrity import tool_error, tool_success


ToolFetcher = Callable[..., Awaitable[list[dict[str, Any]]]]


def rows(response: dict[str, Any]) -> list[dict[str, Any]]:
    rowset = response.get("fs_DATABROWSE", {}).get("data", {}).get("gridData", {}).get("rowset", [])
    return rowset if isinstance(rowset, list) else []


async def run_tool(error_prefix: str, fetcher: ToolFetcher, *args: Any, **kwargs: Any) -> str:
    try:
        data = await fetcher(*args, **kwargs)
        return tool_success(data)
    except Exception as exc:
        return tool_error(f"{error_prefix}: {exc}")


def clean(value: Any) -> str:
    return str(value or "").strip()


def number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0