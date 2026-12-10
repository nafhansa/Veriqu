# Layanan integrasi Veriqu

Layanan kecil yang menjawab satu pertanyaan: **kafe mana di Bandung yang cocok untuk bekerja hari ini?** Ia menggabungkan tiga sumber:

| Sumber | Peran | Cara dipakai |
|---|---|---|
| **Veriqu** | Direktori 277 kafe Bandung (alamat, jam buka, WiFi, area luar) | `GET /api/cafes`, publik |
| **Avela** (kelompok Rian) | Prakiraan PM2.5 untuk wilayah `bandung` | `GET /api/v1/public/areas/{id}/advisory`, `X-API-Key` |
| **FlowGanic** (kelompok Azqi) | Wilayah pilot dan pengolah sampah | `GET /api/wilayah`, `GET /api/pengolah`, `X-API-Key` |

Layanan ini **hanya membaca (GET)** dari ketiganya. Ia tidak pernah mengirim, mengubah, atau menghapus data di sistem mitra.

## Memanggil

```
GET /rekomendasi?buka_sampai=21:00&outdoor=bebas&wifi=ya&kecamatan=Coblong&q=kopi&limit=10
GET /health
```

| Parameter | Nilai | Arti |
|---|---|---|
| `buka_sampai` | `JJ:MM` | Hanya kafe yang masih buka sampai jam itu hari ini (WIB). Jam di bawah 06:00 dianggap lewat tengah malam. Kafe tanpa jam tercatat tetap muncul dengan skor lebih rendah. |
| `outdoor` | `ya`, `tidak`, `bebas` | `ya`: hanya yang punya area luar. `tidak`: hanya yang tidak tercatat punya area luar. |
| `wifi` | `ya`, `bebas` | `ya`: kafe dengan WiFi tercatat mendapat nilai tambah. |
| `kecamatan`, `q`, `limit` | teks, teks, 1 sampai 50 | Saringan kecamatan, pencarian nama, jumlah hasil (bawaan 20). |

Setiap jawaban memuat `source`, `retrievedAt`, `parameter`, `hasil[]`, `sumber` (status tiap sumber), dan `peringatan[]` bila ada data mitra yang tidak tersedia. Contoh nyata (Veriqu dan Avela dipanggil sungguhan, kunci FlowGanic belum dipasang):

```json
{
  "source": "veriqu-integrasi",
  "retrievedAt": "2026-12-09T15:08:04.383Z",
  "jumlah": 3,
  "sumber": {
    "veriqu": { "status": "ok", "jumlahKafe": 277 },
    "avela": { "status": "tidak_tersedia", "kategori": null, "pm25": null, "usiaMenit": null },
    "flowganic": { "status": "tanpa_kunci" }
  },
  "peringatan": [
    "Data udara tidak tersedia. Avela belum punya prakiraan PM2.5 untuk wilayah ini.",
    "Penanda peduli sampah tidak tersedia. Kunci FlowGanic belum dipasang di layanan ini."
  ]
}
```

## Skor

Skor dimulai dari 50 dan hanya memakai data yang benar-benar ada. Yang belum tercatat tidak dikarang.

| Faktor | Efek |
|---|---|
| WiFi tercatat, saat `wifi=ya` | +15 |
| Buka sampai jam yang diminta | +15 (tutup lebih awal: dikeluarkan; jam tidak tercatat: -5) |
| Udara tidak sehat atau lebih buruk **dan** kafe punya area luar | -25, penanda udara diberi catatan. Kafe tanpa area luar tidak berubah. |
| Berada di wilayah pilot FlowGanic yang punya pengolah aktif | +5, penanda `pedulisampah` |

Penanda "peduli sampah" bersifat **tingkat wilayah**: ia berarti kecamatan kafe itu masuk wilayah pilot FlowGanic dengan pengolah aktif, bukan bahwa kafe tersebut ikut program.

## Anticorruption layer

Istilah mitra tidak masuk ke dalam model Veriqu. Penerjemahnya ada di `src/avela.js` dan `src/flowganic.js`.

- **Avela:** angka PM2.5 diubah menjadi kategori ISPU (`baik` sampai 15,5; `sedang` sampai 55,4; `tidak_sehat` sampai 150,4; `sangat_tidak_sehat` sampai 250,4; di atasnya `berbahaya`, rujukan Permen LHK No. P.14/2020 yang juga dipakai Avela). Prakiraan yang kosong (`freshness: unavailable`) atau lebih tua dari `AVELA_MAX_AGE_MIN` (bawaan 360 menit) dinyatakan **tidak tersedia**, bukan dipakai.
- **FlowGanic:** wilayah dipetakan ke kafe lewat **nama kecamatan** (kolom `area` di Veriqu dengan `kecamatan` di `/wilayah`). Saat ini hanya satu wilayah pilot: RW 05 Lebak Siliwangi, Kecamatan Coblong.

## Ketahanan

