# Deployment VPS — Hermes Native (Revisi PRD §4)

Runtime official **NousResearch Hermes Agent** berjalan **native** di VPS
(bukan Docker), sebagai pengganti pinned image `nousresearch/hermes-agent:v2026.9.14`
yang dispesifikasikan di PRD §4.

## Alasan Revisi PRD §4

| Faktor | Docker (PRD asli) | Native (revisi) |
| --- | --- | --- |
| Disk VPS 20GB | +~1,3GB overhead (image 966MB + engine) | 0MB tambahan |
| Isi image | Identik dengan install native (Python, Node, venv) | Install existing dipakai |
| Version pinning | Otomatis via tag image | `git checkout v2026.9.14` |
| Isolasi | Container penuh | Manual: loopback bind + `API_SERVER_KEY` |
| Auto-restart | s6-overlay | systemd |

Docker image tetap dipertahankan sebagai **fallback/upgrade path** di
`hermes-engine/Dockerfile` dan `docker-compose.yml`.

## Prasyarat

- VPS Ubuntu 24, akses root, install method `git` di `/usr/local/lib/hermes-agent`
- `~/.hermes` terkonfigurasi (provider + model)
- Tools: `curl`, `openssl`, `rsync`, `python3` (3.12), `git`

## Urutan Eksekusi

```bash
# 1. Pra-deploy (read-only, kirim output ke developer)
./verify-vps.sh

# 2. Upgrade ke pinned tag v2026.9.14
./upgrade-hermes.sh

# 2b. Segarkan skema config ke versi terbaru (interaktif, sekali saja).
#     Wajib SEBELUM install-hermes-config.sh agar model_routes ditulis ke
#     config dengan format terbaru (bukan skema versi 0).
hermes config migrate

# 3. Konfigurasi gateway + skills + API_SERVER_KEY
./install-hermes-config.sh

# 4. Pasang bridge worker (venv Python 3.12)
./install-bridge.sh

# 5. Aktifkan systemd
cp nomadic-hermes-*.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now nomadic-hermes-gateway
systemctl enable --now nomadic-hermes-bridge

# 6. Verifikasi health + smoke test Runs API
./verify-hermes.sh

# 7. Uji kontrak evaluasi Socratic end-to-end (sebelum enable bridge!).
#    Membuktikan output model memenuhi schema HermesEvaluation yang
#    ketat (extra=forbid, score 0..1). verify-hermes.sh hanya bukti
#    routing (PONG); script ini bukti output siap produksi.
./verify-eval-contract.sh
```

## Transfer Bundle

Dua bundle di repositori (`hermes-engine.bundle`, `scripts-vps.bundle`) berisi
seluruh artefak yang dibutuhkan VPS, tanpa source Next.js. **Kontrak path**
(wajib dipenuhi atau script akan gagal menemukan source):

```bash
# CATATAN: 'git bundle unbundle' HANYA mengimpor objek ke object store -
# ia tidak mengisi working tree (file tidak muncul). Karena itu pakai
# 'git clone' (yang otomatis checkout) lalu salin isinya.

mkdir -p /usr/local/lib/nomadic-bridge/src
cd /usr/local/lib/nomadic-bridge/src

git clone /path/hermes-engine.bundle hermes-engine
git clone /path/scripts-vps.bundle    scripts

# Hasil yang diharapkan install script:
#   install-hermes-config.sh: SKILLS_SRC = .../src/hermes-engine/skills
#   install-bridge.sh:       SRC_DIR    = .../src/hermes-engine/bridge
```

Bila direktori target sudah ada (update, bukan install pertama), lakukan
`git pull` di masing-masing checkout, atau ulangi clone ke direktori sementara
lalu `cp -a` isinya:

```bash
# Update repo yang sudah pernah di-clone:
git -C /usr/local/lib/nomadic-bridge/src/hermes-engine pull --ff-only /path/hermes-engine.bundle split/hermes-engine
git -C /usr/local/lib/nomadic-bridge/src/scripts       pull --ff-only /path/scripts-vps.bundle    split/scripts-vps
```

`install-bridge.sh` juga me-referensikan
`$BRIDGE_DIR/src/scripts/vps/nomadic-hermes-*.service` — ekstrak kedua bundle
ke root `src/` yang sama agar path service unit juga terpenuhi.

**Regenerasi bundle** (di dev machine, dari root repo):

