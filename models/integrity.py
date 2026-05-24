"""Shared response helpers for integrity tools."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from typing import Any


CHARACTER_LIMIT = int(os.getenv("CHARACTER_LIMIT", "50000"))


def checked_at() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def success_result(data: list[dict[str, Any]], timestamp: str | None = None) -> dict[str, Any]:
    return {
        "success": True,
        "count": len(data),
        "data": data,
        "checked_at": timestamp or checked_at(),
    }


def error_result(message: str, timestamp: str | None = None) -> dict[str, Any]:
    return {
        "success": False,
        "error": message,
        "checked_at": timestamp or checked_at(),
    }


def json_response(result: dict[str, Any]) -> str:
    text = json.dumps(result, indent=2)
    data = result.get("data")
    if len(text) <= CHARACTER_LIMIT or not isinstance(data, list) or not data:
        return text

    keep = max(1, int(len(data) * CHARACTER_LIMIT / len(text)))
    truncated = dict(result)
    truncated["data"] = data[:keep]
    truncated["truncated_from"] = len(data)
    return json.dumps(truncated, indent=2)


def tool_success(data: list[dict[str, Any]], timestamp: str | None = None) -> str:
    return json_response(success_result(data, timestamp))


def tool_error(message: str, timestamp: str | None = None) -> str:
    return json_response(error_result(message, timestamp))