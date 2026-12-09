#!/usr/bin/env bash
# Awal serah-terima ke STB: hentikan penyajian dari VPS, ambil cadangan terbaru (jadi snapshot).
set -u
. /opt/veriqu/ha-bin/vps-lib.sh
kunci
[ "$(mode)" = primary ] || { echo tolak; exit 1; }
dc stop tunnel origin-tls >/dev/null 2>&1
if python3 "$BIN/cadangkan.py" --project veriqu --env "$B/stack.env" --out "$S/snapshot" >>"$LOG" 2>&1; then
  for s in product account review signal; do date +%s > "$S/snapshot/$s.waktu"; done
  setmode handback; echo ok
else
  log "bekukan GAGAL: cadangan; tunnel dinyalakan lagi"
  dc up -d tunnel origin-tls >/dev/null 2>&1
  echo gagal; exit 1
fi
