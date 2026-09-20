#!/usr/bin/env bash
# Instal bridge worker Nomadic Compass (Python sidecar) secara native.
# Bridge = konsumen queue Supabase -> gateway Hermes :8642 (PRD §4.0 boundary).
set -euo pipefail

BRIDGE_DIR="/usr/local/lib/nomadic-bridge"
SRC_DIR="${SRC_DIR:-$BRIDGE_DIR/src/hermes-engine/bridge}"
VENV_DIR="$BRIDGE_DIR/venv"

log()  { printf '[bridge] %s\n' "$*"; }
fail() { printf '[bridge] GAGAL: %s\n' "$*" >&2; exit 1; }

[ -f "$SRC_DIR/worker.py" ] || fail "source bridge tidak ada di $SRC_DIR (set SRC_DIR= bila path berbeda)"

log "Membuat venv Python 3.12 terisolasi"

# Ubuntu/Debian memisahkan ensurepip ke paket python3.12-venv; tanpa itu
# `python -m venv` gagal dengan "ensurepip is not available".
if ! python3 -c "import ensurepip" 2>/dev/null; then
  PYV="python3.$(python3 -c 'import sys; print(sys.version_info.minor)' 2>/dev/null)"
  log "ensurepip hilang - install ${PYV}-venv"
  apt-get update -qq && apt-get install -y "${PYV}-venv" \
    || fail "gagal memasang ${PYV}-venv - jalankan manual: apt install ${PYV}-venv"
fi

python3 -m venv "$VENV_DIR"
"$VENV_DIR/bin/python" -m pip install --upgrade pip --quiet

log "Install dependensi (httpx + pydantic, pinned)"
"$VENV_DIR/bin/pip" install -r "$SRC_DIR/requirements.txt" --quiet

log "Salin source bridge sebagai paket 'bridge'"
# worker.py memakai relative import (from .hermes_client import ...) dan
# systemd menjalankan 'python -m bridge.worker' -> butuh direktori paket
# app/bridge/, bukan file flat di app/.
rm -rf "$BRIDGE_DIR/app"
mkdir -p "$BRIDGE_DIR/app/bridge"
cp -a "$SRC_DIR"/. "$BRIDGE_DIR/app/bridge/"
# __init__.py ada di sumber; pastikan agar paket terlihat.
touch "$BRIDGE_DIR/app/bridge/__init__.py"

log "Validasi impor cepat"
if "$VENV_DIR/bin/python" -c "import sys; sys.path.insert(0, '$BRIDGE_DIR/app'); import bridge.worker" 2>&1; then
  log "impor bridge.worker OK"
else
  fail "impor bridge.worker gagal - periksa dependensi"
fi

BRIDGE_ENV="$BRIDGE_DIR/bridge.env"
if [ ! -f "$BRIDGE_ENV" ]; then
  {
    echo "# Bridge worker environment (mode 600)"
    echo "HERMES_API_URL=http://127.0.0.1:8642"
    echo "# HERMES_API_KEY=... (dari install-hermes-config.sh)"
    echo "# SUPABASE_URL=... (wajib sebelum start)"
    echo "# SUPABASE_SERVICE_ROLE_KEY=... (wajib sebelum start)"
    echo "HERMES_WORKER_ENABLED=true"
    echo "HERMES_BRIDGE_POLL_SECONDS=3"
    echo "HERMES_LEASE_SECONDS=300"
    echo "LOG_LEVEL=INFO"
  } > "$BRIDGE_ENV"
  chmod 600 "$BRIDGE_ENV"
  log "Template $BRIDGE_ENV dibuat (mode 600)"
else
  log "$BRIDGE_ENV sudah ada - tambahkan SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY manual"
fi

echo
log "SELESAI. Sebelum start service:"
echo "  1. Pastikan HERMES_API_KEY ada di $BRIDGE_ENV (dari install-hermes-config.sh)"
echo "  2. Tambahkan:"
echo "       SUPABASE_URL=<https://xxx.supabase.co>"
echo "       SUPABASE_SERVICE_ROLE_KEY=<service-role-key>"
echo "  3. Pasang & aktifkan systemd:"
echo "       cp $BRIDGE_DIR/src/scripts/vps/nomadic-hermes-*.service /etc/systemd/system/"
echo "       systemctl daemon-reload"
echo "       systemctl enable --now nomadic-hermes-gateway"
echo "       systemctl enable --now nomadic-hermes-bridge"
