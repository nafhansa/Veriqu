#!/usr/bin/env bash
# pasang_deploy_vps.sh: jalankan sekali di VPS sebagai root, dari /opt/veriqu/repo.
set -eu
[ "$(id -u)" = 0 ] || { echo "jalankan sebagai root"; exit 1; }
cd "$(dirname "$0")/.."
install -m 755 scripts/deploy_vps.sh /usr/local/bin/veriqu-deploy-vps
printf '# deploy otomatis Veriqu dari GitHub (origin/main)\n* * * * * root /usr/local/bin/veriqu-deploy-vps\n' > /etc/cron.d/veriqu-deploy
chmod 644 /etc/cron.d/veriqu-deploy
touch /var/log/veriqu-deploy.log
echo "terpasang. log: /var/log/veriqu-deploy.log"
