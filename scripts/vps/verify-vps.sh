#!/usr/bin/env bash
# Verifikasi pra-deploy VPS untuk Hermes native (read-only, tidak mengubah apa pun).
set -uo pipefail

HERMES_HOME_DIR="${HERMES_HOME:-$HOME/.hermes}"
INSTALL_DIR="/usr/local/lib/hermes-agent"

print_header() { printf '\n=== %s ===\n' "$1"; }

print_header "1. Versi & proses Hermes"
command -v hermes >/dev/null 2>&1 && hermes --version || echo "PERINGATAN: hermes tidak ada di PATH"
echo "--- proses hidup (harus kosong) ---"
# pgrep -f hermes false-positive pada shell script ini sendiri (cmdline
# mengandung "verify-hermes.sh"), helper git (URL hermes-agent), dan pipeline
# grep. Saring berdasarkan comm tiap PID.
LEFTOVER=""
for _pid in $(pgrep -f hermes 2>/dev/null); do
  case "$(cat /proc/$_pid/comm 2>/dev/null)" in
    bash|sh|dash|grep|pgrep|git|git-remote-https|git-core*) ;;
    *) LEFTOVER="$LEFTOVER $_pid" ;;
  esac
done
[ -n "$LEFTOVER" ] && echo "PERINGATAN: proses hermes hidup:$LEFTOVER" || echo "OK: tidak ada proses hermes berjalan"

print_header "2. Status git install Hermes (tree harus bersih)"
if [ -d "$INSTALL_DIR/.git" ]; then
  git -C "$INSTALL_DIR" status --short
  git -C "$INSTALL_DIR" log --oneline -1
else
  echo "PERINGATAN: $INSTALL_DIR bukan checkout git"
fi

print_header "3. Port 8642 (harus bebas)"
ss -tlnp 2>/dev/null | grep -q ':8642' \
  && echo "PERINGATAN: port 8642 sudah dipakai" \
  || echo "OK: port 8642 bebas"

print_header "3b. Unit systemd hermes-gateway bawaan (harus tidak aktif)"
# 'hermes gateway start' memasang unit systemd sendiri; bila aktif, unit
# nomadic-hermes-gateway kita akan berebut port 8642 (lihat upgrade-hermes.sh).
if command -v systemctl >/dev/null 2>&1; then
  FOUND=0
  for unit in $(systemctl list-unit-files --type=service --no-legend 2>/dev/null \
                | awk '/^hermes-gateway/ {print $1}'); do
    FOUND=1
    STATE="$(systemctl is-active "$unit" 2>/dev/null)"
    [ "$STATE" = "active" ] \
      && echo "PERINGATAN TABRAKAN: $unit aktif (port 8642 diperebutkan)" \
      || echo "$unit: $STATE (non-aktif)"
  done
  [ "$FOUND" -eq 0 ] && echo "OK: tidak ada unit hermes-gateway bawaan"
else
  echo "systemctl tidak tersedia - lewati (non-systemd host)"
fi

print_header "4. Model & provider terkonfigurasi (config.yaml)"
if [ -f "$HERMES_HOME_DIR/config.yaml" ]; then
  sed -n '/^model:/,/^[^ #]/p' "$HERMES_HOME_DIR/config.yaml"
else
  echo "PERINGATAN: config.yaml tidak ditemukan"
fi

print_header "5. Nama variabel kredensial yang terisi (.env, nilai disembunyikan)"
if [ -f "$HERMES_HOME_DIR/.env" ]; then
  grep -vE '^\s*#' "$HERMES_HOME_DIR/.env" | grep -E '=' | cut -d= -f1 | sort -u
else
  echo "PERINGATAN: .env tidak ditemukan"
fi

print_header "6. Tabrakan skill nomadic (harus tidak ada PERINGATAN)"
for s in nomadic_socratic nomadic_mission_mentor nomadic_project_evaluator nomadic_knowledge_vault; do
  [ -e "$HERMES_HOME_DIR/skills/$s" ] && echo "PERINGATAN TABRAKAN: $s sudah ada"
done
echo "pengecekan selesai"

print_header "7. Lingkungan teknis"
ls -d "$INSTALL_DIR/venv" 2>/dev/null && echo "venv: ditemukan" || echo "PERINGATAN: venv tidak ditemukan"
python3 -m venv --help >/dev/null 2>&1 && echo "python3 venv: OK" || echo "python3 venv: MISSING"
for t in curl openssl rsync python3 git; do
  command -v "$t" >/dev/null 2>&1 && echo "$t: $(command -v "$t")" || echo "PERINGATAN: $t tidak ada"
done
df -h /

print_header "SELESAI - kirim output ini ke developer"
