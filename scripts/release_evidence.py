"""Shared byte and measurement receipts for the production browser gates."""

import hashlib
import json
import os
import re
import subprocess
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DATA_PATHS = (
    "/data/rehearsal-routes.json",
    "/data/terrain.json",
    "/data/hazard-replay.schema.json",
    "/data/ddpm-phang-nga-risk-villages-2026-10-28.geojson",
)
USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/157.0 Safari/537.36"


def source_commit(*, live=True):
    revision = os.environ.get("SOONAMI_SOURCE_COMMIT")
    if live and not revision:
        raise RuntimeError("Set SOONAMI_SOURCE_COMMIT to the app revision deployed at this origin.")
    revision = revision or "HEAD"
    return subprocess.check_output(
        ["git", "-C", str(ROOT), "rev-parse", "--verify", f"{revision}^{{commit}}"], text=True,
    ).strip()


def fetch(url):
    request = Request(url, headers={"User-Agent": USER_AGENT})
    with urlopen(request, timeout=30) as response:
        return response.read()


def asset_receipt(origin, observed=()):
    html = fetch(f"{origin}/")
    entries = set(re.findall(rb"/assets/index-[A-Za-z0-9_-]+\.(?:js|css)", html))
    if {name.rsplit(b".", 1)[1] for name in entries} != {b"js", b"css"}:
        raise RuntimeError(f"Missing entry JS or CSS at {origin}")
    paths = {name.decode() for name in entries} | set(DATA_PATHS) | set(observed)
    files = {"/": html, **{path: fetch(f"{origin}{path}") for path in sorted(paths)}}
    return [{"path": path, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
            for path, data in files.items()]


def observe_assets(target, origin, paths):
    def record(response):
        if response.ok and response.url.startswith(f"{origin}/assets/"):
            path = urlsplit(response.url).path
            if path.endswith((".js", ".css")):
                paths.add(path)
    target.on("response", record)


def finish_assets(origin, before, observed):
    after = asset_receipt(origin, observed)
    by_path = {entry["path"]: entry for entry in after}
    if any(by_path.get(entry["path"]) != entry for entry in before):
        raise RuntimeError("Served HTML, entry bundles or data changed during capture.")
    return after


def measurement_receipts(paths, root=ROOT):
    """Bind the actual rows as well as the inputs to the capture."""
    receipts = []
    for path in sorted(paths):
        raw = path.read_bytes()
        rows = json.loads(raw)
        if not isinstance(rows, list) or not rows:
            raise RuntimeError(f"No measurement rows in {path}")
        receipts.append({"path": str(path.relative_to(root)), "rows": len(rows),
                         "sha256": hashlib.sha256(raw).hexdigest()})
    return receipts
