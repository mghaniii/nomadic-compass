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

# ------------------------------------------------------------- 2b. mapping
# Bukti definitif bahwa alias terpetakan: tanyakan langsung ke CLI Hermes
# (serialisasi config miliknya sendiri). Tidak pakai /v1/models (hanya
# mengiklankan nama profil, lihat catatan langkah 4) dan tidak mengandalkan
# runtime.route_source (v0.21.3 tidak memancarkannya - lihat langkah 4).
if command -v hermes >/dev/null 2>&1; then
  echo "== 2b. Verifikasi mapping alias di config (bukti definitif) =="
  MAPS_JSON="$(hermes config get gateway.platforms.api_server.model_routes --json 2>/dev/null || true)"
  echo "  model_routes: $MAPS_JSON"
  printf '%s' "$MAPS_JSON" | python3 -c 'import json,sys
d=json.load(sys.stdin)
a=d.get("nomadic-compass-hermes") or {}
p=a.get("provider"); m=a.get("model")
print("  alias: provider=%s model=%s" % (p, m))
sys.exit(0 if (p and m) else 1)' 2>/dev/null \
    || fail "alias nomadic-compass-hermes tidak terpetakan di config (provider/model kosong). Jalankan install-hermes-config.sh"
else
  fail "hermes CLI tidak ada di PATH - tidak bisa verifikasi mapping alias"
fi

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

# CATATAN: /v1/models SENGAJA TIDAK DIPAKAI sebagai bukti alias. Docs resmi:
# /v1/models hanya mengiklankan nama profil / API_SERVER_MODEL_NAME, bukan
# enumerasi route alias model_routes. Bukti mapping ada di langkah 2b
# (hermes config get), bukti end-to-end ada di langkah 4 (output PONG).

print("== 3. Smoke test POST /v1/runs (model alias) ==")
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

print("== 4. Poll hasil run + verifikasi output ==")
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

# Bukti end-to-end: run selesai DAN outputnya berisi PONG. Kombinasi ini
# membuktikan gateway menerima alias, meneruskannya ke provider/model yang
# dipetakan, dan menerima respons valid.
#
# CATATAN PENTING: Hermes v0.21.3 TIDAK memancarkan runtime.route_source /
# requested pada respons status run - keduanya None meski mapping tersimpan
# benar dan run selesai PONG (terbukti di langkah 2b + output di bawah).
# Karena itu field tersebut hanya dicetak sebagai info, bukan assertion.
# Bukti mapping diambil dari langkah 2b (hermes config get) yang membaca
# serialisasi config milik Hermes sendiri.
runtime = final.get("runtime") or {}
requested = final.get("requested") or {}
print(f"  runtime: provider={runtime.get('provider')} model={runtime.get('model')}")
print(f"  route_source: {runtime.get('route_source')}  requested: {requested}")

OUT = str(final.get("output") or "")
if "PONG" not in OUT:
    sys.exit("output run tidak berisi PONG - routing model bermasalah; periksa provider/model di config (langkah 2b)")
print("  OK: run selesai dengan output PONG")

print("\nSEMUA PEMERIKSAAN LULUS")
PY
