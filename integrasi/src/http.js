// Satu-satunya cara layanan ini memanggil pihak luar: GET dengan batas waktu.
// Galat dikelompokkan supaya pesan ke pengguna bisa dibedakan (timeout, ditolak, terlalu banyak, rusak, offline).
export class GalatMitra extends Error {
  constructor(jenis, status = 0) {
    super(jenis);
    this.jenis = jenis; // 'timeout' | 'ditolak' | 'terlalu_banyak' | 'tidak_ditemukan' | 'server' | 'jaringan' | 'format'
    this.status = status;
  }
}

export async function ambilJson(url, { headers = {}, timeoutMs = 10000, fetchFn = fetch } = {}) {
  const kontrol = new AbortController();
  const timer = setTimeout(() => kontrol.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { method: 'GET', headers: { Accept: 'application/json', ...headers }, signal: kontrol.signal });
    if (res.status === 401 || res.status === 403) throw new GalatMitra('ditolak', res.status);
    if (res.status === 429) throw new GalatMitra('terlalu_banyak', res.status);
    if (res.status === 404) throw new GalatMitra('tidak_ditemukan', res.status);
    if (res.status >= 500) throw new GalatMitra('server', res.status);
    if (!res.ok) throw new GalatMitra('server', res.status);
    try {
      return await res.json();
    } catch {
      throw new GalatMitra('format', res.status);
    }
  } catch (e) {
    if (e instanceof GalatMitra) throw e;
    if (e && e.name === 'AbortError') throw new GalatMitra('timeout');
    throw new GalatMitra('jaringan');
  } finally {
    clearTimeout(timer);
  }
}

// Pesan untuk pengguna. Isi galat mentah dari mitra tidak pernah diteruskan.
export function pesanGalat(nama, e, timeoutMs) {
  switch (e && e.jenis) {
    case 'timeout': return `${nama} tidak menjawab dalam ${Math.round(timeoutMs / 1000)} detik.`;
    case 'ditolak': return `${nama} menolak kunci layanan ini (${e.status}). Kunci perlu diperiksa.`;
    case 'terlalu_banyak': return `${nama} membatasi permintaan (429). Coba lagi beberapa saat.`;
    case 'tidak_ditemukan': return `${nama} tidak menemukan data yang diminta.`;
    case 'format': return `Jawaban ${nama} tidak bisa dibaca.`;
    case 'server': return `${nama} sedang bermasalah (${e.status}).`;
    default: return `${nama} tidak terjangkau.`;
  }
}
