# Project Memory

- Active direction: Python FastMCP implementation patterned after `cl-aida/jde-ube-analyzer`.
- AIS auth direction: Basic Auth only for `/v2/tokenrequest`; use `jde-AIS-Auth` token for dataservice calls and refresh every 25 minutes.
- Old TypeScript `src/` runtime and Node metadata were removed after Python real-AIS smoke tests passed.
- Use repo-local `.venv` because global Python is externally managed.