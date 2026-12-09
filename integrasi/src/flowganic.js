// Klien dan anticorruption layer untuk FlowGanic (pengelolaan sampah). Hanya GET, dan hanya data wilayah dan pengolah.
// Semua endpoint selain /health butuh X-API-Key.
//
// CATATAN: bentuk persis jawaban /wilayah dan /pengolah belum bisa diverifikasi dengan kunci nyata. Penerjemah di bawah
// membaca field yang disebut di spesifikasi OpenAPI mereka (id, kecamatan, pilot, wilayah yang dilayani) dan toleran
// terhadap pembungkus umum. Setelah kunci ada, cocokkan dengan jawaban asli dan perbarui contoh di test/.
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
    let aktif = null;
    if (pengolah) {
      aktif = pengolah.filter((p) => {
        if (p.aktif === false) return false;
        const lay = p.wilayah || p.wilayah_ids || p.wilayah_dilayani || p.melayani || p.wilayah_id;
        return Array.isArray(lay) ? lay.includes(id) : lay === id;
      }).length;
    }
    const pilot = w.pilot === true;
    const lama = peta.get(kec);
    if (!lama || (pilot && !lama.pilot)) peta.set(kec, { wilayahId: id, nama: w.nama || id, pilot, pengolahAktif: aktif });
  }
  return peta;
}

// Penanda "peduli sampah" bersifat tingkat wilayah: wilayah pilot yang punya pengolah aktif.
// Ini bukan klaim bahwa kafe tertentu ikut program.
export function pedulisampah(info) {
  if (!info || !info.pilot) return null;
  if (info.pengolahAktif === null) return { wilayah: info.nama, catatan: 'Wilayah pilot FlowGanic (jumlah pengolah belum diketahui).' };
  return info.pengolahAktif > 0
    ? { wilayah: info.nama, pengolahAktif: info.pengolahAktif, catatan: `Wilayah pilot FlowGanic dengan ${info.pengolahAktif} pengolah aktif.` }
    : null;
}
