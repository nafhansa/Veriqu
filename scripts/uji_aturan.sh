#!/usr/bin/env bash
# Uji aturan review dan sinyal lewat gateway: membuat 6 akun sementara lalu menghapusnya.
# Jalankan di server: bash scripts/uji_aturan.sh
cd "$(dirname "$0")/.."; set -a; . ./.env; set +a
GW=http://localhost:8080/api
UJI=$(echo "$SIGNALS_API_KEYS" | tr ',' '\n' | grep '^uji:' | cut -d: -f2)
code() { curl -s -o /tmp/o.json -w '%{http_code}' "$@"; }
SUA=$(curl -sf -X POST localhost:8092/api/collections/_superusers/auth-with-password -H 'Content-Type: application/json' -d "{\"identity\":\"$SU_EMAIL\",\"password\":\"$SU_PASSWORD\"}" | jq -r .token)
SUR=$(curl -sf -X POST localhost:8093/api/collections/_superusers/auth-with-password -H 'Content-Type: application/json' -d "{\"identity\":\"$SU_EMAIL\",\"password\":\"$SU_PASSWORD\"}" | jq -r .token)
PA=$(curl -s "$GW/products?perPage=2&sort=created" | jq -r '.items[0].id'); PB=$(curl -s "$GW/products?perPage=2&sort=created" | jq -r '.items[1].id')
declare -a TOK UID_
for i in 1 2 3 4 5 6; do
  curl -s -X POST $GW/auth/records -H 'Content-Type: application/json' -d "{\"email\":\"tes-vq-$i@example.test\",\"password\":\"Sandi-uji-$i-xyz\",\"passwordConfirm\":\"Sandi-uji-$i-xyz\",\"name\":\"Uji $i\"}" >/dev/null
  R=$(curl -s -X POST $GW/auth/auth-with-password -H 'Content-Type: application/json' -d "{\"identity\":\"tes-vq-$i@example.test\",\"password\":\"Sandi-uji-$i-xyz\"}")
  TOK[$i]=$(echo "$R" | jq -r .token); UID_[$i]=$(echo "$R" | jq -r .record.id)
done
echo "[1] tanpa token buat ulasan   : $(code -X POST $GW/reviews -H 'Content-Type: application/json' -d "{\"product_id\":\"$PA\",\"rating\":5}")  (harus 400/401)"
echo "[2] user_id palsu di body     : $(code -X POST $GW/reviews -H "Authorization: ${TOK[1]}" -H 'Content-Type: application/json' -d "{\"product_id\":\"$PA\",\"user_id\":\"penyusup\",\"rating\":5,\"comment\":\"bagus\"}")  user_id tersimpan sama dengan pemilik token: $([ "$(jq -r .user_id /tmp/o.json)" = "${UID_[1]}" ] && echo YA || echo TIDAK)"
RID=$(jq -r .id /tmp/o.json)
echo "[3] ulasan ganda user sama    : $(code -X POST $GW/reviews -H "Authorization: ${TOK[1]}" -H 'Content-Type: application/json' -d "{\"product_id\":\"$PA\",\"rating\":4}")  (harus 400)"
echo "[4] rating 6                  : $(code -X POST $GW/reviews -H "Authorization: ${TOK[2]}" -H 'Content-Type: application/json' -d "{\"product_id\":\"$PB\",\"rating\":6}")  (harus 400)"
echo "[5] rating 0                  : $(code -X POST $GW/reviews -H "Authorization: ${TOK[2]}" -H 'Content-Type: application/json' -d "{\"product_id\":\"$PB\",\"rating\":0}")  (harus 400)"
echo "[6] user lain ubah ulasan     : $(code -X PATCH $GW/reviews/$RID -H "Authorization: ${TOK[2]}" -H 'Content-Type: application/json' -d '{"comment":"dibajak"}')  (harus 403)"
echo "[7] user lain hapus ulasan    : $(code -X DELETE $GW/reviews/$RID -H "Authorization: ${TOK[2]}")  (harus 403)"
echo "[8] pemilik ubah + coba ganti owner: $(code -X PATCH $GW/reviews/$RID -H "Authorization: ${TOK[1]}" -H 'Content-Type: application/json' -d '{"comment":"sangat bagus","user_id":"lain"}')  owner tetap: $([ "$(jq -r .user_id /tmp/o.json)" = "${UID_[1]}" ] && echo YA || echo TIDAK)"
echo "[9] signals tanpa kunci       : $(code $GW/signals/products/$PA)  (harus 401)"
echo "[10] rute internal via gateway: $(code $GW/internal/stats/$PA)  (harus 404)"
echo "[11] rute internal kunci salah: $(code localhost:8093/api/internal/stats/$PA -H 'X-Internal-Key: salah')  (harus 403)"
# data: user 2..3 ulasan + semua favorit A dan B
for i in 2 3; do code -X POST $GW/reviews -H "Authorization: ${TOK[$i]}" -H 'Content-Type: application/json' -d "{\"product_id\":\"$PA\",\"rating\":$((i+1))}" >/dev/null; done
for i in 1 2 3; do for P in $PA $PB; do code -X POST $GW/favorites -H "Authorization: ${TOK[$i]}" -H 'Content-Type: application/json' -d "{\"user\":\"${UID_[$i]}\",\"product_id\":\"$P\"}" >/dev/null; done; done
echo "[12] 3 ulasan, 3 favorit (disembunyikan):"; curl -s $GW/signals/products/$PA -H "X-API-Key: $UJI" | jq -c '{avgRating,reviewCount,favoriteCount,related,source}'
for i in 4 5 6; do code -X POST $GW/reviews -H "Authorization: ${TOK[$i]}" -H 'Content-Type: application/json' -d "{\"product_id\":\"$PA\",\"rating\":5}" >/dev/null; done
for i in 4 5 6; do for P in $PA $PB; do code -X POST $GW/favorites -H "Authorization: ${TOK[$i]}" -H 'Content-Type: application/json' -d "{\"user\":\"${UID_[$i]}\",\"product_id\":\"$P\"}" >/dev/null; done; done
echo "[13] 6 ulasan, 6 favorit (tampil):"; curl -s $GW/signals/products/$PA -H "X-API-Key: $UJI" | jq -c '{avgRating,reviewCount,favoriteCount,related,source,retrievedAt}'
echo "[14] produk tidak ada: $(code $GW/signals/products/tidakada1234567 -H "X-API-Key: $UJI")  (harus 404)"
# bersih-bersih
for i in 1 2 3 4 5 6; do
  for r in $(curl -s -G localhost:8093/api/collections/reviews/records --data-urlencode "filter=user_id='${UID_[$i]}'" | jq -r '.items[].id'); do curl -s -o /dev/null -X DELETE localhost:8093/api/collections/reviews/records/$r -H "Authorization: $SUR"; done
done
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -X DELETE localhost:8092/api/collections/users/records/${UID_[$i]} -H "Authorization: $SUA"; done
echo "sisa ulasan: $(curl -s localhost:8093/api/collections/reviews/records | jq .totalItems), sisa favorit uji: $(curl -s localhost:8092/api/collections/favorites/records -H "Authorization: $SUA" | jq .totalItems)"
