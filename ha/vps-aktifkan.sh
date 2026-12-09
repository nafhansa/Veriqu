#!/usr/bin/env bash
# Jadikan VPS pelayan utama: pulihkan data dari snapshot, nyalakan stack, lalu sambungkan cloudflared.
# --pastikan: jangan pulihkan data (volume VPS sudah yang terbaru), cukup pastikan semuanya jalan.
set -u
. /opt/veriqu/ha-bin/vps-lib.sh
kunci
pastikan=0; [ "${1:-}" = "--pastikan" ] && pastikan=1
if [ $pastikan = 0 ]; then
  [ "$(mode)" = primary ] && exit 0
  for s in product account review signal; do
    [ -s "$S/snapshot/$s.zip" ] || { log "aktifkan dibatalkan: snapshot $s belum ada"; exit 1; }
  done
  log "aktifkan: memulihkan data dari snapshot ($(( $(date +%s) - $(cat $S/snapshot/product.waktu 2>/dev/null || echo 0) )) detik lalu)"
  dc stop tunnel origin-tls gateway signal-service review-service account-service product-service >/dev/null 2>&1
  for s in product account review signal; do
    pulihkan $s || { log "aktifkan GAGAL: pulihkan $s"; exit 1; }
  done
fi
dc up -d product-service account-service review-service signal-service gateway >/dev/null 2>&1 || { log "aktifkan GAGAL: compose up"; exit 1; }
for i in $(seq 1 45); do sehat && break; sleep 2; done
sehat || { log "aktifkan GAGAL: stack tidak sehat"; exit 1; }
dc up -d tunnel origin-tls >/dev/null 2>&1 || { log "aktifkan GAGAL: tunnel"; exit 1; }
[ "$(mode)" = primary ] || setmode primary
log "aktifkan selesai (pastikan=$pastikan)"
