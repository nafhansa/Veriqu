#!/usr/bin/env bash
set -euo pipefail
B=${1:-http://localhost:8080/api}
echo "1 health:  $(curl -s $B/health)"
PID=$(curl -s "$B/products?perPage=5&sort=-created" | jq -r '.items[0].id')
echo "2/4 produk: $PID"
echo "3 cari:    $(curl -s -G "$B/products" --data-urlencode "filter=title~'kopi'" | jq '.totalItems')"
EMAIL="smoke$(date +%s)@itb.ac.id"
curl -s -X POST $B/auth/records -H 'Content-Type: application/json' \
  -d "{\"name\":\"Smoke\",\"email\":\"$EMAIL\",\"password\":\"rahasia123\",\"passwordConfirm\":\"rahasia123\"}" >/dev/null
LOGIN=$(curl -s -X POST $B/auth/auth-with-password -H 'Content-Type: application/json' \
  -d "{\"identity\":\"$EMAIL\",\"password\":\"rahasia123\"}")
TOKEN=$(jq -r .token <<<"$LOGIN"); UID_=$(jq -r .record.id <<<"$LOGIN")
FAV=$(curl -s -X POST $B/favorites -H "Authorization: $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"user\":\"$UID_\",\"product_id\":\"$PID\"}" | jq -r .id)
echo "7 favorit: $FAV"
echo "dup (harus 400): $(curl -s -o /dev/null -w '%{http_code}' -X POST $B/favorites -H "Authorization: $TOKEN" -H 'Content-Type: application/json' -d "{\"user\":\"$UID_\",\"product_id\":\"$PID\"}")"
echo "8 daftar:  $(curl -s $B/favorites -H "Authorization: $TOKEN" | jq '.items|length')"
echo "tanpa token (harus 0 item, favorit orang lain tidak bocor): $(curl -s $B/favorites | jq '.items|length')"
echo "tulis produk tanpa token (harus 403): $(curl -s -o /dev/null -w '%{http_code}' -X POST $B/products -H 'Content-Type: application/json' -d '{"title":"x","category":"kopi","price":1}')"
echo "9 hapus:   $(curl -s -o /dev/null -w '%{http_code}' -X DELETE $B/favorites/$FAV -H "Authorization: $TOKEN")"  # 204 (token dikirim tanpa awalan Bearer, sama seperti aplikasi)
