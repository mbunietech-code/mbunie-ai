#!/usr/bin/env python3
"""Fails when an /api path used in the server is not documented in API.md. Checks paths only, not fields."""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
server = (root / "server" / "mbunie_server.py").read_text()
docs = (root / "docs" / "API.md").read_text()

# Quoted /api/... strings in the server. Prefixes ending in "/" are not endpoints,
# and Ollama's own /api/tags and /api/chat are joined to its URL.
paths = {p for p in re.findall(r'"(/api/[a-z/-]+)"', server) if not p.endswith("/")} - {"/api/tags"}
missing = sorted(p for p in paths if not re.search(re.escape(p) + r"(?![a-z/-])", docs))

if missing:
    print("Not documented in docs/API.md:", *missing, sep="\n  ")
    sys.exit(1)
print(f"OK: all {len(paths)} server endpoints are documented.")
