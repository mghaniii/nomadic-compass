#!/usr/bin/env bash
# Konfigurasi gateway Hermes native untuk Nomadic Compass (PRD §4.2):
#   - API server bind 127.0.0.1:8642 saja, CORS dimatikan
#   - API_SERVER_KEY kuat (wajib bahkan di loopback)
#   - alias model nomadic-compass-hermes -> provider/model riil
#   - salin 4 skills nomadic ke ~/.hermes/skills/
# Idempoten: aman dijalankan berulang.
set -euo pipefail

HERMES_HOME_DIR="${HERMES_HOME:-$HOME/.hermes}"
ENV_FILE="$HERMES_HOME_DIR/.env"
CFG_FILE="$HERMES_HOME_DIR/config.yaml"
BRIDGE_DIR="/usr/local/lib/nomadic-bridge"
SKILLS_SRC="${SKILLS_SRC:-$BRIDGE_DIR/src/hermes-engine/skills}"

log()  { printf '[config] %s\n' "$*"; }
fail() { printf '[config] GAGAL: %s\n' "$*" >&2; exit 1; }

[ -f "$ENV_FILE" ] || fail "$ENV_FILE tidak ditemukan"
[ -f "$CFG_FILE" ] || fail "$CFG_FILE tidak ditemukan"

# ------------------------------------------------------------- API_SERVER_KEY
if [ -n "${API_SERVER_KEY:-}" ]; then
  KEY="$API_SERVER_KEY"
  log "Memakai API_SERVER_KEY dari environment"
elif grep -qE '^API_SERVER_KEY=[A-Za-z0-9+/=_-]{8,}$' "$ENV_FILE"; then
  KEY="$(sed -nE 's/^API_SERVER_KEY=(.+)$/\1/p' "$ENV_FILE" | head -n1)"
  log "Memakai API_SERVER_KEY yang sudah ada"
else
  KEY="$(openssl rand -hex 32)"
  log "Membuat API_SERVER_KEY baru (32 byte hex)"
