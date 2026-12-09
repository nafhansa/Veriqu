// Sumber data utama: direktori kafe Veriqu (publik, tanpa kunci).
import { ambilJson } from './http.js';

const FIELD = 'id,name,address,area,lat,lon,opening_hours,cuisine,wifi,outdoor_seating,takeaway,halal';

export async function ambilKafe(cfg, deps = {}) {
  const semua = [];
  for (let halaman = 1; halaman <= 5; halaman++) {
    const d = await ambilJson(`${cfg.veriquUrl}/cafes?perPage=500&page=${halaman}&fields=${FIELD}`, { timeoutMs: cfg.timeoutMs, fetchFn: deps.fetchFn });
    semua.push(...(d.items || []));
    if (halaman >= (d.totalPages || 1)) break;
  }
  return semua.map((c) => ({
    id: c.id, nama: c.name, alamat: c.address || '', kecamatan: c.area || '', lat: c.lat, lon: c.lon,
    jam: c.opening_hours || '', wifi: !!c.wifi, outdoor: !!c.outdoor_seating, takeaway: !!c.takeaway, halal: !!c.halal, sajian: c.cuisine || '',
  }));
}