```bash
# WAJIB: git rm bundle lama dulu, jika tidak subtree split prefix scripts/vps
# akan menyertakan bundle lama di dalam bundle baru (rekursif, ukuran tumbuh).
git rm -f scripts/vps/hermes-engine.bundle scripts/vps/scripts-vps.bundle
git commit -m "chore(vps): drop old deployment bundles"

git subtree split --prefix=hermes-engine -b split/hermes-engine
git subtree split --prefix=scripts/vps    -b split/scripts-vps
git bundle create scripts/vps/hermes-engine.bundle split/hermes-engine
git bundle create scripts/vps/scripts-vps.bundle    split/scripts-vps
git add scripts/vps/*.bundle
git commit -m "chore(vps): deployment bundles v2026.9.14"
```

## Konfigurasi Model ( Penting )

Provider aktif: `google` dengan model `gemini-flash-lite-latest` (gratis via
Gemini API), kredensial `GEMINI_API_KEY` / `GOOGLE_API_KEY`.

Bridge dan Next.js gateway-client mengirim `model: "nomadic-compass-hermes"`
(alias). Karena endpoint native `/v1/runs` selalu menghonor nilai `model`,
alias harus dipetakan via `gateway.platforms.api_server.model_routes`:

```yaml
gateway:
  platforms:
    api_server:
      model_routes:
        nomadic-compass-hermes:
          provider: google
          model: gemini-flash-lite-latest
```

`install-hermes-config.sh` menulis mapping ini via `hermes config set`
**dalam satu panggilan atomik** (literal JSON), diverifikasi dengan
`hermes config get --json`. Bila CLI menolak, fallback menulis blok langsung
ke `~/.hermes/config.yaml` via deep-merge PyYAML (komentor hilang; backup
`*.pre-config-*` sudah diambil di awal script).

Keberhasilan dibuktikan oleh `verify-hermes.sh` lewat dua sumber:
1. **Langkah 2b**: `hermes config get ... model_routes --json` menampilkan
   provider+model untuk alias (serialisasi config milik Hermes - sumber
   otoritatif, bukan `/v1/models` yang hanya mengiklankan nama profil).
2. **Langkah 4**: run selesai dengan output berisi `PONG` (bukti end-to-end
   gateway -> provider -> respons valid).

> Catatan: Hermes v0.21.3 tidak memancarkan `runtime.route_source` /
> `requested` pada respons status run (selalu `None` meski routing sehat),
> jadi kedua field itu tidak dipakai sebagai assertion.

Bila `verify-hermes.sh` gagal di langkah 2b (alias tidak terpetakan),
edit langsung `~/.hermes/config.yaml` tambah blok YAML di atas, lalu
`systemctl restart nomadic-hermes-gateway`.

## Batasan Keamanan (PRD §4.2)

- Gateway **hanya** bind `127.0.0.1:8642` — tidak diekspos ke internet
- `API_SERVER_CORS_ORIGINS` kosong — browser tidak bisa call langsung
- `API_SERVER_KEY` wajib (docs: required bahkan di loopback), mode 600
- Browser hanya menerima respons Next.js, tidak pernah menerima bearer key

## Sambungkan Next.js Lokal

```bash
# SSH tunnel (gateway tetap loopback-only di VPS)
ssh -L 8642:127.0.0.1:8642 root@<ip-vps>
```

`.env.local`:
```env
HERMES_API_URL=http://127.0.0.1:8642
HERMES_API_KEY=<key dari install-hermes-config.sh>
```

## Rollback

```bash
systemctl disable --now nomadic-hermes-bridge nomadic-hermes-gateway
cd /usr/local/lib/hermes-agent
git checkout main
hermes gateway restart
# Restore ~/.hermes dari backups/hermes-pre-upgrade-*.tar.gz bila perlu
```

## File

| File | Fungsi |
| --- | --- |
| `verify-vps.sh` | Discovery read-only pra-deploy |
| `upgrade-hermes.sh` | Pin Hermes ke v2026.9.14 + backup |
| `install-hermes-config.sh` | API_SERVER_* env, skills, model_routes, key |
| `install-bridge.sh` | Bridge worker venv + systemd template |
| `verify-hermes.sh` | Health check + smoke test Runs API (routing) |
| `verify-eval-contract.sh` | Uji kontrak JSON HermesEvaluation end-to-end (produksi) |
| `nomadic-hermes-gateway.service` | systemd unit gateway |
| `nomadic-hermes-bridge.service` | systemd unit bridge worker |
