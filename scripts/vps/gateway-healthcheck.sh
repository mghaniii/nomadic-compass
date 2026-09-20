#!/usr/bin/env bash
# Watchdog kesehatan gateway Hermes - pemulihan "silent crash" (post-mortem).
#
# Dipanggil oleh nomadic-hermes-gateway-watchdog.timer tiap 10 detik. Bila
# /health gagal FAIL_LIMIT kali berturut-turut, gateway direstart.
#
# Kenapa diperlukan: API server di dalam proses hermes bisa mati diam-diam
# (proses utama hidup, port 8642 tutup, tidak ada log). Karena service pakai
# Type=simple, Restart=always HANYA memulihkan bila Main PID keluar - kasus
# ini terlewat. Watchdog menutup celah itu.
#
# Pakai python3 urllib (bukan curl) - konsisten dengan verify-hermes.sh,
# tidak bergantung pada binary eksternal.
set -uo pipefail

UNIT="nomadic-hermes-gateway"
ENV_FILE="${HERMES_HOME:-$HOME/.hermes}/.env"
HEALTH_URL="http://127.0.0.1:8642/health"
FAIL_LIMIT="${WATCHDOG_FAIL_LIMIT:-3}"
STATE_DIR="/run/nomadic-gateway-watchdog"
COUNT_FILE="$STATE_DIR/failures"

# 1. Jangan campuri tangan operator: lewati bila gateway sedang
#    restart/maintenance (bukan 'active'), agar tidak berebutan dengan systemd.
case "$(systemctl is-active "$UNIT" 2>/dev/null)" in
  active) ;;
  *) exit 0 ;;
esac

# 2. Ambil API_SERVER_KEY. Docs: wajib bahkan di loopback; /health butuh Bearer.
KEY="$(sed -nE 's/^API_SERVER_KEY=(.+)$/\1/p' "$ENV_FILE" 2>/dev/null | head -n1)"

mkdir -p "$STATE_DIR" 2>/dev/null || true
count="$(cat "$COUNT_FILE" 2>/dev/null || echo 0)"

# 3. Probe /health. Exit 0 hanya bila HTTP 200.
if python3 - "$HEALTH_URL" "$KEY" <<'PY' >/dev/null 2>&1
import sys, urllib.request
url, key = sys.argv[1], sys.argv[2]
req = urllib.request.Request(url)
if key:
    req.add_header("Authorization", f"Bearer {key}")
try:
    with urllib.request.urlopen(req, timeout=5) as resp:
        sys.exit(0 if resp.status == 200 else 1)
except Exception:
    sys.exit(1)
PY
then
  # Sehat: reset penghitung gagal.
  echo 0 > "$COUNT_FILE"
  exit 0
fi

count=$((count + 1))
echo "$count" > "$COUNT_FILE"
echo "[watchdog] /health gagal ($count/$FAIL_LIMIT) - $HEALTH_URL" >&2

# 4. Limit tercapai: restart gateway, reset hitungan, biarkan systemd
#    yang memulihkan (StartLimitBurst di gateway service sendiri yang atur
#    frekuensi restart total).
if [ "$count" -ge "$FAIL_LIMIT" ]; then
  echo "[watchdog] limit tercapai - systemctl restart $UNIT" >&2
  echo 0 > "$COUNT_FILE"
  systemctl restart "$UNIT"
fi
