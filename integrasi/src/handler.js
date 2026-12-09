// Penangan permintaan memakai Request/Response standar, jadi sama untuk Node, Cloudflare Workers, dan uji.
import { bacaConfig } from './config.js';
import { buatCache } from './cache.js';
import { pesanGalat } from './http.js';
import { ambilKafe } from './veriqu.js';
import { ambilUdara, terjemahUdara } from './avela.js';
import { ambilWilayah, ambilPengolah, terjemahWilayah } from './flowganic.js';
import { hariWIB, susun } from './rekomendasi.js';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Accept' };
const json = (badan, status = 200) => new Response(JSON.stringify(badan), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS } });
const galat = (pesan, status) => json({ galat: pesan }, status);

export function bacaParameter(url) {
  const q = url.searchParams;
  const p = {
    bukaSampai: q.get('buka_sampai') || '', outdoor: q.get('outdoor') || 'bebas', wifi: q.get('wifi') || 'bebas',
    kecamatan: (q.get('kecamatan') || '').trim(), q: (q.get('q') || '').trim(), limit: q.get('limit') === null ? 20 : Number(q.get('limit')),
  };
  if (p.bukaSampai && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(p.bukaSampai)) return { galat: 'buka_sampai harus berformat JJ:MM, misalnya 21:00.' };
  if (!['ya', 'tidak', 'bebas'].includes(p.outdoor)) return { galat: 'outdoor harus ya, tidak, atau bebas.' };
  if (!['ya', 'bebas'].includes(p.wifi)) return { galat: 'wifi harus ya atau bebas.' };
  if (!Number.isInteger(p.limit) || p.limit < 1 || p.limit > 50) return { galat: 'limit harus bilangan bulat 1 sampai 50.' };
  return { p };
}

