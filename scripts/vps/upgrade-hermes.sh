#!/usr/bin/env bash
# Upgrade Hermes Agent native ke pinned tag v2026.9.14 (PRD §4).
# Install method: git di /usr/local/lib/hermes-agent.
# Revisi PRD §4: runtime native menggantikan Docker image (alasan disk VPS).
set -euo pipefail

TARGET_TAG="v2026.9.14"
INSTALL_DIR="/usr/local/lib/hermes-agent"
HERMES_HOME_DIR="${HERMES_HOME:-$HOME/.hermes}"
VENV_PY="$INSTALL_DIR/venv/bin/python"

log()  { printf '[upgrade] %s\n' "$*"; }
fail() { printf '[upgrade] GAGAL: %s\n' "$*" >&2; exit 1; }

[ -d "$INSTALL_DIR/.git" ] || fail "$INSTALL_DIR bukan checkout git"
[ -x "$VENV_PY" ]          || fail "venv python tidak ditemukan di $VENV_PY"

log "Backup tar manual HERMES_HOME (config: updates.pre_update_backup=false)"
BACKUP="$HERMES_HOME_DIR/backups/hermes-pre-upgrade-$(date +%Y%m%d-%H%M%S).tar.gz"
mkdir -p "$HERMES_HOME_DIR/backups"
tar -czf "$BACKUP" -C "$HERMES_HOME_DIR" .env config.yaml SOUL.md skills state.db 2>/dev/null || true
log "Backup: $BACKUP"

log "Hentikan gateway jika berjalan"

# CATATAN: 'hermes gateway start' (subcommand bawaan) memasang unit systemd
# sendiri (hermes-gateway*.service / launchd). Unit nomadic-hermes-gateway.service
# kita memanggil 'hermes gateway' (foreground) - bila unit bawaan aktif, dua
# gateway akan berebut port 8642. Deteksi dulu, lalu hentikan semuanya.
if command -v systemctl >/dev/null 2>&1; then
  for unit in $(systemctl list-unit-files --type=service --no-legend 2>/dev/null \
                | awk '/^hermes-gateway/ {print $1}'); do
    if systemctl is-active --quiet "$unit" 2>/dev/null; then
      log "Hentikan unit bawaan yang aktif: $unit"
      systemctl disable --now "$unit" 2>/dev/null || true
    else
      log "Unit bawaan $unit tidak aktif (disable agar tidak berebut port)"
      systemctl disable "$unit" 2>/dev/null || true
    fi
  done
fi

hermes gateway stop 2>/dev/null || true
sleep 2

# Pengecekan: port 8642 (sinyal berwibawa bahwa gateway hidup). Sebelumnya
# pakai pgrep -f hermes, tapi pola itu false-positive pada shell script ini
# sendiri (cmdline "upgrade-hermes.sh"), helper git (URL hermes-agent), dan
# pipeline grep. Port bebas = gateway benar-benar berhenti.
if command -v ss >/dev/null 2>&1; then
  if ss -tlnp 2>/dev/null | grep -q ':8642'; then
    fail "port 8642 masih dipakai - gateway masih berjalan; hentikan dulu"
  else
    log "tidak ada gateway mendengarkan port 8642"
  fi
else
  log "ss tidak tersedia - lewati cek port (asumsikan berhenti)"
fi

log "Fetch tag dari origin"
git -C "$INSTALL_DIR" fetch --tags --quiet origin

log "Verifikasi tag $TARGET_TAG"
git -C "$INSTALL_DIR" tag --list | grep -qx "$TARGET_TAG" \
  || fail "tag $TARGET_TAG tidak ditemukan setelah fetch"

CURRENT=$(git -C "$INSTALL_DIR" rev-parse --short HEAD)
log "HEAD saat ini: $CURRENT"
git -C "$INSTALL_DIR" status --short | grep -q . \
  && fail "working tree kotor; commit/stash dulu" \
  || log "working tree bersih"

log "Checkout tag $TARGET_TAG (detached HEAD)"
git -C "$INSTALL_DIR" checkout --quiet "$TARGET_TAG"
log "Sekarang di: $(git -C "$INSTALL_DIR" describe --tags 2>/dev/null || echo "$TARGET_TAG")"

log "Reinstall dependensi ke venv"
# Beberapa venv hermes dibuat tanpa pip (--without-pip / venv minimal).
# Pulihkan dulu bila hilang: ensurepip -> get-pip.py.
if ! "$VENV_PY" -m pip --version >/dev/null 2>&1; then
  log "pip tidak ada di venv - pulihkan via ensurepip"
  if ! "$VENV_PY" -m ensurepip --upgrade >/dev/null 2>&1; then
    log "ensurepip gagal - unduh get-pip.py"
    curl -fsSL https://bootstrap.pypa.io/get-pip.py -o /tmp/get-pip.py \
      || fail "tidak bisa mengunduh get-pip.py"
    "$VENV_PY" /tmp/get-pip.py || fail "get-pip.py gagal memasang pip"
  fi
  "$VENV_PY" -m pip --version >/dev/null 2>&1 \
    || fail "pip masih tidak tersedia setelah pemulihan"
fi

if command -v uv >/dev/null 2>&1; then
  VIRTUAL_ENV="$INSTALL_DIR/venv" uv pip install -e "$INSTALL_DIR[all]"
else
  "$VENV_PY" -m pip install -e "$INSTALL_DIR[all]"
fi

log "Cek skema config (non-interaktif)"
hermes config check 2>&1 || log "catatan: config check melaporkan item - jalankan 'hermes config migrate' manual"

log "Validasi pasca-upgrade"
hermes --version
git -C "$INSTALL_DIR" status --short | grep -q . && fail "tree kotor setelah upgrade" || log "tree bersih"
hermes doctor 2>&1 || log "catatan: doctor melaporkan item - tinjau manual"

log "SELESAI: Hermes dipin ke $TARGET_TAG"
log "Backup: $BACKUP"
log "Berikutnya: jalankan install-hermes-config.sh"
