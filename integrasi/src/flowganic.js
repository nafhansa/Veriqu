// Klien dan anticorruption layer untuk FlowGanic (pengelolaan sampah). Hanya GET, dan hanya data wilayah dan pengolah.
// Semua endpoint selain /health butuh X-API-Key.
//
// Bentuk jawaban sudah diverifikasi dengan kunci nyata (9 Desember 2026):
//   /wilayah  -> { wilayah: [{ id, nama, kecamatan, kota, pilot }], sumber: 'data_contoh' }
//   /pengolah -> { pengolah: [{ id, nama, kapasitas_kg_per_hari, melayani_wilayah: [id], menerima_jenis: ['ORGANIK'|...] }], sumber }
// Pembaca di bawah tetap toleran terhadap pembungkus dan nama field lama. Data FlowGanic saat ini berlabel
// "data_contoh" (wilayah pilot untuk menguji alur), dan label itu diteruskan ke jawaban Veriqu.
import { ambilJson } from './http.js';

const opsi = (cfg, deps) => ({ headers: { 'X-API-Key': cfg.flowKey }, timeoutMs: cfg.timeoutMs, fetchFn: deps.fetchFn });

export const ambilWilayah = (cfg, deps = {}) => ambilJson(`${cfg.flowUrl}/wilayah`, opsi(cfg, deps));
export const ambilPengolah = (cfg, deps = {}) => ambilJson(`${cfg.flowUrl}/pengolah`, opsi(cfg, deps));

const daftar = (d) => {
  if (Array.isArray(d)) return d;
  for (const k of ['items', 'data', 'wilayah', 'pengolah']) if (d && Array.isArray(d[k])) return d[k];
  return [];
};
const huruf = (s) => String(s || '').trim().toLowerCase();

// Hasil: Map kecamatan (huruf kecil) -> { wilayahId, nama, pilot, pengolahAktif | null }
export function terjemahWilayah(wilayahRaw, pengolahRaw) {
  const pengolah = pengolahRaw ? daftar(pengolahRaw) : null;
  const peta = new Map();
  for (const w of daftar(wilayahRaw)) {
    const id = w.id || w.wilayah_id || w.kode;
    const kec = huruf(w.kecamatan);
    if (!id || !kec) continue;
    let aktif = null; let organik = null;
    if (pengolah) {
      const melayani = pengolah.filter((p) => {
        if (p.aktif === false) return false;
        const lay = p.melayani_wilayah || p.wilayah || p.wilayah_ids || p.wilayah_dilayani || p.melayani || p.wilayah_id;
        return Array.isArray(lay) ? lay.includes(id) : lay === id;
      });
      aktif = melayani.length;
      organik = melayani.filter((p) => Array.isArray(p.menerima_jenis) && p.menerima_jenis.includes('ORGANIK')).length;
    }
    const pilot = w.pilot === true;
    const lama = peta.get(kec);
    if (!lama || (pilot && !lama.pilot)) peta.set(kec, { wilayahId: id, nama: w.nama || id, pilot, pengolahAktif: aktif, pengolahOrganik: organik });
  }
  return peta;
}

// Penanda "peduli sampah" bersifat tingkat wilayah: wilayah pilot yang punya pengolah aktif.
// Ini bukan klaim bahwa kafe tertentu ikut program.
export function pedulisampah(info) {
  if (!info || !info.pilot) return null;
  if (info.pengolahAktif === null) return { wilayah: info.nama, catatan: 'Wilayah pilot FlowGanic (jumlah pengolah belum diketahui).' };
  if (info.pengolahAktif <= 0) return null;
  const organik = info.pengolahOrganik > 0 ? `, ${info.pengolahOrganik} di antaranya menerima sampah organik` : '';
  return { wilayah: info.nama, pengolahAktif: info.pengolahAktif, pengolahOrganik: info.pengolahOrganik, catatan: `Wilayah pilot FlowGanic dengan ${info.pengolahAktif} pengolah aktif${organik}.` };
}
