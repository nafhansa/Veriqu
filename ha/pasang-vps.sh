#!/usr/bin/env bash
# Pasang siaga di VPS (jalankan sebagai root di VPS). Aman diulang. Tidak menyentuh layanan lain.
# Prasyarat: /opt/veriqu/repo (clone repo ini) dan /opt/veriqu/stack.env (salinan .env STB, mode 600).
set -eu
B=/opt/veriqu
mkdir -p $B/ha-bin $B/state/snapshot $B/certs
cp $B/repo/ha/{vps-lib,vps-perintah,vps-aktifkan,vps-bekukan,vps-selesai,vps-watchdog}.sh $B/repo/ha/cadangkan.py $B/ha-bin/
chmod 755 $B/ha-bin/*
cp $B/repo/ha/docker-compose.vps.yml $B/docker-compose.yml
[ -s $B/certs/origin.key ] || (cd $B && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" -keyout certs/origin.key -out certs/origin.crt 2>/dev/null && chmod 644 certs/origin.key)
[ -f $B/state/mode ] || echo standby > $B/state/mode
[ -s $B/stack.env ] || { echo "stack.env belum ada"; exit 1; }
docker compose --env-file $B/stack.env -f $B/docker-compose.yml build product-service
echo '* * * * * root /opt/veriqu/ha-bin/vps-watchdog.sh' > /etc/cron.d/veriqu-ha
cat > /etc/logrotate.d/veriqu-ha <<'L'
/var/log/veriqu-ha.log { weekly rotate 4 compress missingok notifempty }
L
echo "terpasang"
