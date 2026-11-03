#!/usr/bin/env bash
# Bootstrap koleksi & data contoh KatalogKu. Jalankan di server, dari folder proyek.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a              # butuh SU_EMAIL, SU_PASSWORD
PRODUCT=http://localhost:8091
ACCOUNT=http://localhost:8092

auth() {  # $1 = base url
  curl -sf -X POST "$1/api/collections/_superusers/auth-with-password" \
    -H 'Content-Type: application/json' \
    -d "{\"identity\":\"$SU_EMAIL\",\"password\":\"$SU_PASSWORD\"}" | jq -r .token
}
exists() { # $1 base, $2 token, $3 collection
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$1/api/collections/$3" -H "Authorization: $2")" = "200" ]
}

PT=$(auth "$PRODUCT"); AT=$(auth "$ACCOUNT")

# --- products (product-service)
if ! exists "$PRODUCT" "$PT" products; then
  curl -sf -X POST "$PRODUCT/api/collections" -H "Authorization: $PT" \
    -H 'Content-Type: application/json' -d '{
    "name":"products","type":"base",
    "fields":[
      {"name":"title","type":"text","required":true},
      {"name":"description","type":"text"},
      {"name":"category","type":"text","required":true},
      {"name":"price","type":"number","required":true,"min":0},
      {"name":"rating","type":"number","min":0,"max":5},
      {"name":"stock","type":"number","onlyInt":true},
      {"name":"thumbnail","type":"url"}
    ],
    "listRule":"","viewRule":"",
    "createRule":null,"updateRule":null,"deleteRule":null
  }' >/dev/null && echo "products dibuat"
fi

# --- favorites (account-service)
if ! exists "$ACCOUNT" "$AT" favorites; then
  USERS_ID=$(curl -sf "$ACCOUNT/api/collections/users" -H "Authorization: $AT" | jq -r .id)
  jq -n --arg uid "$USERS_ID" '{
    name:"favorites", type:"base",
    fields:[
      {name:"user", type:"relation", required:true, collectionId:$uid, cascadeDelete:true, maxSelect:1},
      {name:"product_id", type:"text", required:true}
    ],
    indexes:["CREATE UNIQUE INDEX idx_favorites_user_product ON favorites (user, product_id)"],
    listRule:"user = @request.auth.id",
    viewRule:"user = @request.auth.id",
    createRule:"@request.auth.id != \"\" && @request.body.user = @request.auth.id",
    updateRule:null,
    deleteRule:"user = @request.auth.id"
  }' | curl -sf -X POST "$ACCOUNT/api/collections" -H "Authorization: $AT" \
        -H 'Content-Type: application/json' -d @- >/dev/null && echo "favorites dibuat"
fi

# --- pastikan field autodate created/updated ada (PocketBase v0.23+ tidak membuatnya otomatis)
ensure_autodate() { # $1 base, $2 token, $3 collection
  local col; col=$(curl -sf "$1/api/collections/$3" -H "Authorization: $2")
  if [ "$(jq '[.fields[].name]|index("created")' <<<"$col")" = "null" ]; then
    jq '.fields += [{"name":"created","type":"autodate","onCreate":true,"onUpdate":false},
                    {"name":"updated","type":"autodate","onCreate":true,"onUpdate":true}]' <<<"$col" \
      | curl -sf -X PATCH "$1/api/collections/$3" -H "Authorization: $2" \
          -H 'Content-Type: application/json' -d @- >/dev/null && echo "autodate ditambah ke $3"
  fi
}
ensure_autodate "$PRODUCT" "$PT" products
ensure_autodate "$ACCOUNT" "$AT" favorites

# --- seed 5 produk bila kosong
TOTAL=$(curl -sf "$PRODUCT/api/collections/products/records?perPage=1" | jq -r .totalItems)
if [ "$TOTAL" = "0" ]; then
  jq -c '.[]' <<'EOF' | while read -r p; do
[
 {"title":"Kemeja Batik Parang","description":"Kemeja batik motif parang, bahan katun.","category":"fashion","price":185000,"rating":4.6,"stock":24,"thumbnail":"https://picsum.photos/seed/batik/400/300"},
 {"title":"Kopi Arabika Gayo 250g","description":"Biji kopi arabika Gayo, medium roast.","category":"food","price":89000,"rating":4.8,"stock":60,"thumbnail":"https://picsum.photos/seed/kopi/400/300"},
 {"title":"Tas Anyaman Rotan","description":"Tas tangan anyaman rotan handmade.","category":"fashion","price":150000,"rating":4.3,"stock":15,"thumbnail":"https://picsum.photos/seed/rotan/400/300"},
 {"title":"Sambal Roa Botol","description":"Sambal roa khas Manado, pedas gurih.","category":"food","price":45000,"rating":4.7,"stock":80,"thumbnail":"https://picsum.photos/seed/sambal/400/300"},
 {"title":"Sepatu Kanvas Putih","description":"Sepatu kanvas casual unisex.","category":"fashion","price":210000,"rating":4.1,"stock":32,"thumbnail":"https://picsum.photos/seed/sepatu/400/300"}
]
EOF
    curl -sf -X POST "$PRODUCT/api/collections/products/records" -H "Authorization: $PT" \
      -H 'Content-Type: application/json' -d "$p" >/dev/null
  done
  echo "5 produk di-seed"
fi

# --- export skema ke Git (pb_schema/)
curl -sf "$PRODUCT/api/collections?perPage=200" -H "Authorization: $PT" \
  | jq '.items | map(select(.name=="products"))' > pb_schema/product_collections.json
curl -sf "$ACCOUNT/api/collections?perPage=200" -H "Authorization: $AT" \
  | jq '.items | map(select(.name=="favorites"))' > pb_schema/account_collections.json
echo "selesai"
