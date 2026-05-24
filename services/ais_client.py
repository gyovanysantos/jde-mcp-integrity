"""JDE AIS client using token-based authentication."""

from __future__ import annotations

import asyncio
import base64
import logging
from typing import Any

import httpx

from config import (
    AIS_TIMEOUT_SECONDS,
    DEFAULT_MAX_PAGE_SIZE,
    INTEGRITY_MAX_ROWS,
    JDE_AIS_URL,
    JDE_API_VERSION,
    JDE_ENVIRONMENT,
    JDE_PASSWORD,
    JDE_ROLE,
    JDE_USERNAME,
    TOKEN_REFRESH_SECONDS,
)


logger = logging.getLogger(__name__)

_token: str | None = None
_refresh_task: asyncio.Task[None] | None = None


def _url(path: str) -> str:
    return f"{JDE_AIS_URL}/{JDE_API_VERSION}/{path.lstrip('/')}"


def _basic_auth_header() -> str:
    raw = f"{JDE_USERNAME}:{JDE_PASSWORD}".encode("utf-8")
    return "Basic " + base64.b64encode(raw).decode("ascii")


def _extract_token(payload: dict[str, Any]) -> str:
    user_info = payload.get("userInfo")
    if isinstance(user_info, dict) and isinstance(user_info.get("token"), str):
        return user_info["token"]
    if isinstance(payload.get("token"), str):
        return payload["token"]
    if isinstance(payload.get("jasSessionId"), str):
        return payload["jasSessionId"]
    raise RuntimeError("AIS token response did not contain a token")


async def login() -> str:
    """Acquire a JDE AIS token. Basic Auth is used only for this login call."""
    global _token
    body = {"environment": JDE_ENVIRONMENT, "role": JDE_ROLE}
    headers = {
        "Authorization": _basic_auth_header(),
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    async with httpx.AsyncClient(timeout=AIS_TIMEOUT_SECONDS) as client:
        response = await client.post(_url("tokenrequest"), json=body, headers=headers)
        if response.status_code < 200 or response.status_code >= 300:
            raise RuntimeError(f"AIS tokenrequest responded {response.status_code}: {response.text[:500]}")
        _token = _extract_token(response.json())
        logger.info("AIS token acquired")
        return _token


def _auth_headers() -> dict[str, str]:
    if not _token:
        raise RuntimeError("AIS token is not available; login must complete before querying AIS")
    return {
        "jde-AIS-Auth": _token,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Accept-Encoding": "identity",
    }


async def ensure_logged_in() -> None:
    if not _token:
        await login()


async def _refresh_loop() -> None:
    while True:
        await asyncio.sleep(TOKEN_REFRESH_SECONDS)
        try:
            await login()
            logger.info("AIS token refreshed")
        except Exception as exc:
            logger.error("AIS token refresh failed: %s", exc)


def start_refresh_loop() -> None:
    global _refresh_task
    if _refresh_task is None or _refresh_task.done():
        _refresh_task = asyncio.create_task(_refresh_loop())


async def stop_refresh_loop() -> None:
    global _refresh_task
    if _refresh_task is None:
        return
    _refresh_task.cancel()
    try:
        await _refresh_task
    except asyncio.CancelledError:
        pass
    finally:
        _refresh_task = None


async def logout() -> None:
    global _token
    if not _token:
        return
    try:
        async with httpx.AsyncClient(timeout=AIS_TIMEOUT_SECONDS) as client:
            await client.post(_url("tokenrequest/logout"), headers=_auth_headers())
    finally:
        _token = None


def _normalize_browse_response(raw: dict[str, Any], table_name: str, rows: list[dict[str, Any]], more_records: bool) -> dict[str, Any]:
    browse_key = next((key for key in raw if key.startswith("fs_DATABROWSE")), None)
    if browse_key and browse_key != "fs_DATABROWSE":
        raw["fs_DATABROWSE"] = raw[browse_key]

    return {
        "fs_DATABROWSE": {
            "title": f"Data Browser - {table_name}",
            "data": {
                "gridData": {
                    "id": 0,
                    "columns": raw.get("fs_DATABROWSE", {}).get("data", {}).get("gridData", {}).get("columns", {}),
                    "rowset": rows,
                    "summary": {"records": len(rows), "moreRecords": more_records},
                }
            },
        }
    }


async def _dataservice(body: dict[str, Any]) -> dict[str, Any]:
    await ensure_logged_in()
    async with httpx.AsyncClient(timeout=AIS_TIMEOUT_SECONDS) as client:
        response = await client.post(_url("dataservice"), json=body, headers=_auth_headers())
        if response.status_code < 200 or response.status_code >= 300:
            raise RuntimeError(f"AIS dataservice responded {response.status_code}: {response.text[:500]}")
        return response.json()


async def query_table(
    table_name: str,
    columns: list[str] | None = None,
    max_rows: int = DEFAULT_MAX_PAGE_SIZE,
    pagination_key: str = "ITM",
) -> dict[str, Any]:
    """Query a JDE table with keyset pagination.

    The `columns` argument documents the expected columns but is intentionally
    not sent to AIS because `returnControlIDs` caused empty rowsets in this
    environment.
    """
    _ = columns
    all_rows: list[dict[str, Any]] = []
    more_records = True
    last_seen_value: str | None = None
    page_size = 5000
    control_id = f"{table_name}.{pagination_key}"

    while more_records and len(all_rows) < max_rows:
        body: dict[str, Any] = {
            "targetType": "table",
            "targetName": table_name,
            "dataServiceType": "BROWSE",
            "findOnEntry": "TRUE",
            "maxPageSize": str(min(page_size, max_rows - len(all_rows))),
            "environment": JDE_ENVIRONMENT,
            "role": JDE_ROLE,
        }

        if last_seen_value is not None:
            body["query"] = {
                "condition": [
                    {
                        "value": [{"content": last_seen_value, "specialValueId": "LITERAL"}],
                        "controlId": control_id,
                        "operator": "GREATER",
                    }
                ]
            }

        raw = await _dataservice(body)
        browse_key = next((key for key in raw if key.startswith("fs_DATABROWSE")), None)
        if browse_key and browse_key != "fs_DATABROWSE":
            raw["fs_DATABROWSE"] = raw[browse_key]

        grid_data = raw.get("fs_DATABROWSE", {}).get("data", {}).get("gridData", {})
        rowset = grid_data.get("rowset", [])
        if not isinstance(rowset, list) or not rowset:
            break

        all_rows.extend(rowset)
        summary = grid_data.get("summary", {})
        more_records = bool(summary.get("moreRecords", False))

        cursor_key = f"{table_name}_{pagination_key}"
        new_cursor = str(rowset[-1].get(cursor_key, ""))
        if not new_cursor or new_cursor == last_seen_value:
            logger.warning("Stopping pagination for %s because cursor did not advance", table_name)
            break
        last_seen_value = new_cursor

    return _normalize_browse_response({}, table_name, all_rows[:max_rows], more_records)


async def query_integrity_table(table_name: str, columns: list[str] | None = None) -> dict[str, Any]:
    return await query_table(table_name=table_name, columns=columns, max_rows=INTEGRITY_MAX_ROWS)