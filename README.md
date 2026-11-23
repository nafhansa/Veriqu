# Veriqu (katalogku-pocketbase)

Backend Veriqu berbasis microservice: empat service PocketBase (v0.40.5) dan satu API gateway Nginx, dijalankan dengan Docker Compose. Nama folder dan repositori tetap `katalogku-pocketbase` agar volume Docker yang sudah berisi data tidak terputus.

| Konteks | Service | Fungsi | Port host | Prefix gateway |
|---|---|---|---|---|
| Gateway | gateway (Nginx) | Satu pintu masuk API | 8080 | `/api/...` |
| Katalog Produk | product-service | Koleksi `products` (hanya admin yang menulis) | 8091 | `/api/products` |
| Akun dan Favorit | account-service | `users` dan `favorites` | 8092 | `/api/auth`, `/api/favorites` |
| Ulasan dan Rating | review-service | `reviews` (rating 1 sampai 5, satu ulasan per pengguna per produk) | 8093 | `/api/reviews` |
| Sinyal Kualitas Produk | signal-service | Ringkasan anonim per produk, butuh `X-API-Key` | tidak dipublikasikan | `/api/signals/products/{productId}` |

Port 8091 sampai 8093 membuka dashboard `/_/` untuk admin lewat LAN atau Tailscale.

## Aturan per konteks

- **Review**: identitas pengulas diambil dari token akun (hook `pb_hooks/review` menanyakan ke account-service), bukan dari isi permintaan. `user_id` yang dikirim aplikasi diabaikan. Hanya pemilik yang boleh mengubah atau menghapus ulasannya, dan pemilik tidak bisa diganti.
- **Sinyal**: signal-service membaca hitungan lewat REST dari product, review, dan account service (rute `/api/internal/...`, dilindungi `INTERNAL_KEY`, tidak diteruskan gateway). Jumlah 1 sampai 4 disembunyikan (`null`), produk terkait hanya muncul jika dipilih oleh minimal 5 pengguna. Respons membawa `source` dan `retrievedAt`.
- Kunci kelompok mitra: satu kunci per kelompok di `SIGNALS_API_KEYS` (format `kelompok:kunci,kelompok2:kunci2`), hanya baca.

## Menjalankan

```bash
cp .env.example .env        # isi SU_PASSWORD, INTERNAL_KEY, SIGNALS_API_KEYS dengan nilai acak
docker compose up -d --build
set -a; source .env; set +a
for s in product-service account-service review-service signal-service; do
  docker compose exec -T $s pocketbase superuser upsert "$SU_EMAIL" "$SU_PASSWORD" --dir=/pb_data
done
bash scripts/bootstrap.sh   # koleksi products dan favorites, 5 produk contoh, export skema
bash scripts/smoke.sh       # uji kontrak API lewat gateway
```

Koleksi `reviews` diimpor dari `pb_schema/review_collections.json` (Dashboard review-service, Settings, Import collections). Nilai acak dapat dibuat dengan `openssl rand -hex 24`.

Uji manual: buka `api.http` dengan ekstensi REST Client di VS Code, atau impor `postman/`.

## Struktur

- `docker-compose.yml`, `pocketbase/Dockerfile`, `gateway/nginx.conf`: infrastruktur
- `pb_hooks/`: aturan bisnis per service (review, account, signal), dimuat PocketBase dari `/pb_hooks`
- `pb_schema/`: skema koleksi hasil export
- `scripts/bootstrap.sh`, `scripts/smoke.sh`: otomasi dan smoke test
- `seed.http`, `api.http`, `postman/`: request uji

## Catatan keamanan

`.env` tidak pernah di-commit. Kunci `INTERNAL_KEY` dan `SIGNALS_API_KEYS` bersifat rahasia dan dibagikan hanya ke kelompok yang bersangkutan.
