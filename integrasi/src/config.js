// Konfigurasi dari variabel lingkungan. Kunci mitra hanya dibaca dari sini, tidak pernah ditulis ke kode.
export function bacaConfig(env = {}) {
  const angka = (v, d) => (Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : d);
  return {
    veriquUrl: (env.VERIQU_API_URL || 'https://veriqu.stei.fun/api').replace(/\/+$/, ''),
    avelaUrl: (env.AVELA_API_URL || 'https://avela.stei.fun/api/v1').replace(/\/+$/, ''),
    avelaKey: env.AVELA_API_KEY || '',
    avelaArea: env.AVELA_AREA_ID || 'bandung',
    flowUrl: (env.FLOWGANIC_API_URL || 'https://kononkatanya.stei.fun/api').replace(/\/+$/, ''),
    flowKey: env.FLOWGANIC_API_KEY || '',
    timeoutMs: angka(env.TIMEOUT_MS, 10000),
    cacheTtlMs: angka(env.CACHE_TTL_MS, 15 * 60 * 1000),
    avelaMaxUsiaMenit: angka(env.AVELA_MAX_AGE_MIN, 360),
  };
}
