#!/usr/bin/env bash
# Verifikasi gateway Hermes native + smoke test Runs API (PRD §4.0 contract).
# Pakai python3 urllib agar tidak bergantung pada curl.
set -euo pipefail

HERMES_HOME_DIR="${HERMES_HOME:-$HOME/.hermes}"
BASE="http://127.0.0.1:8642"
ENV_FILE="$HERMES_HOME_DIR/.env"

fail() { printf '[verify] GAGAL: %s\n' "$*" >&2; exit 1; }

KEY="$(sed -nE 's/^API_SERVER_KEY=(.+)$/\1/p' "$ENV_FILE" | head -n1)"
[ -n "$KEY" ] || fail "API_SERVER_KEY tidak ditemukan di $ENV_FILE"

python3 - "$BASE" "$KEY" <<'PY'
import json, sys, time, urllib.request, urllib.error

base, key = sys.argv[1], sys.argv[2]

def req(path, method="GET", body=None, extra_headers=None, timeout=30):
    headers = {"Authorization": f"Bearer {key}"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if extra_headers:
        headers.update(extra_headers)
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(base + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode(errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")

print("== 1. /health (liveness publik) ==")
s, b = req("/health", timeout=10)
print(f"  HTTP {s} :: {b[:120]}")
if s != 200:
    sys.exit("gateway tidak sehat")

print("== 2. /v1/capabilities (dukungan Runs API) ==")
s, b = req("/v1/capabilities")
if s != 200:
    sys.exit(f"capabilities gagal: HTTP {s}")
feats = json.loads(b).get("features", {})
for k in ("run_submission", "run_status", "run_stop"):
    print(f"  {k}: {feats.get(k)}")
assert feats.get("run_submission"), "run_submission tidak didukung"
assert feats.get("run_status"), "run_status tidak didukung"

print("== 3. /v1/models (alias nomadic-compass-hermes) ==")
s, b = req("/v1/models")
if s == 200:
    ids = [m.get("id") for m in json.loads(b).get("data", [])]
    print(f"  model: {ids}")
    if "nomadic-compass-hermes" not in ids:
        print("  PERINGATAN: alias belum terlihat di /v1/models")
else:
    print(f"  HTTP {s} (non-fatal)")

print("== 4. Smoke test POST /v1/runs (model alias) ==")
s, b = req("/v1/runs", "POST",
           {"input": "Reply with exactly the word PONG and nothing else.",
            "model": "nomadic-compass-hermes"},
           {"Idempotency-Key": f"nomadic-smoke-{int(time.time())}"})
print(f"  HTTP {s} :: {b[:200]}")
if s not in (200, 202):
    sys.exit(f"buat run gagal: HTTP {s}")
run_id = json.loads(b).get("run_id")
if not run_id:
    sys.exit("tidak ada run_id di respons")
print(f"  run_id: {run_id}")

print("== 5. Poll hasil run ==")
deadline = time.time() + 90
final = None
while time.time() < deadline:
    s, b = req(f"/v1/runs/{run_id}")
    if s != 200:
        sys.exit(f"status run gagal: HTTP {s}")
    p = json.loads(b)
    st = p.get("status")
    print(f"  status: {st}")
    if st in ("completed", "failed", "cancelled", "interrupted"):
        final = p
        break
    time.sleep(2)
if not final:
    sys.exit("timeout menunggu hasil run")
if final.get("status") != "completed":
    sys.exit(f"run berakhir {final.get('status')}: {str(final.get('error'))[:200]}")
print(f"  output: {str(final.get('output'))[:200]}")

print("\nSEMUA PEMERIKSAAN LULUS")
PY
