// Cache sederhana di memori. Data lama tetap disimpan supaya bisa dipakai bila mitra gagal.
export function buatCache(now = () => Date.now()) {
  const isi = new Map();
  return {
    // Mengembalikan { nilai, usiaMs, dari: 'segar' | 'cache' | 'cache_lama' }.
    // Bila pengambilan gagal dan ada salinan lama, salinan itu dipakai; kalau tidak ada, galat diteruskan.
    async ambil(kunci, ttlMs, pengambil) {
      const ada = isi.get(kunci);
      const t = now();
      if (ada && t - ada.waktu < ttlMs) return { nilai: ada.nilai, usiaMs: t - ada.waktu, dari: 'cache' };
      try {
        const nilai = await pengambil();
        isi.set(kunci, { nilai, waktu: now() });
        return { nilai, usiaMs: 0, dari: 'segar' };
      } catch (e) {
        if (ada) return { nilai: ada.nilai, usiaMs: t - ada.waktu, dari: 'cache_lama', galat: e };
        throw e;
      }
    },
  };
}
