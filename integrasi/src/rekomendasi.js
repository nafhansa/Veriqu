// Menggabungkan data kafe Veriqu dengan kualitas udara (Avela) dan wilayah pengolah sampah (FlowGanic).
// Skor hanya memakai data yang benar-benar ada; yang tidak tercatat tidak dikarang.
import { bukaSampai } from './jam.js';
import { memburuk } from './avela.js';
import { pedulisampah } from './flowganic.js';

const huruf = (s) => String(s || '').trim().toLowerCase();

// Hari dalam WIB, 0 = Senin.
export function hariWIB(ms) {
  const d = new Date(ms + 7 * 3600 * 1000).getUTCDay(); // 0 = Minggu
  return (d + 6) % 7;
}

export function susun(kafe, udara, petaWilayah, p, hari) {
  const hasil = [];
  for (const k of kafe) {
    if (p.kecamatan && huruf(k.kecamatan) !== huruf(p.kecamatan)) continue;
    if (p.q && !huruf(k.nama).includes(huruf(p.q))) continue;
    if (p.outdoor === 'ya' && !k.outdoor) continue;
    if (p.outdoor === 'tidak' && k.outdoor) continue;

    let skor = 50;
    const alasan = [];

    if (p.wifi === 'ya') {
      if (k.wifi) { skor += 15; alasan.push('Tersedia WiFi'); } else alasan.push('WiFi belum tercatat');
    }

    if (p.bukaSampai) {
      const b = bukaSampai(k.jam, hari, p.bukaSampai);
      if (b.status === 'tutup_hari_ini' || b.status === 'tutup_awal') continue; // tidak memenuhi permintaan
      if (b.status === 'cukup') { skor += 15; alasan.push(`Buka sampai ${b.tutup}`); }
      else { skor -= 5; alasan.push('Jam buka belum tercatat'); }
    }

    const penanda = { udara: { status: 'tidak_tersedia' }, pedulisampah: null };
    if (udara.tersedia) {
      penanda.udara = { status: udara.kategori, pm25: udara.pm25 };
      if (memburuk(udara.kategori) && k.outdoor) {
        skor -= 25;
        alasan.push('Udara sedang tidak sehat dan kafe ini punya area luar');
        penanda.udara.catatan = 'Area luar kurang disarankan saat ini.';
      }
    }

    const info = petaWilayah ? petaWilayah.get(huruf(k.kecamatan)) : null;
    const ps = pedulisampah(info);
    if (ps) { skor += 5; penanda.pedulisampah = ps; alasan.push('Berada di wilayah pilot pengelolaan sampah'); }

    if (p.outdoor === 'ya' && k.outdoor) alasan.push('Punya area luar');
    hasil.push({
      cafeId: k.id, nama: k.nama, alamat: k.alamat, kecamatan: k.kecamatan, lat: k.lat, lon: k.lon,
      skor, alasan, penanda,
      sumber: { veriqu: true, avela: udara.tersedia, flowganic: !!info },
    });
  }
  hasil.sort((a, b) => b.skor - a.skor || a.nama.localeCompare(b.nama, 'id'));
  return hasil.slice(0, p.limit);
}
