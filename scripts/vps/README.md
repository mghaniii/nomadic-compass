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
```

## Konfigurasi Model ( Penting )

Provider aktif: `custom` dengan base URL `https://9router.jcamp.io/v1`,
model `oc/mimo-v2.5-free`, kredensial `OPENAI_API_KEY`.

Bridge dan Next.js gateway-client mengirim `model: "nomadic-compass-hermes"`
(alias). Karena endpoint native `/v1/runs` selalu menghonor nilai `model`,
alias harus dipetakan via `gateway.platforms.api_server.model_routes`:

```yaml
gateway:
  platforms:
    api_server:
      model_routes:
        nomadic-compass-hermes:
          provider: custom
          model: oc/mimo-v2.5-free
```

`install-hermes-config.sh` menulis mapping ini via `hermes config set`.
Jika gagal, tulis manual ke `~/.hermes/config.yaml` dan restart gateway.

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
| `verify-hermes.sh` | Health check + smoke test Runs API |
| `nomadic-hermes-gateway.service` | systemd unit gateway |
| `nomadic-hermes-bridge.service` | systemd unit bridge worker |