fi
[ ${#KEY} -ge 8 ] || fail "API_SERVER_KEY terlalu pendek (minimum 8 karakter)"

STAMP="$(date +%Y%m%d-%H%M%S)"
cp -a "$ENV_FILE" "$ENV_FILE.pre-config-$STAMP"
cp -a "$CFG_FILE" "$CFG_FILE.pre-config-$STAMP"
log "Backup: *.pre-config-$STAMP"

# ---------------------------------------------------------- tulis blok .env
grep -vE '^API_SERVER_(ENABLED|HOST|PORT|KEY|CORS_ORIGINS|MODEL_NAME)=' "$ENV_FILE" > "$ENV_FILE.new" || true
{
  echo ""
  echo "# --- Nomadic Compass gateway (PRD §4.2): loopback only, no CORS ---"
  echo "API_SERVER_ENABLED=true"
  echo "API_SERVER_HOST=127.0.0.1"
  echo "API_SERVER_PORT=8642"
  echo "API_SERVER_KEY=$KEY"
  echo "API_SERVER_CORS_ORIGINS="
  echo "API_SERVER_MODEL_NAME=nomadic-compass-hermes"
} >> "$ENV_FILE.new"
mv "$ENV_FILE.new" "$ENV_FILE"
chmod 600 "$ENV_FILE"
log "Blok API_SERVER_* ditulis (mode 600)"

# ----------------------------------- gateway.platforms.api_server di config
# v0.21.3 (config schema 44): blok API server dikenali di bawah
# gateway.platforms.api_server (sama seperti model_routes). Jalur
# gateway.api_server.* TIDAK dikenali schema -> 'config set' menolak
# dengan 'not a recognized config key'. Tanpa kunci ini, gateway tidak
# membuka port 8642 meskipun API_SERVER_ENABLED=true di .env.
if command -v hermes >/dev/null 2>&1; then
  log "Set gateway.platforms.api_server.* di config.yaml (schema 44)"
  hermes config set gateway.platforms.api_server.enabled true \
    || log "catatan: config set enabled gagal"
  hermes config set gateway.platforms.api_server.port 8642 \
    || log "catatan: config set port gagal"
  hermes config set gateway.platforms.api_server.host 127.0.0.1 \
    || log "catatan: config set host gagal"
  hermes config set gateway.platforms.api_server.cors_origins "" \
    || log "catatan: config set cors_origins gagal"
else
  log "hermes CLI tidak ada - melompati set gateway.platforms.api_server"
fi

# ------------------------------------------------- alias model via hermes CLI
# Bridge mengirim model="nomadic-compass-hermes" (alias). Endpoint native
# /v1/runs selalu menghonor nilai model; tanpa mapping ini Hermes mencari
# model tak dikenal di provider custom dan gagal.
#
# Strategi (pr→fallback):
#   1. hermes config set gateway.platforms.api_server.model_routes <JSON literal>
#      Docs: nilai slot mapping diterima sebagai literal YAML/JSON dan
#      type-checked; satu panggilan = satu tulisan atomik (tidak ada
#      kondisi setengah-tulis dari 2 panggilan terpisah).
#   2. hermes config get ... --json memverifikasi benar-benar tersimpan.
#   3. Bila CLI tolak/gagal -> tulis blok langsung ke config.yaml.
ALIAS="nomadic-compass-hermes"
ROUTES_KEY="gateway.platforms.api_server.model_routes"
# Provider di VPS: google, model: gemini-flash-lite-latest (gratis via Gemini API)
ROUTES_JSON="{\"$ALIAS\": {\"provider\": \"google\", \"model\": \"gemini-flash-lite-latest\"}}"
ROUTE_WRITTEN=0

if command -v hermes >/dev/null 2>&1; then
  log "Set model_routes alias via hermes config set (literal JSON atomik)"
  if hermes config set "$ROUTES_KEY" "$ROUTES_JSON" 2>&1; then
    if hermes config get "$ROUTES_KEY" --json 2>/dev/null | grep -q "$ALIAS"; then
      log "Verifikasi config get: alias $ALIAS tersimpan"
      ROUTE_WRITTEN=1
    else
      log "catatan: config get tidak menemukan alias - jalankan fallback config.yaml"
    fi
  else
    log "catatan: config set model_routes ditolak/gagal - jalankan fallback config.yaml"
  fi
else
  log "hermes CLI tidak ada - melompati set config"
fi

# ---------------------------------------------- fallback: edit config.yaml
if [ "$ROUTE_WRITTEN" -eq 0 ]; then
  log "Fallback: tulis $ROUTES_KEY langsung ke $CFG_FILE"
  # CATATAN: safe_dump memformat ulang config.yaml (komentar hilang).
  # Aman karena config.yaml sudah ada backup *.pre-config-$STAMP di atas.
  if python3 - "$CFG_FILE" "$ALIAS" <<'PY'
import sys
from pathlib import Path

cfg_path, alias = Path(sys.argv[1]), sys.argv[2]
route_block = {
    "gateway": {
        "platforms": {
            "api_server": {
                "model_routes": {
                    alias: {"provider": "google", "model": "gemini-flash-lite-latest"}
                }
            }
        }
    }
}

try:
    import yaml
except ImportError:
    sys.exit("modul yaml tidak tersedia - install pyyaml atau edit config.yaml manual")

data = yaml.safe_load(cfg_path.read_text()) or {}

def deep_merge(target, patch):
    for key, value in patch.items():
        if isinstance(value, dict) and isinstance(target.get(key), dict):
            deep_merge(target[key], value)
        else:
            target[key] = value
    return target

deep_merge(data, route_block)
tmp = cfg_path.with_suffix(".yaml.new")
tmp.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True))
tmp.replace(cfg_path)
print(f"model_routes ditulis langsung ke {cfg_path}")
PY
  then
    log "Fallback config.yaml berhasil - gateway membaca config saat start"
  else
    fail "fallback config.yaml gagal - edit manual $CFG_FILE sebelum start gateway"
  fi
fi

# ------------------------------------------------------------- salin skills
if [ -d "$SKILLS_SRC" ]; then
  mkdir -p "$HERMES_HOME_DIR/skills"
  for s in nomadic_socratic nomadic_mission_mentor nomadic_project_evaluator nomadic_knowledge_vault; do
    if [ -d "$SKILLS_SRC/$s" ]; then
      cp -a "$SKILLS_SRC/$s" "$HERMES_HOME_DIR/skills/"
      log "Skill disalin: $s"
    else
      log "Lewati: $s tidak ada di $SKILLS_SRC"
    fi
  done
else
  fail "Sumber skills tidak ada: $SKILLS_SRC (set SKILLS_SRC= bila path berbeda)"
fi

# ------------------------------------------------- simpan key untuk bridge
BRIDGE_ENV="$BRIDGE_DIR/bridge.env"
mkdir -p "$BRIDGE_DIR"
grep -vE '^HERMES_API_(URL|KEY)=' "$BRIDGE_ENV" 2>/dev/null > "$BRIDGE_ENV.new" || true
{
  echo "HERMES_API_URL=http://127.0.0.1:8642"
  echo "HERMES_API_KEY=$KEY"
} >> "$BRIDGE_ENV.new"
mv "$BRIDGE_ENV.new" "$BRIDGE_ENV"
chmod 600 "$BRIDGE_ENV"
log "Kunci gateway ditulis ke $BRIDGE_ENV (mode 600)"

echo
log "SELESAI. Untuk .env.local Next.js lokal Anda:"
echo "  HERMES_API_URL=http://127.0.0.1:8642"
echo "  HERMES_API_KEY=$KEY"
echo
log "Berikutnya: install-bridge.sh, lalu aktifkan systemd units."
