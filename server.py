"""Python FastMCP entry point for JDE inventory integrity tools."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import logging

from mcp.server.fastmcp import FastMCP

from config import PORT, TRANSPORT
from services.ais_client import login, logout, start_refresh_loop, stop_refresh_loop
from tools import (
    gl_class_mismatch,
    integrity_summary,
    item_number_disconnect,
    missing_cost,
    negative_qoh,
    no_primary_location,
)


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger(__name__)
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(_mcp: FastMCP) -> AsyncIterator[None]:
    await login()
    start_refresh_loop()
    try:
        yield
    finally:
        await stop_refresh_loop()
        await logout()


mcp = FastMCP(
    name="jde-mcp-integrity",
    host="0.0.0.0",
    port=PORT,
    streamable_http_path="/mcp",
    json_response=True,
    lifespan=lifespan,
)


@mcp.custom_route("/health", methods=["GET"])
async def health(_request):
    from starlette.responses import JSONResponse

    return JSONResponse({"status": "ok", "server": "jde-mcp-integrity", "version": "1.0.0"})


def register_tools() -> None:
    no_primary_location.register(mcp)
    gl_class_mismatch.register(mcp)
    item_number_disconnect.register(mcp)
    negative_qoh.register(mcp)
    missing_cost.register(mcp)
    integrity_summary.register(mcp)


def main() -> None:
    register_tools()
    try:
        if TRANSPORT == "http":
            logger.info("jde-mcp-integrity running on http://localhost:%s/mcp", PORT)
            mcp.run(transport="streamable-http")
        else:
            logger.info("jde-mcp-integrity running on stdio")
            mcp.run(transport="stdio")
    except KeyboardInterrupt:
        logger.info("jde-mcp-integrity stopped")


if __name__ == "__main__":
    main()