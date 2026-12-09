#!/usr/bin/env bash
# Dijalankan cron tiap menit di VPS. Mengambil alih bila STB berhenti mengirim heartbeat.
set -u
. /opt/veriqu/ha-bin/vps-lib.sh
BATAS=${BATAS:-150}   # detik tanpa heartbeat sebelum VPS mengambil alih
hb=$(cat "$S/heartbeat" 2>/dev/null || echo 0)
umur=$(( $(date +%s) - hb ))
m=$(mode)
case $m in
  standby)
    [ "$hb" -gt 0 ] && [ $umur -gt $BATAS ] && { log "heartbeat STB mati $umur detik, mengambil alih"; exec "$BIN/vps-aktifkan.sh"; } ;;
  handback)   # serah-terima macet karena STB hilang di tengah jalan: data VPS yang terbaru
    [ $umur -gt $BATAS ] && { log "serah-terima macet, VPS kembali melayani"; exec "$BIN/vps-aktifkan.sh" --pastikan; } ;;
  primary)    # pastikan tetap hidup (misalnya setelah VPS reboot)
    docker ps --format '{{.Names}}' | grep -q '^veriqu-tunnel-1$' || exec "$BIN/vps-aktifkan.sh" --pastikan ;;
esac
exit 0
