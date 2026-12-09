import test from 'node:test';
import assert from 'node:assert/strict';
import { buatHandler } from '../src/handler.js';
import { kafeContoh, udaraBaik, udaraBuruk, udaraKosong, wilayahContoh, pengolahContoh, fetchPalsu, status, timeoutErr, KUNCI, SENIN_PUKUL_10_WIB } from './alat.js';

const normal = () => ({ cafes: kafeContoh, avela: udaraBaik, wilayah: wilayahContoh, pengolah: pengolahContoh });
function siapkan(peta, { env = KUNCI, now = () => SENIN_PUKUL_10_WIB } = {}) {
  const catatan = []; const log = [];
  const handle = buatHandler(env, { fetchFn: fetchPalsu(peta, catatan), now, log: (b) => log.push(b) });
  const minta = async (path, metode = 'GET') => { const r = await handle(new Request('http://x' + path, { method: metode })); return { status: r.status, badan: await r.json() }; };
  return { minta, catatan, log, handle };
}

test('sukses: gabungan Veriqu, Avela, dan FlowGanic, dengan source dan retrievedAt', async () => {
  const { minta, catatan } = siapkan(normal());
  const { status: s, badan } = await minta('/rekomendasi?buka_sampai=21:00&wifi=ya');
  assert.equal(s, 200);
  assert.equal(badan.source, 'veriqu-integrasi');
  assert.ok(Date.parse(badan.retrievedAt));
  assert.deepEqual(badan.hasil.map((h) => h.cafeId), ['k1', 'k3']); // k2 tutup 18:00, tidak memenuhi
  assert.equal(badan.hasil[0].skor, 85); // 50 + wifi 15 + buka 15 + wilayah pilot 5
  assert.equal(badan.hasil[0].penanda.udara.status, 'baik');
  assert.equal(badan.hasil[0].penanda.pedulisampah.pengolahAktif, 4);
  assert.deepEqual(badan.hasil[0].sumber, { veriqu: true, avela: true, flowganic: true });
  assert.equal(badan.sumber.flowganic.sumberData, 'data_contoh'); // label data contoh FlowGanic diteruskan
  assert.equal(badan.hasil[1].skor, 50); // jam buka belum tercatat -5, wilayah pilot +5
  assert.deepEqual(badan.peringatan, []);
  assert.ok(catatan.every((c) => c.metode === 'GET'), 'hanya GET ke semua pihak');
  assert.ok(catatan.filter((c) => c.url.includes('avela')).every((c) => c.kunci === 'kunci-avela-uji'));
});

test('udara tidak sehat menurunkan kafe dengan area luar saja', async () => {
  const { minta } = siapkan({ ...normal(), avela: udaraBuruk });
  const { badan } = await minta('/rekomendasi');
  const k1 = badan.hasil.find((h) => h.cafeId === 'k1'); const k2 = badan.hasil.find((h) => h.cafeId === 'k2');
  assert.equal(k1.penanda.udara.status, 'tidak_sehat');
  assert.match(k1.penanda.udara.catatan, /Area luar kurang disarankan/);
  assert.equal(k1.skor, 30); // 50 - 25 + 5
  assert.equal(k2.skor, 50); // indoor tidak berubah
});

test('Avela tanpa data (seperti Bandung sekarang): tetap jalan dengan peringatan, tidak ada penalti', async () => {
  const { minta } = siapkan({ ...normal(), avela: udaraKosong });
  const { status: s, badan } = await minta('/rekomendasi');
  assert.equal(s, 200);
  assert.equal(badan.sumber.avela.status, 'tidak_tersedia');
  assert.match(badan.peringatan[0], /Data udara tidak tersedia/);
  assert.equal(badan.hasil.find((h) => h.cafeId === 'k1').skor, 55);
});

test('Avela timeout: rekomendasi tetap keluar dengan peringatan yang menyebut batas waktu', async () => {
  const { minta } = siapkan({ ...normal(), avela: timeoutErr() });
  const { status: s, badan } = await minta('/rekomendasi');
  assert.equal(s, 200);
  assert.equal(badan.sumber.avela.status, 'gagal');
  assert.match(badan.peringatan.join(' '), /Avela tidak menjawab dalam 10 detik/);
  assert.ok(badan.hasil.length > 0);
});

test('401 dan 429 dari mitra menghasilkan pesan yang berbeda dan tidak meneruskan isi galat mentah', async () => {
  const a = await siapkan({ ...normal(), avela: status(401, { error: { message: 'rahasia internal mitra' } }) }).minta('/rekomendasi');
  const b = await siapkan({ ...normal(), avela: status(429, {}) }).minta('/rekomendasi');
  const c = await siapkan({ ...normal(), avela: status(503, {}) }).minta('/rekomendasi');
  assert.match(a.badan.peringatan.join(' '), /menolak kunci layanan ini \(401\)/);
  assert.match(b.badan.peringatan.join(' '), /membatasi permintaan \(429\)/);
  assert.match(c.badan.peringatan.join(' '), /sedang bermasalah \(503\)/);
  assert.ok(!JSON.stringify(a.badan).includes('rahasia internal'));
});

