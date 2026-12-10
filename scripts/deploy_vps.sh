#!/usr/bin/env bash
# deploy_vps.sh: jalan di VPS lewat cron tiap menit (lihat pasang_deploy_vps.sh).
# Menarik origin/main ke /opt/veriqu/repo, lalu memulai ulang hanya yang perlu:
#   integrasi/         -> restart kontainer veriqu-integrasi, cek /health
#   gateway/ (mode primary saja) -> uji nginx -t lalu restart gateway
#   ha/                -> TIDAK diterapkan otomatis (penjaga failover berjalan dari /opt/veriqu/ha-bin);
#                         dicatat di log supaya disalin dengan tangan setelah dibaca.
# Hanya menyentuh stack Veriqu. Layanan lain di VPS tidak disentuh.
set -u
REPO=/opt/veriqu/repo
STACK=/opt/veriqu
LOG=/var/log/veriqu-deploy.log
MODE_FILE=$STACK/state/mode

exec 9>/var/lock/veriqu-deploy.lock
flock -n 9 || exit 0
log() { echo "$(date '+%F %T') [deploy-vps] $*" >> "$LOG"; }

cd "$REPO" || exit 1
git fetch -q origin main 2>>"$LOG" || exit 0
OLD=$(git rev-parse HEAD); NEW=$(git rev-parse origin/main)
[ "$OLD" = "$NEW" ] && exit 0

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  log "berhenti: ada perubahan lokal di VPS, ${OLD:0:7} tidak ditarik ke ${NEW:0:7}"; exit 1
fi
MODE=$(cat "$MODE_FILE" 2>/dev/null || echo ?)
CHG=$(git diff --name-only "$OLD" "$NEW")
log "commit baru ${NEW:0:7} (dari ${OLD:0:7}), mode=$MODE, berkas berubah: $(echo "$CHG" | wc -l)"
git merge --ff-only -q origin/main 2>>"$LOG" || { log "gagal fast-forward, berhenti"; exit 1; }

DC=(docker compose --env-file "$STACK/stack.env" -f "$STACK/docker-compose.yml")

if echo "$CHG" | grep -q '^integrasi/'; then
  if docker restart veriqu-integrasi >>"$LOG" 2>&1; then
    ok=0
    for i in $(seq 1 15); do
      [ "$(curl -s -o /dev/null -m 3 -w '%{http_code}' http://127.0.0.1:18787/health)" = 200 ] && { ok=1; break; }
      sleep 2
    done
    [ $ok = 1 ] && log "integrasi direstart, /health 200" || log "PERINGATAN: integrasi tidak 200 setelah restart"
  else
    log "PERINGATAN: restart veriqu-integrasi gagal"
  fi
fi

if echo "$CHG" | grep -q '^gateway/'; then
  if [ "$MODE" = primary ]; then
    if "${DC[@]}" exec -T gateway nginx -t >>"$LOG" 2>&1; then
      "${DC[@]}" restart gateway >>"$LOG" 2>&1 && log "gateway direstart (mode primary)"
    else
      log "nginx -t gagal, mengembalikan ke ${OLD:0:7}"; git reset -q --hard "$OLD"; exit 1
    fi
  else
    log "gateway/ berubah, tidak ada gateway yang berjalan (mode $MODE); berlaku saat VPS mengambil alih"
  fi
fi

if echo "$CHG" | grep -q '^ha/'; then
  log "CATATAN: ha/ berubah. Penjaga failover TIDAK diperbarui otomatis; tinjau lalu salin ke /opt/veriqu/ha-bin dengan tangan"
fi
exit 0
