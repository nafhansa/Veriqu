#!/usr/bin/env bash
# deploy_otomatis.sh: jalan di STB lewat cron tiap menit (lihat pasang_deploy.sh).
# Bila ada commit baru di origin/main: tarik, restart hanya yang perlu, cek kesehatan,
# lalu purge cache Cloudflare untuk veriqu.stei.fun.
#
# Rahasia ada di /etc/veriqu-deploy.env (bukan di Git):
#   CF_API_TOKEN=...   izin Zone:Read dan Zone:Cache Purge untuk zona stei.fun
#   CF_ZONE_NAME=stei.fun
#   CF_HOST=veriqu.stei.fun
# Tanpa berkas itu, deploy tetap jalan dan purge dilewati.
set -u
APP="${APP:-/www/apps/katalogku-pocketbase}"
LOG=/var/log/veriqu-deploy.log
ENVF=/etc/veriqu-deploy.env
STATE=/var/lib/veriqu-deploy
mkdir -p "$STATE"

exec 9>/var/lock/veriqu-deploy.lock
flock -n 9 || exit 0   # satu proses sekaligus

log() { echo "$(date '+%F %T') [deploy] $*" >> "$LOG"; }
sehat() {
  local i
  for i in $(seq 1 30); do
    [ "$(curl -s -o /dev/null -m 4 -w '%{http_code}' 'http://localhost:8080/api/products?perPage=1')" = 200 ] && return 0
    sleep 2
  done
  return 1
}

purge() {
  [ -r "$ENVF" ] || { log "purge dilewati: $ENVF belum ada"; return 0; }
  # shellcheck disable=SC1090
  . "$ENVF"
  [ -n "${CF_API_TOKEN:-}" ] || { log "purge dilewati: CF_API_TOKEN kosong"; return 0; }
  local zone="${CF_ZONE_NAME:-stei.fun}" host="${CF_HOST:-veriqu.stei.fun}" zid
  zid=$(cat "$STATE/zone_id" 2>/dev/null)
  if [ -z "$zid" ]; then
    zid=$(curl -s -m 15 -H "Authorization: Bearer $CF_API_TOKEN" "https://api.cloudflare.com/client/v4/zones?name=$zone" \
          | python3 -c 'import sys,json; r=json.load(sys.stdin).get("result") or []; print(r[0]["id"] if r else "")' 2>/dev/null)
    [ -n "$zid" ] && echo "$zid" > "$STATE/zone_id"
  fi
  [ -n "$zid" ] || { log "purge GAGAL: zona $zone tidak ditemukan (cek izin token)"; return 1; }
  local out
  out=$(curl -s -m 20 -X POST -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
        --data "{\"hosts\":[\"$host\"]}" "https://api.cloudflare.com/client/v4/zones/$zid/purge_cache")
  if echo "$out" | grep -q '"success":true'; then log "purge cache $host: berhasil"; else log "purge GAGAL: $(echo "$out" | cut -c1-200)"; return 1; fi
}

cd "$APP" || exit 1
git fetch -q origin main 2>>"$LOG" || exit 0   # jaringan putus sebentar: coba lagi menit depan
OLD=$(git rev-parse HEAD); NEW=$(git rev-parse origin/main)
[ "$OLD" = "$NEW" ] && exit 0

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  log "berhenti: ada perubahan lokal di STB (git status tidak bersih), $OLD tidak ditarik ke $NEW"
  exit 1
fi

CHG=$(git diff --name-only "$OLD" "$NEW")
log "commit baru ${NEW:0:7} (dari ${OLD:0:7}), berkas berubah: $(echo "$CHG" | wc -l)"
git merge --ff-only -q origin/main 2>>"$LOG" || { log "gagal fast-forward, berhenti"; exit 1; }

kembali() { log "$1; mengembalikan ke ${OLD:0:7}"; git reset -q --hard "$OLD"; }

# gateway: uji konfigurasi sebelum restart
if echo "$CHG" | grep -q '^gateway/'; then
  if docker compose exec -T gateway nginx -t >>"$LOG" 2>&1; then
    docker compose restart gateway >>"$LOG" 2>&1 && log "gateway direstart"
  else
    kembali "nginx -t gagal"; exit 1
  fi
fi
# skema atau hook PocketBase: restart empat layanan (migrasi jalan saat start)
if echo "$CHG" | grep -qE '^(pb_hooks|pb_schema|pocketbase)/'; then
  docker compose restart product-service account-service review-service signal-service >>"$LOG" 2>&1 && log "layanan PocketBase direstart"
fi
# compose berubah: terapkan
if echo "$CHG" | grep -q '^docker-compose.yml$'; then
  docker compose up -d >>"$LOG" 2>&1 && log "docker compose up -d"
fi

if sehat; then log "API lokal sehat (200)"; else log "PERINGATAN: API lokal tidak 200 setelah deploy ${NEW:0:7}"; fi
purge
exit 0