test('mitra mati setelah pernah berhasil: memakai salinan terakhir dan memberi tahu umurnya', async () => {
  let t = SENIN_PUKUL_10_WIB; let avela = udaraBaik;
  const { minta } = siapkan({ ...normal(), avela: () => (avela instanceof Error ? Promise.reject(avela) : avela) }, { now: () => t });
  await minta('/rekomendasi');
  t += 20 * 60 * 1000; avela = timeoutErr();
  const { badan } = await minta('/rekomendasi');
  assert.equal(badan.sumber.avela.status, 'cache_lama');
  assert.equal(badan.hasil[0].penanda.udara.status, 'baik');
  assert.match(badan.peringatan.join(' '), /salinan 20 menit lalu/);
});

test('FlowGanic gagal: tanpa penanda peduli sampah, peringatan jelas, sisanya normal', async () => {
  const { minta } = siapkan({ ...normal(), wilayah: status(500, {}), pengolah: status(500, {}) });
  const { status: s, badan } = await minta('/rekomendasi');
  assert.equal(s, 200);
  assert.equal(badan.hasil[0].penanda.pedulisampah, null);
  assert.equal(badan.sumber.flowganic.status, 'gagal');
  assert.match(badan.peringatan.join(' '), /Penanda peduli sampah tidak tersedia/);
});

test('hanya data pengolah yang gagal: penanda berdasar wilayah pilot', async () => {
  const { minta } = siapkan({ ...normal(), pengolah: status(500, {}) });
  const { badan } = await minta('/rekomendasi');
  assert.match(badan.hasil[0].penanda.pedulisampah.catatan, /belum diketahui/);
  assert.match(badan.peringatan.join(' '), /data pengolah FlowGanic tidak tersedia/i);
});

test('data kafe Veriqu gagal dan tidak ada salinan: 502 dengan pesan Indonesia', async () => {
  const { minta } = siapkan({ ...normal(), cafes: timeoutErr() });
  const { status: s, badan } = await minta('/rekomendasi');
  assert.equal(s, 502);
  assert.match(badan.galat, /Data kafe Veriqu tidak menjawab/);
});

test('kunci mitra belum dipasang: tetap jalan, peringatan menyebut kunci', async () => {
  const { minta, catatan } = siapkan(normal(), { env: {} });
  const { status: s, badan } = await minta('/rekomendasi');
  assert.equal(s, 200);
  assert.match(badan.peringatan.join(' '), /Kunci Avela belum dipasang/);
  assert.match(badan.peringatan.join(' '), /Kunci FlowGanic belum dipasang/);
  assert.ok(catatan.every((c) => c.url.includes('/cafes')), 'tidak memanggil mitra tanpa kunci');
});

test('parameter tidak valid ditolak 400', async () => {
  const { minta } = siapkan(normal());
  for (const q of ['buka_sampai=25:99', 'outdoor=mungkin', 'wifi=tidak', 'limit=0', 'limit=abc']) {
    const { status: s, badan } = await minta('/rekomendasi?' + q);
    assert.equal(s, 400, q); assert.ok(badan.galat);
  }
});

test('filter kecamatan dan outdoor', async () => {
  const { minta } = siapkan(normal());
  assert.deepEqual((await minta('/rekomendasi?kecamatan=coblong')).badan.hasil.map((h) => h.cafeId), ['k1', 'k3']);
  assert.deepEqual((await minta('/rekomendasi?outdoor=ya')).badan.hasil.map((h) => h.cafeId), ['k1']);
  assert.deepEqual((await minta('/rekomendasi?outdoor=tidak')).badan.hasil.map((h) => h.cafeId), ['k3', 'k2']); // k3 di wilayah pilot, skor lebih tinggi
});

test('hanya GET; health dan rute tak dikenal', async () => {
  const { minta, log } = siapkan(normal());
  assert.equal((await minta('/rekomendasi', 'POST')).status, 405);
  assert.equal((await minta('/health')).badan.status, 'ok');
  assert.equal((await minta('/tidak-ada')).status, 404);
  await minta('/rekomendasi');
  assert.ok(log.some((l) => l.mitra === 'avela' && l.status === 'ok' && typeof l.ms === 'number'), 'panggilan dicatat');
});

test('preflight CORS untuk aplikasi (GET dengan Content-Type) diizinkan', async () => {
  const { handle } = siapkan(normal());
  const r = await handle(new Request('http://x/rekomendasi', { method: 'OPTIONS' }));
  assert.equal(r.status, 204);
  assert.match(r.headers.get('access-control-allow-headers'), /Content-Type/);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
});
