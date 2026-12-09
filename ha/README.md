# Siaga dan failover otomatis (STB ke VPS)

Tujuan: `https://veriqu.stei.fun` tetap menjawab ketika STB mati, dan data yang ditulis selama STB mati tidak hilang.

## Cara kerja

```
                 heartbeat tiap menit + snapshot tiap 5 menit (SSH, kunci terbatas)
   STB  ───────────────────────────────────────────────────────────►  VPS
 (utama)                                                              (siaga)
   │  cloudflared  ─┐                                                   │  cloudflared (token sama)
   └────────────────┴──► Cloudflare Tunnel k01-veriqu ◄─────────────────┘  hanya jalan saat failover
```

- **Satu pelayan pada satu waktu.** Tunnel yang sama punya dua konektor, tetapi hanya satu yang boleh menyala. Database PocketBase tidak bisa digabung dua arah, jadi active-active sengaja dihindari.
- **STB** (`stb-ha.sh`, cron tiap menit): memeriksa stack lokal, mengirim heartbeat, dan tiap 5 menit mengirim snapshot keempat database lewat API backup PocketBase (konsisten, bukan menyalin berkas yang sedang ditulis). Container tunnel di STB tidak otomatis hidup saat boot (`restart: "no"`); penjaga yang menyalakannya setelah memastikan VPS tidak sedang melayani.
- **VPS** (`vps-watchdog.sh`, cron tiap menit): bila heartbeat lebih tua dari 150 detik, data dipulihkan dari snapshot, stack dinyalakan di `127.0.0.1`, setelah sehat baru cloudflared disambungkan. Saat siaga tidak ada container Veriqu yang jalan.
- **STB hidup lagi**: penjaga melihat VPS sedang melayani, menghentikan tunnel STB, meminta VPS membekukan dan mengirim cadangan terbaru, memulihkannya ke STB (salinan pengaman data lama disimpan), menyalakan tunnel STB, lalu VPS kembali siaga. Jeda sekitar 30 detik, tanpa kehilangan data.
- **Token masuk akun tetap sah** di kedua sisi karena rahasia penandatanganan ikut tersalin di dalam database (diuji: token superuser dari STB diterima salinan di VPS).

## Pengaman

- Kunci SSH milik STB di VPS dibatasi `restrict,command=` ke `vps-perintah.sh`, yang hanya mengenal: `heartbeat`, `status`, `terima`, `bekukan`, `ambil`, `selesai`. Snapshot ditolak saat VPS sedang melayani (data VPS lebih baru).
- Semua berkas bahan rahasia (`stack.env`, kunci SSH) hanya ada di STB dan VPS, tidak di Git.
- Tidak menyentuh layanan lain di VPS. Ufw membatasi 6 koneksi SSH baru per 30 detik, jadi STB memakai satu koneksi bersama (`ControlMaster`).

## Batas yang diketahui

- Bila STB mati mendadak, tulisan terakhir hingga 5 menit (jeda snapshot) belum ada di VPS.
- Bila STB masih hidup tetapi tidak bisa menjangkau VPS lewat SSH sementara keduanya masih terhubung ke Cloudflare, bisa terjadi dua pelayan sekaligus (split brain). Peluangnya kecil; dampaknya, tulisan di STB selama jeda itu tertimpa saat serah-terima (salinan pengaman tersimpan di `/var/lib/veriqu-ha/pra-handback`).
- VPS adalah satu mesin tanpa redundansi; itu sengaja, hanya sebagai cadangan.

## Pasang ulang

Di VPS: `/opt/veriqu/repo` (clone repo ini) dan `/opt/veriqu/stack.env` (salinan `.env` STB, mode 600), lalu `bash /opt/veriqu/repo/ha/pasang-vps.sh`.
Di STB: kunci `/root/.ssh/id_veriqu_ha` (publiknya ditambahkan ke VPS dengan `restrict,command="/opt/veriqu/ha-bin/vps-perintah.sh"`), lalu
`echo '* * * * * root /www/apps/katalogku-pocketbase/ha/stb-ha.sh >> /var/log/veriqu-ha.log 2>&1' > /etc/cron.d/veriqu-ha`.
