#!/usr/bin/env bash
# Penjaga siaga di STB, dijalankan cron tiap menit (root).
#  1. Memastikan stack lokal sehat, dan tunnel Cloudflare hanya jalan saat STB yang berhak melayani.
#  2. Mengirim heartbeat ke VPS; tanpa heartbeat 150 detik, VPS mengambil alih.
#  3. Tiap 5 menit mengirim cadangan data ke VPS (snapshot).
#  4. Bila VPS sedang melayani (STB baru hidup lagi), data VPS dibawa pulang dulu, baru STB melayani lagi.
set -u
APP=${APP:-/www/apps/katalogku-pocketbase}
PROJ=katalogku-pocketbase
STATE=/var/lib/veriqu-ha
KEY=/root/.ssh/id_veriqu_ha
VPS=${VPS_HA:-root@104.234.177.109}
JEDA_SYNC=${JEDA_SYNC:-270}
mkdir -p "$STATE/staging" "$STATE/out" "$STATE/pra-handback"
exec 9>"$STATE/lock"; flock -n 9 || exit 0

log() { echo "$(date '+%F %T') [stb] $*"; }
# satu koneksi TCP dipakai ulang (ufw di VPS membatasi 6 koneksi baru per 30 detik)
vps() { ssh -o ControlMaster=auto -o ControlPath="$STATE/cm-%C" -o ControlPersist=45 -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=5 \
            -o ServerAliveCountMax=3 -o StrictHostKeyChecking=accept-new -o LogLevel=ERROR "$VPS" "$@"; }
dc() { (cd "$APP" && docker compose "$@"); }
jalan() { docker ps --format '{{.Names}}' | grep -q "^$PROJ-$1-1\$"; }
sehat() {
  curl -sf -m 6 "http://localhost:8080/api/products?perPage=1" >/dev/null || return 1
  local n; n=$(docker ps --format '{{.Names}}' | grep -cE "^$PROJ-(product|account|review|signal)-service-1\$")
  [ "$n" = 4 ]
}
stop_tunnel() { jalan tunnel && { log "menghentikan tunnel STB"; dc --profile tunnel stop origin-tls tunnel >/dev/null 2>&1; }; }
start_tunnel() { jalan tunnel && jalan origin-tls && return 0; log "menyalakan tunnel STB"; dc --profile tunnel up -d tunnel origin-tls >/dev/null 2>&1; }

kirim_snapshot() {
  python3 "$APP/ha/cadangkan.py" --project "$PROJ" --env "$APP/.env" --out "$STATE/out" >/dev/null 2>"$STATE/err" \
    || { log "cadangan lokal gagal: $(tail -1 "$STATE/err")"; return 1; }
  for s in product account review signal; do
    r=$(vps "terima $s" < "$STATE/out/$s.zip") || { log "kirim $s gagal ($r)"; return 1; }
    [ "$r" = ok ] || { log "VPS menolak $s ($r)"; return 1; }
  done
  touch "$STATE/ultima"; log "snapshot terkirim ke VPS"
}

serah_terima() {  # VPS sedang melayani; bawa datanya pulang, lalu STB melayani lagi
  log "VPS sedang melayani; memulai serah-terima ke STB"
  stop_tunnel
  r=$(vps bekukan) || true
  if [ "$r" != ok ]; then
    m=$(vps status 2>/dev/null)
    [ "$m" = handback ] || { log "bekukan gagal ($r)"; return 1; }
  fi
  rm -f "$STATE"/staging/*.zip
  for s in product account review signal; do
    vps "ambil $s" > "$STATE/staging/$s.zip" && unzip -tq "$STATE/staging/$s.zip" >/dev/null 2>&1 \
      || { log "ambil $s gagal"; return 1; }
  done
  # salinan pengaman data STB sebelum ditimpa
  python3 "$APP/ha/cadangkan.py" --project "$PROJ" --env "$APP/.env" --out "$STATE/pra-handback" >/dev/null 2>&1 || log "peringatan: salinan pengaman gagal"
  dc stop signal-service review-service account-service product-service gateway >/dev/null 2>&1
  for s in product account review signal; do
    docker run --rm -v "${PROJ}_${s}_data:/d" -v "$STATE/staging:/z:ro" alpine:3.22 \
      sh -c "find /d -mindepth 1 -delete && unzip -q /z/$s.zip -d /d" || { log "pulihkan $s gagal"; return 1; }
  done
  dc up -d product-service account-service review-service signal-service gateway >/dev/null 2>&1
  for i in $(seq 1 45); do sehat && break; sleep 2; done
  sehat || { log "stack STB tidak sehat setelah dipulihkan"; return 1; }
  start_tunnel
  vps selesai >/dev/null && log "serah-terima selesai, STB melayani lagi" || log "selesai: VPS belum menjawab, diulang menit depan"
}

# --- alur utama ---
if ! sehat; then
  g=$(( $(cat "$STATE/gagal" 2>/dev/null || echo 0) + 1 )); echo $g > "$STATE/gagal"
  log "stack STB tidak sehat ($g kali berturut-turut)"
  [ $g -ge 3 ] && stop_tunnel
  exit 0
fi
echo 0 > "$STATE/gagal"

m=$(vps heartbeat 2>/dev/null)
case $m in
  standby)  start_tunnel
            [ $(( $(date +%s) - $(stat -c %Y "$STATE/ultima" 2>/dev/null || echo 0) )) -ge $JEDA_SYNC ] && kirim_snapshot ;;
  primary)  serah_terima ;;
  handback) if jalan tunnel; then vps selesai >/dev/null && log "serah-terima ditutup"; else serah_terima; fi ;;
  *)        start_tunnel ;;   # VPS tidak terjangkau: STB tetap melayani
esac
exit 0
