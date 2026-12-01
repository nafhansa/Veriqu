# Veriqu (katalogku-pocketbase)

Backend Veriqu berbasis microservice: empat service PocketBase (v0.40.5) dan satu API gateway Nginx, dijalankan dengan Docker Compose. Nama folder dan repositori tetap `katalogku-pocketbase` agar volume Docker yang sudah berisi data tidak terputus.

| Konteks | Service | Fungsi | Port host | Prefix gateway |
|---|---|---|---|---|
| Gateway | gateway (Nginx) | Satu pintu masuk API | 8080 | `/api/...` |
| Katalog Produk | product-service | Koleksi `products` (menu kafe + resep) dan `cafes` (direktori kafe Bandung dari OpenStreetMap); hanya admin yang menulis | 8091 | `/api/products`, `/api/cafes` |
| Akun dan Favorit | account-service | `users` dan `favorites` | 8092 | `/api/auth`, `/api/favorites` |
| Ulasan dan Rating | review-service | `reviews` (rating 1 sampai 5, satu ulasan per pengguna per produk) | 8093 | `/api/reviews` |
| Sinyal Kualitas Produk | signal-service | Ringkasan anonim per produk, butuh `X-API-Key` | tidak dipublikasikan | `/api/signals/products/{productId}` |

Port 8091 sampai 8093 membuka dashboard `/_/` untuk admin lewat LAN atau Tailscale.

## Arsitektur

```
Internet --> Cloudflare Tunnel --> gateway (Nginx :80) --+--> product-service (PocketBase, DB sendiri)
                                                         +--> account-service (PocketBase, DB sendiri)
                                                         +--> review-service  (PocketBase, DB sendiri)
                                                         +--> signal-service  (PocketBase, DB sendiri)
```

Setiap service punya database sendiri dan berjalan dalam kontainer dengan batas memori dan CPU (PocketBase 256 MB dan 0,5 CPU, gateway 64 MB dan 0,25 CPU, tunnel 128 MB dan 0,25 CPU). Service tidak membaca tabel service lain; signal-service hanya memanggil rute `/api/internal/*` yang tidak dibuka di gateway.

## Daftar endpoint

Basis URL publik: `https://veriqu.stei.fun/api`.

| Metode | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/health` | publik | Cek gateway |
| GET | `/products`, `/products/{id}` | publik | Daftar menu (filter, sort, paging PocketBase) dan detail menu beserta resep |
| GET | `/cafes`, `/cafes/{id}` | publik | Direktori kafe Kota Bandung: alamat, koordinat, jam buka, fasilitas |
| GET | `/docs/` | publik | Dokumentasi API interaktif (Redoc + `openapi.yaml`) |
| POST | `/auth/records` | publik | Daftar akun |
| POST | `/auth/auth-with-password` | publik | Login, mengembalikan token |
| GET, POST, DELETE | `/favorites`, `/favorites/{id}` | token | Favorit milik sendiri, satu produk satu kali |
| GET | `/reviews?filter=product_id='{id}'` | publik | Ulasan per produk |
| POST, PATCH, DELETE | `/reviews`, `/reviews/{id}` | token | Hanya pemilik ulasan yang boleh mengubah atau menghapus |
| GET | `/signals/products/{productId}` | `X-API-Key` | Ringkasan anonim: avgRating, reviewCount, favoriteCount, related, source, retrievedAt |

## Cara mendapat akses

- Endpoint publik (produk, ulasan) dapat dipanggil tanpa kunci.
- Fitur akun: daftar lewat `POST /auth/records`, login, lalu kirim token pada header `Authorization`.
- Sinyal kualitas untuk kelompok mitra: minta `X-API-Key` ke tim Veriqu. Satu kunci per kelompok, hanya baca.

## Contoh request

```bash
BASE=https://veriqu.stei.fun/api
curl "$BASE/health"
curl "$BASE/products?perPage=5&sort=-created"
curl -X POST "$BASE/auth/auth-with-password" -H 'Content-Type: application/json' \
  -d '{"identity":"user@contoh.id","password":"rahasia123"}'
curl -H "X-API-Key: <kunci-kelompok>" "$BASE/signals/products/<productId>"
```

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
bash scripts/bootstrap.sh   # koleksi products, cafes, favorites; seed menu dan kafe; export skema
python3 scripts/seed_ulasan_uji.py   # opsional: ulasan dan favorit dari 6 akun uji
bash scripts/smoke.sh       # uji kontrak API lewat gateway
```

Tunnel publik permanen: isi `TUNNEL_TOKEN` di `.env` (hostname di dashboard Cloudflare diarahkan ke `http://gateway:80`), lalu `docker compose --profile tunnel up -d`.

Koleksi `reviews` diimpor dari `pb_schema/review_collections.json` (Dashboard review-service, Settings, Import collections). Nilai acak dapat dibuat dengan `openssl rand -hex 24`.

Uji manual: buka `api.http` dengan ekstensi REST Client di VS Code, atau impor `postman/`.

## Sumber data

Menu, harga, dan resep di `data/menu_contoh.json` ditulis tim Veriqu sebagai data contoh, bukan menu kafe tertentu. Direktori kafe di `data/cafes_bandung.json` diambil dari OpenStreetMap lewat Nominatim pada 1 Desember 2026 (© kontributor OpenStreetMap, ODbL 1.0); lihat `data/ATRIBUSI.md`. Ulasan contoh berasal dari akun bernama "Akun Uji 1" sampai "Akun Uji 6".

Untuk database lama yang masih berisi produk contoh fashion/food: `HAPUS_PRODUK_LAMA=1 bash scripts/seed_kafe.sh`.

## Struktur

- `docker-compose.yml`, `pocketbase/Dockerfile`, `gateway/nginx.conf`: infrastruktur
- `pb_hooks/`: aturan bisnis per service (review, account, signal), dimuat PocketBase dari `/pb_hooks`
- `pb_schema/`: skema koleksi hasil export
- `scripts/bootstrap.sh`, `scripts/seed_kafe.sh`, `scripts/seed_ulasan_uji.py`, `scripts/smoke.sh`: otomasi, data contoh, dan smoke test
- `data/`: menu contoh dan direktori kafe Bandung
- `docs/`: dokumentasi API yang disajikan gateway di `/api/docs/`
- `seed.http`, `api.http`, `postman/`: request uji

## Catatan keamanan

`.env` tidak pernah di-commit. Kunci `INTERNAL_KEY` dan `SIGNALS_API_KEYS` bersifat rahasia dan dibagikan hanya ke kelompok yang bersangkutan.