| Kejadian | Perilaku |
|---|---|
| Mitra tidak menjawab | Panggilan dihentikan setelah **10 detik** (`TIMEOUT_MS`); rekomendasi tetap keluar dengan peringatan. |
| Mitra mati setelah pernah berhasil | Salinan terakhir dipakai (cache 15 menit, `CACHE_TTL_MS`), dan umur salinan disebut di peringatan. |
| 401/403, 429, 5xx, jawaban rusak, offline | Masing-masing punya pesan sendiri. Isi galat mentah mitra tidak pernah diteruskan ke pengguna. |
| Kunci mitra belum dipasang | Mitra itu tidak dipanggil; peringatan menyebut kuncinya belum ada. |
| Data kafe Veriqu sendiri gagal dan tidak ada salinan | 502 dengan pesan berbahasa Indonesia. |
| Avela dan FlowGanic dipanggil | Paralel, jadi satu mitra yang lambat tidak menumpuk waktu. |

Setiap panggilan ke pihak luar dicatat satu baris JSON (`mitra`, `status`, `ms`, `dari`).

## Kesepakatan integrasi

**Dengan Avela** (Mishael Gilland 18224005, Riantama Putra 18224061)
- Veriqu **membaca** `GET /api/v1/public/areas/bandung/advisory` memakai `X-API-Key` milik kelompok Veriqu. Wilayah: `bandung`. Veriqu tidak memakai data laporan warga atau fasilitas.
- Avela **membaca** ringkasan anonim Veriqu: `GET https://veriqu.stei.fun/api/signals/products/{productId}` dengan `X-API-Key` khusus Avela (hanya baca). Hitungan 1 sampai 4 disembunyikan; isi ulasan dan daftar favorit tidak pernah dibuka.
- Bila prakiraan Bandung kosong atau kedaluwarsa, Veriqu menampilkan "data udara tidak tersedia" dan tidak menurunkan skor kafe mana pun.
- Batas waktu panggilan 10 detik. Perubahan endpoint, format, atau kunci diberitahukan lewat chat kelompok sebelum berlaku.

**Dengan FlowGanic** (kelompok kononkatanya, Azqi)
- Veriqu **membaca** `GET /api/wilayah` dan `GET /api/pengolah` memakai `X-API-Key` milik kelompok Veriqu. Veriqu **tidak** memanggil `POST /permintaan` maupun `PATCH`, dan tidak membuka `/rekap` untuk umum.
- FlowGanic **membaca** ringkasan anonim Veriqu dengan `X-API-Key` khusus FlowGanic (hanya baca).
- Pemetaan wilayah: nama kecamatan di Veriqu (`area`) dicocokkan dengan `kecamatan` pada `/wilayah`. Wilayah di luar pilot tidak mendapat penanda.
- Tidak ada data per kafe yang dikirim ke FlowGanic. Penanda "peduli sampah" hanya menyatakan wilayah.

**Dari sisi Veriqu:** satu kunci terpisah per kelompok (`avela`, `flowganic`) di `SIGNALS_API_KEYS`; kunci tidak dibagikan di grup umum dan dapat dicabut per kelompok. Kontak: Nafhan Shafy Aulia (18224027) dan Muhammad Faris Daffa (18224025), kelompok K01 set I.

## Menjalankan

```bash
cd integrasi
cp .env.example .env        # isi AVELA_API_KEY dan FLOWGANIC_API_KEY
node server.js              # Node 18 atau lebih baru, tanpa dependensi
npm test                    # 27 uji, tanpa jaringan
```

`worker.js` adalah adaptor Cloudflare Workers dengan logika yang sama (`wrangler secret put AVELA_API_KEY`, dst.). Kunci mitra hanya dibaca dari variabel lingkungan atau secret platform; tidak pernah ada di repo atau di aplikasi mobile.

## Batasan yang perlu diketahui

- **Data FlowGanic berlabel `data_contoh`** (wilayah pilot untuk menguji alur koordinasi, bukan data operasional). Label itu diteruskan di `sumber.flowganic.sumberData`. Bentuk jawaban `/wilayah` dan `/pengolah` sudah diverifikasi dengan kunci nyata pada 9 Desember 2026 dan fixture uji mengikuti jawaban asli. Wilayah saat ini hanya tiga RW di Kecamatan Coblong (satu pilot: RW 05 Lebak Siliwangi), jadi penanda peduli sampah hanya bisa muncul untuk kafe di Coblong.
- **Data udara Bandung berubah-ubah.** Pada 9 Desember pagi Avela belum punya prakiraan untuk `bandung` (`freshness: unavailable`); pada 23.19 WIB sudah ada (PM2.5 saat ini 89,9 ug/m3, rerata 24 jam 62,8, label "Tidak Sehat"). Kedua jalur diuji: kosong dan tersedia.
- Jam buka dan WiFi berasal dari OpenStreetMap: hanya 68 dari 277 kafe punya jam buka, dan atribut yang tidak tercatat dianggap tidak diketahui.
- Menu contoh Veriqu tidak terikat ke kafe tertentu, jadi rekomendasi ini tentang **kafe**, bukan menu.

Deploy: perubahan di folder ini otomatis memulai ulang kontainer veriqu-integrasi di VPS (scripts/deploy_vps.sh).
