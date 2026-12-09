// Pembaca jam buka format OpenStreetMap (subset yang umum): "Mo-Su 08:00-22:00", "Mo-Fr 08:00-17:00; Sa,Su off",
// "24/7", rentang lewat tengah malam ("18:00-02:00"). Format lain dianggap tidak dikenal, bukan ditebak.
const HARI = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']; // indeks 0 = Senin

const ke = (hm) => { const [j, m] = hm.split(':').map(Number); return j * 60 + m; };

function hariDari(teks) {
  if (!teks.trim()) return [0, 1, 2, 3, 4, 5, 6];
  const hasil = new Set();
  for (const bagian of teks.split(',')) {
    const t = bagian.trim();
    const m = t.match(/^([A-Za-z]{2})(?:\s*-\s*([A-Za-z]{2}))?$/);
    if (!m) return null;
    const a = HARI.indexOf(m[1]); const b = m[2] ? HARI.indexOf(m[2]) : a;
    if (a < 0 || b < 0) return null;
    for (let i = a; ; i = (i + 1) % 7) { hasil.add(i); if (i === b) break; }
  }
  return [...hasil];
}

export function bacaJam(teks) {
  if (typeof teks !== 'string' || !teks.trim()) return null;
  const jadwal = Array(7).fill(null); // null = tidak diatur, 'tutup', atau [[mulai, akhir], ...]
  if (/^\s*24\/7\s*$/.test(teks)) return jadwal.map(() => [[0, 1440]]);
  for (const aturan of teks.split(';')) {
    if (!aturan.trim()) continue;
    const m = aturan.trim().match(/^(.*?)\s*(off|closed|\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*)$/i);
    if (!m) return null;
    const hari = hariDari(m[1]);
    if (!hari) return null;
    let nilai;
    if (/^(off|closed)$/i.test(m[2])) nilai = 'tutup';
    else {
      nilai = m[2].split(',').map((r) => {
        const [a, b] = r.split('-').map((x) => ke(x.trim()));
        return [a, b <= a ? b + 1440 : b];
      });
    }
    for (const h of hari) jadwal[h] = nilai;
  }
  return jadwal.every((x) => x === null) ? null : jadwal;
}

export function formatMenit(menit) {
  const m = ((menit % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

// Apakah kafe masih buka sampai menit `target` pada hari `hari` (0 = Senin)?
// target di bawah 06:00 dianggap lewat tengah malam (mis. 01:00 berarti 25:00).
export function bukaSampai(jamTeks, hari, targetHM) {
  const jadwal = bacaJam(jamTeks);
  if (!jadwal) return { status: 'tidak_tercatat' };
  let target = ke(targetHM);
  if (target < 360) target += 1440;
  const hariIni = jadwal[hari];
  if (hariIni === null) return { status: 'tidak_tercatat' };
  if (hariIni === 'tutup') return { status: 'tutup_hari_ini' };
  const akhirTerjauh = Math.max(...hariIni.map((r) => r[1]));
  return akhirTerjauh >= target
    ? { status: 'cukup', tutup: formatMenit(akhirTerjauh) }
    : { status: 'tutup_awal', tutup: formatMenit(akhirTerjauh) };
}
