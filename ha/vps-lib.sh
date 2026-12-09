# Bagian bersama skrip siaga di VPS (di-source, bukan dijalankan).
B=/opt/veriqu
S=$B/state
BIN=$B/ha-bin
LOG=/var/log/veriqu-ha.log
mkdir -p "$S/snapshot"

log()  { echo "$(date '+%F %T') [vps] $*" >> "$LOG"; }
mode() { cat "$S/mode" 2>/dev/null || echo standby; }
setmode() { echo "$1" > "$S/mode"; log "mode -> $1"; }
dc()   { docker compose --env-file "$B/stack.env" -f "$B/docker-compose.yml" --profile tunnel "$@"; }
kunci(){ exec 8>"$S/lock"; flock -w 240 8 || { log "gagal mengambil kunci"; exit 1; }; }

# Isi volume satu layanan dari zip snapshot (volume dikosongkan dulu).
pulihkan() {
  local svc=$1
  docker run --rm -v "veriqu_${svc}_data:/d" -v "$S/snapshot:/z:ro" alpine:3.22 \
    sh -c "find /d -mindepth 1 -delete && unzip -q /z/$svc.zip -d /d"
}
sehat() { curl -sf -m 5 "http://127.0.0.1:18080/api/products?perPage=1" >/dev/null; }
