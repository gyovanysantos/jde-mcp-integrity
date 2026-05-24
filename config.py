"""Environment-backed configuration for the JDE Integrity MCP server."""

from __future__ import annotations

import os

from dotenv import load_dotenv


load_dotenv(override=False)


def _require(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"{name} environment variable is required")
    return value


JDE_AIS_URL = _require("JDE_AIS_URL").rstrip("/")
JDE_USERNAME = _require("JDE_USERNAME")
JDE_PASSWORD = _require("JDE_PASSWORD")
JDE_ENVIRONMENT = os.getenv("JDE_ENVIRONMENT", "JDV920")
JDE_ROLE = os.getenv("JDE_ROLE", "*ALL")
JDE_API_VERSION = os.getenv("JDE_API_VERSION", "v2").strip("/")

TRANSPORT = os.getenv("TRANSPORT", "stdio").lower()
PORT = int(os.getenv("PORT", "3000"))

DEFAULT_MAX_PAGE_SIZE = int(os.getenv("DEFAULT_MAX_PAGE_SIZE", "50"))
INTEGRITY_MAX_ROWS = int(os.getenv("INTEGRITY_MAX_ROWS", "100000"))
CHARACTER_LIMIT = int(os.getenv("CHARACTER_LIMIT", "50000"))
AIS_TIMEOUT_SECONDS = float(os.getenv("AIS_TIMEOUT_SECONDS", "55"))
TOKEN_REFRESH_SECONDS = int(os.getenv("TOKEN_REFRESH_SECONDS", "1500"))