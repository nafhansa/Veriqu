#!/usr/bin/env bash
# Buat sertifikat self-signed untuk pendengar HTTPS lokal (certs/origin.*). Aman dijalankan berulang.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p certs
[ -s certs/origin.key ] && { echo "certs/origin.* sudah ada"; exit 0; }
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -keyout certs/origin.key -out certs/origin.crt 2>/dev/null
chmod 600 certs/origin.key
echo "sertifikat dibuat di certs/"
