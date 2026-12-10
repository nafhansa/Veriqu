#!/usr/bin/env bash
# pasang_deploy.sh: jalankan sekali di STB sebagai root, dari folder proyek.
#   cd /www/apps/katalogku-pocketbase && bash scripts/pasang_deploy.sh
# Memasang deploy otomatis (cron tiap menit). Token Cloudflare diisi terpisah, lihat deploy_otomatis.sh.
set -eu
[ "$(id -u)" = 0 ] || { echo "jalankan sebagai root"; exit 1; }
cd "$(dirname "$0")/.."
install -m 755 scripts/deploy_otomatis.sh /usr/local/bin/veriqu-deploy
cat > /etc/cron.d/veriqu-deploy <<E
# deploy otomatis dari GitHub (origin/main) lalu purge cache Cloudflare
* * * * * root APP=$(pwd) /usr/local/bin/veriqu-deploy
E
chmod 644 /etc/cron.d/veriqu-deploy
touch /var/log/veriqu-deploy.log
echo "terpasang. log: /var/log/veriqu-deploy.log"
[ -r /etc/veriqu-deploy.env ] || echo "catatan: /etc/veriqu-deploy.env belum ada, purge cache dilewati sampai token diisi"
