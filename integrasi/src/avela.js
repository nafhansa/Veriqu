// Klien dan anticorruption layer untuk Avela (prakiraan PM2.5).
// Rute mitra memakai X-API-Key (satu kunci per kelompok). Hanya GET.
import { ambilJson } from './http.js';

export function ambilUdara(cfg, deps = {}) {
  return ambilJson(`${cfg.avelaUrl}/public/areas/${encodeURIComponent(cfg.avelaArea)}/advisory`, {
    headers: { 'X-API-Key': cfg.avelaKey },
    timeoutMs: cfg.timeoutMs,
    fetchFn: deps.fetchFn,
  });
}

// Kategori ISPU untuk PM2.5 (rerata 24 jam, ug/m3), mengacu Permen LHK No. P.14/2020 seperti yang dirujuk Avela.
// Batas ini perlu disepakati dengan Avela; di sini dipusatkan di satu tempat supaya mudah diubah.
export const BATAS_ISPU = [
  { sampai: 15.5, kategori: 'baik' },
  { sampai: 55.4, kategori: 'sedang' },
  { sampai: 150.4, kategori: 'tidak_sehat' },
  { sampai: 250.4, kategori: 'sangat_tidak_sehat' },
  { sampai: Infinity, kategori: 'berbahaya' },
];

const DARI_LABEL = {
  baik: 'baik', sedang: 'sedang', 'tidak sehat': 'tidak_sehat', tidak_sehat: 'tidak_sehat',
  'sangat tidak sehat': 'sangat_tidak_sehat', sangat_tidak_sehat: 'sangat_tidak_sehat', berbahaya: 'berbahaya',
};

export function kategoriDariNilai(pm25) {
  return BATAS_ISPU.find((b) => pm25 <= b.sampai).kategori;
}

export function memburuk(kategori) {
  return kategori === 'tidak_sehat' || kategori === 'sangat_tidak_sehat' || kategori === 'berbahaya';
}

// Mengubah jawaban Avela ke bentuk Veriqu. Jawaban tanpa data, atau terlalu tua, dinyatakan tidak tersedia.
export function terjemahUdara(adv, { maxUsiaMenit = 360 } = {}) {
  const kosong = (alasan) => ({ tersedia: false, kategori: null, pm25: null, usiaMenit: null, alasan });
  if (!adv || typeof adv !== 'object') return kosong('Jawaban Avela tidak bisa dibaca.');
  const nilai = adv.current && Number.isFinite(adv.current.value) ? adv.current.value : null;
  if (adv.freshness === 'unavailable' || nilai === null) return kosong('Avela belum punya prakiraan PM2.5 untuk wilayah ini.');
  const usia = Number.isFinite(adv.ageMinutes) ? adv.ageMinutes : null;
  if (usia !== null && usia > maxUsiaMenit) {
    const jam = Math.round(usia / 60);
    return { ...kosong(`Prakiraan Avela sudah kedaluwarsa (${jam >= 48 ? Math.round(jam / 24) + ' hari' : jam + ' jam'}).`), usiaMenit: usia };
  }
  const rerata = adv.category && Number.isFinite(adv.category.mean24h) ? adv.category.mean24h : nilai;
  const label = adv.category && typeof adv.category.label === 'string' ? DARI_LABEL[adv.category.label.trim().toLowerCase()] : null;
  return { tersedia: true, kategori: label || kategoriDariNilai(rerata), pm25: nilai, usiaMenit: usia, alasan: null };
}