export function buatHandler(env = {}, deps = {}) {
  const cfg = bacaConfig(env);
  const sekarang = deps.now || (() => Date.now());
  const cache = deps.cache || buatCache(sekarang);
  const catat = deps.log || ((baris) => console.log(JSON.stringify(baris)));
  const dep = { fetchFn: deps.fetchFn };

  // Satu panggilan ke mitra: dicatat (nama, status, durasi) dan lewat cache dengan cadangan data lama.
  async function panggil(nama, kunciCache, ambil) {
    const mulai = sekarang();
    try {
      const r = await cache.ambil(kunciCache, cfg.cacheTtlMs, ambil);
      catat({ waktu: new Date(mulai).toISOString(), mitra: nama, status: r.dari === 'cache_lama' ? 'cache_lama' : 'ok', dari: r.dari, ms: sekarang() - mulai, ...(r.galat ? { galat: r.galat.jenis } : {}) });
      return r;
    } catch (e) {
      catat({ waktu: new Date(mulai).toISOString(), mitra: nama, status: 'gagal', galat: e.jenis || 'tak_dikenal', ms: sekarang() - mulai });
      throw e;
    }
  }

  async function rekomendasi(url) {
    const { p, galat: g } = bacaParameter(url);
    if (g) return galat(g, 400);
    const peringatan = [];
    const sumber = { veriqu: { status: 'gagal' }, avela: { status: 'gagal' }, flowganic: { status: 'gagal' } };

    const [rKafe, rUdara, rWilayah, rPengolah] = await Promise.allSettled([
      panggil('veriqu', 'kafe', () => ambilKafe(cfg, dep)),
      cfg.avelaKey ? panggil('avela', 'avela', () => ambilUdara(cfg, dep)) : Promise.reject({ jenis: 'tanpa_kunci' }),
      cfg.flowKey ? panggil('flowganic-wilayah', 'flow-wilayah', () => ambilWilayah(cfg, dep)) : Promise.reject({ jenis: 'tanpa_kunci' }),
      cfg.flowKey ? panggil('flowganic-pengolah', 'flow-pengolah', () => ambilPengolah(cfg, dep)) : Promise.reject({ jenis: 'tanpa_kunci' }),
    ]);

    if (rKafe.status === 'rejected') return galat(pesanGalat('Data kafe Veriqu', rKafe.reason, cfg.timeoutMs), 502);
    sumber.veriqu = { status: rKafe.value.dari === 'cache_lama' ? 'cache_lama' : 'ok', jumlahKafe: rKafe.value.nilai.length };
    if (rKafe.value.dari === 'cache_lama') peringatan.push(`Daftar kafe memakai salinan ${Math.round(rKafe.value.usiaMs / 60000)} menit lalu karena Veriqu tidak menjawab.`);

    // Avela
    let udara = { tersedia: false, kategori: null, pm25: null, usiaMenit: null, alasan: null };
    if (rUdara.status === 'fulfilled') {
      udara = terjemahUdara(rUdara.value.nilai, { maxUsiaMenit: cfg.avelaMaxUsiaMenit });
      sumber.avela = { status: udara.tersedia ? (rUdara.value.dari === 'cache_lama' ? 'cache_lama' : 'ok') : 'tidak_tersedia', kategori: udara.kategori, pm25: udara.pm25, usiaMenit: udara.usiaMenit };
      if (rUdara.value.dari === 'cache_lama') peringatan.push(`Data udara memakai salinan ${Math.round(rUdara.value.usiaMs / 60000)} menit lalu karena Avela tidak menjawab.`);
      if (!udara.tersedia) peringatan.push(`Data udara tidak tersedia. ${udara.alasan}`);
    } else {
      sumber.avela = { status: rUdara.reason.jenis === 'tanpa_kunci' ? 'tanpa_kunci' : 'gagal' };
      peringatan.push('Data udara tidak tersedia. ' + (rUdara.reason.jenis === 'tanpa_kunci' ? 'Kunci Avela belum dipasang di layanan ini.' : pesanGalat('Avela', rUdara.reason, cfg.timeoutMs)));
    }

    // FlowGanic
    let peta = null;
    if (rWilayah.status === 'fulfilled') {
      peta = terjemahWilayah(rWilayah.value.nilai, rPengolah.status === 'fulfilled' ? rPengolah.value.nilai : null);
      sumber.flowganic = { status: rWilayah.value.dari === 'cache_lama' ? 'cache_lama' : 'ok', wilayah: peta.size, pengolah: rPengolah.status === 'fulfilled' ? 'ok' : 'gagal', sumberData: (rWilayah.value.nilai && rWilayah.value.nilai.sumber) || null };
      if (rWilayah.value.dari === 'cache_lama') peringatan.push('Data wilayah FlowGanic memakai salinan lama karena FlowGanic tidak menjawab.');
      if (rPengolah.status === 'rejected') peringatan.push('Data pengolah FlowGanic tidak tersedia; penanda peduli sampah hanya berdasar wilayah pilot.');
    } else {
      sumber.flowganic = { status: rWilayah.reason.jenis === 'tanpa_kunci' ? 'tanpa_kunci' : 'gagal' };
      peringatan.push('Penanda peduli sampah tidak tersedia. ' + (rWilayah.reason.jenis === 'tanpa_kunci' ? 'Kunci FlowGanic belum dipasang di layanan ini.' : pesanGalat('FlowGanic', rWilayah.reason, cfg.timeoutMs)));
    }

    const hasil = susun(rKafe.value.nilai, udara, peta, p, hariWIB(sekarang()));
    return json({
      source: 'veriqu-integrasi',
      retrievedAt: new Date(sekarang()).toISOString(),
      parameter: { buka_sampai: p.bukaSampai || null, outdoor: p.outdoor, wifi: p.wifi, kecamatan: p.kecamatan || null, q: p.q || null, limit: p.limit },
      jumlah: hasil.length,
      hasil,
      sumber,
      peringatan,
    });
  }

  return async function handle(request) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET') return galat('Layanan ini hanya menerima GET.', 405);
    if (url.pathname === '/health') return json({ layanan: 'veriqu-integrasi', status: 'ok', source: 'veriqu-integrasi', retrievedAt: new Date(sekarang()).toISOString() });
    if (url.pathname === '/rekomendasi') return rekomendasi(url);
    if (url.pathname === '/') return json({ layanan: 'veriqu-integrasi', endpoint: ['/health', '/rekomendasi'] });
    return galat('Alamat tidak ditemukan.', 404);
  };
}
