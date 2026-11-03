# katalogku-pocketbase

Backend KatalogKu berbasis microservice: dua service PocketBase (v0.40.5) dan satu API gateway Nginx, dijalankan dengan Docker Compose.

| Service | Fungsi | Port host | Prefix gateway |
|---|---|---|---|
| gateway (Nginx) | Satu pintu masuk API | 8080 | `/api/...` |
| product-service | PocketBase, koleksi `products` | 8091 (dashboard `/_/`) | `/api/products` |
| account-service | PocketBase, koleksi `users` dan `favorites` | 8092 (dashboard `/_/`) | `/api/auth`, `/api/favorites` |

## Menjalankan

```bash
cp .env.example .env        # isi SU_PASSWORD dengan password kuat
docker compose up -d --build
for s in product-service account-service; do
  docker compose exec -T $s pocketbase superuser upsert "$SU_EMAIL" "$SU_PASSWORD" --dir=/pb_data
done
bash scripts/bootstrap.sh   # koleksi, rules, 5 produk contoh, export skema ke pb_schema/
bash scripts/smoke.sh       # uji kontrak API lewat gateway
```

Uji manual: buka `api.http` dengan ekstensi REST Client di VS Code.

## Struktur

- `docker-compose.yml`, `pocketbase/Dockerfile`, `gateway/nginx.conf`: infrastruktur
- `pb_schema/`: skema koleksi hasil export
- `scripts/bootstrap.sh`, `scripts/smoke.sh`: otomasi dan smoke test
- `seed.http`, `api.http`: request uji

## Catatan keamanan

`.env` tidak pernah di-commit. Dashboard (8091, 8092) hanya untuk admin; akses lewat LAN atau Tailscale.
