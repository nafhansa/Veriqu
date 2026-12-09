#!/usr/bin/env bash
# Akhir serah-terima: STB sudah melayani lagi, VPS kembali siaga (stack dimatikan, data tetap di volume dan snapshot).
set -u
. /opt/veriqu/ha-bin/vps-lib.sh
kunci
[ "$(mode)" = handback ] || { echo tolak; exit 1; }
dc down >/dev/null 2>&1
setmode standby; echo ok
