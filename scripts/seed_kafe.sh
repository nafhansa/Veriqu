#!/usr/bin/env bash
# Isi product-service dengan menu contoh (data/menu_contoh.json) dan direktori kafe Bandung
# (data/cafes_bandung.json, sumber OpenStreetMap). Aman dijalankan berulang.
# HAPUS_PRODUK_LAMA=1 bash scripts/seed_kafe.sh  -> hapus dulu produk contoh lama (fashion/food)
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
PRODUCT=http://localhost:8091
PT=$(curl -sf -X POST "$PRODUCT/api/collections/_superusers/auth-with-password" \
  -H 'Content-Type: application/json' \
  -d "{\"identity\":\"$SU_EMAIL\",\"password\":\"$SU_PASSWORD\"}" | jq -r .token)

if [ "${HAPUS_PRODUK_LAMA:-0}" = "1" ]; then
  curl -sfG "$PRODUCT/api/collections/products/records" -H "Authorization: $PT" \
    --data-urlencode "perPage=500" --data-urlencode "filter=category='fashion' || category='food'" | jq -r '.items[].id' | while read -r id; do
    curl -sf -X DELETE "$PRODUCT/api/collections/products/records/$id" -H "Authorization: $PT" >/dev/null
  done
  echo "produk lama dihapus"
fi

ADA=$(curl -sfG "$PRODUCT/api/collections/products/records" --data-urlencode "perPage=1" \
  --data-urlencode "filter=title='Kopi Susu Gula Aren'" | jq -r .totalItems)
if [ "$ADA" = "0" ]; then
  jq -c '.menu[] | {title, description, category, price, stock, recipe}' data/menu_contoh.json | while read -r p; do
    curl -sf -X POST "$PRODUCT/api/collections/products/records" -H "Authorization: $PT" \
      -H 'Content-Type: application/json' -d "$p" >/dev/null
  done
  echo "$(jq '.menu|length' data/menu_contoh.json) menu di-seed"
fi

KAFE=$(curl -sf "$PRODUCT/api/collections/cafes/records?perPage=1" | jq -r .totalItems)
if [ "$KAFE" = "0" ]; then
  jq -c '.cafes[]' data/cafes_bandung.json | while read -r c; do
    curl -sf -X POST "$PRODUCT/api/collections/cafes/records" -H "Authorization: $PT" \
      -H 'Content-Type: application/json' -d "$c" >/dev/null || echo "gagal: $(jq -r .name <<<"$c")"
  done
  echo "$(jq '.cafes|length' data/cafes_bandung.json) kafe di-seed"
fi
