#!/usr/bin/env bash
# Satu-satunya perintah yang boleh dijalankan kunci SSH milik STB (authorized_keys: restrict,command=).
set -uf
. /opt/veriqu/ha-bin/vps-lib.sh
set -- ${SSH_ORIGINAL_COMMAND:-}
aksi=${1:-}; svc=${2:-}
case $svc in ""|product|account|review|signal) ;; *) echo tolak; exit 1;; esac
case $aksi in
  heartbeat) date +%s > "$S/heartbeat"; mode ;;
  status)    mode ;;
  terima)    # simpan zip dari STB; ditolak saat VPS sedang melayani (data VPS lebih baru)
    [ -n "$svc" ] && [ "$(mode)" = standby ] || { echo tolak; exit 1; }
    t="$S/snapshot/$svc.zip.tmp"; cat > "$t"
    if unzip -tq "$t" >/dev/null 2>&1; then mv "$t" "$S/snapshot/$svc.zip"; date +%s > "$S/snapshot/$svc.waktu"; echo ok
    else rm -f "$t"; echo rusak; exit 1; fi ;;
  bekukan)   exec "$BIN/vps-bekukan.sh" ;;
  ambil)     [ -n "$svc" ] && [ "$(mode)" = handback ] || exit 1; cat "$S/snapshot/$svc.zip" ;;
  selesai)   exec "$BIN/vps-selesai.sh" ;;
  *)         echo tolak; exit 1 ;;
esac
