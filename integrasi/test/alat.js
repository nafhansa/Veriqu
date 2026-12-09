// Bantuan uji: fetch palsu yang menjawab berdasarkan alamat, tanpa jaringan.
export const kafeContoh = {
  totalPages: 1,
  items: [
    { id: 'k1', name: 'Kopi Coblong', address: 'Jl. Dago 1', area: 'Coblong', lat: -6.88, lon: 107.61, opening_hours: 'Mo-Su 08:00-23:00', wifi: true, outdoor_seating: true },
    { id: 'k2', name: 'Kedai Dalam', address: 'Jl. Braga 2', area: 'Sumur Bandung', lat: -6.91, lon: 107.6, opening_hours: 'Mo-Su 09:00-18:00', wifi: true, outdoor_seating: false },
    { id: 'k3', name: 'Warung Tanpa Jam', address: 'Jl. Cihampelas', area: 'Coblong', lat: -6.89, lon: 107.6, opening_hours: '', wifi: false, outdoor_seating: false },
  ],
};
export const udaraBaik = { areaId: 'bandung', freshness: 'fresh', ageMinutes: 30, current: { value: 10 }, category: { label: null, mean24h: null } };
export const udaraBuruk = { areaId: 'bandung', freshness: 'fresh', ageMinutes: 30, current: { value: 90 }, category: { label: null, mean24h: null } };
export const udaraKosong = { areaId: 'bandung', freshness: 'unavailable', current: null, category: null, ageMinutes: null };
export const wilayahContoh = { items: [{ id: 'rw05-lebak-siliwangi', nama: 'RW 05 Lebak Siliwangi', kecamatan: 'Coblong', pilot: true }, { id: 'rw01-x', nama: 'RW 01', kecamatan: 'Andir', pilot: false }] };
export const pengolahContoh = { items: [{ id: 'bsf-lebak', nama: 'BSF Lebak', wilayah: ['rw05-lebak-siliwangi'], aktif: true }] };

const resp = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// peta: { 'cafes': jawaban | Error | fungsi, 'avela': ..., 'wilayah': ..., 'pengolah': ... }
export function fetchPalsu(peta, catatan = []) {
  return async (url, opt = {}) => {
    const kunci = url.includes('/cafes') ? 'cafes' : url.includes('avela') ? 'avela' : url.endsWith('/wilayah') ? 'wilayah' : url.endsWith('/pengolah') ? 'pengolah' : 'lain';
    catatan.push({ url, metode: opt.method, kunci: opt.headers && opt.headers['X-API-Key'] });
    let j = peta[kunci];
    if (typeof j === 'function') j = await j(opt);
    if (j instanceof Error) throw j;
    if (j && j.__status) return resp(j.badan || {}, j.__status);
    if (j === undefined) return resp({}, 404);
    return resp(j);
  };
}
export const status = (kode, badan) => ({ __status: kode, badan });
export const timeoutErr = () => Object.assign(new Error('dibatalkan'), { name: 'AbortError' });
export const KUNCI = { AVELA_API_KEY: 'kunci-avela-uji', FLOWGANIC_API_KEY: 'kunci-flow-uji' };
export const SENIN_PUKUL_10_WIB = Date.UTC(2026, 11, 7, 3, 0, 0); // 7 Des 2026 adalah Senin, 10:00 WIB
