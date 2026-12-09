import test from 'node:test';
import assert from 'node:assert/strict';
import { terjemahUdara, kategoriDariNilai, memburuk } from '../src/avela.js';
import { terjemahWilayah, pedulisampah } from '../src/flowganic.js';
import { udaraBaik, udaraBuruk, udaraKosong, wilayahContoh, pengolahContoh } from './alat.js';

test('ambang ISPU PM2.5', () => {
  assert.equal(kategoriDariNilai(15.5), 'baik');
  assert.equal(kategoriDariNilai(15.6), 'sedang');
  assert.equal(kategoriDariNilai(55.4), 'sedang');
  assert.equal(kategoriDariNilai(55.5), 'tidak_sehat');
  assert.equal(kategoriDariNilai(150.5), 'sangat_tidak_sehat');
  assert.equal(kategoriDariNilai(300), 'berbahaya');
  assert.equal(memburuk('sedang'), false);
  assert.equal(memburuk('tidak_sehat'), true);
});
test('udara tersedia diterjemahkan ke kategori', () => {
  assert.equal(terjemahUdara(udaraBaik).kategori, 'baik');
  assert.equal(terjemahUdara(udaraBuruk).kategori, 'tidak_sehat');
});
test('udara tanpa data (kasus Bandung saat ini) dinyatakan tidak tersedia', () => {
  const u = terjemahUdara(udaraKosong);
  assert.equal(u.tersedia, false);
  assert.match(u.alasan, /belum punya prakiraan/);
});
test('prakiraan kedaluwarsa tidak dipakai', () => {
  const u = terjemahUdara({ ...udaraBaik, ageMinutes: 24668, freshness: 'stale' }, { maxUsiaMenit: 360 });
  assert.equal(u.tersedia, false);
  assert.match(u.alasan, /kedaluwarsa \(17 hari\)/);
});
test('jawaban aneh tidak membuat galat', () => {
  assert.equal(terjemahUdara(null).tersedia, false);
  assert.equal(terjemahUdara('x').tersedia, false);
});
test('peta wilayah FlowGanic dan penanda peduli sampah tingkat wilayah', () => {
  const peta = terjemahWilayah(wilayahContoh, pengolahContoh);
  const coblong = peta.get('coblong');
  assert.equal(coblong.wilayahId, 'rw05-lebak-siliwangi'); // wilayah pilot dipilih, bukan RW 03 yang urutannya lebih dulu
  assert.equal(coblong.pengolahAktif, 4);
  assert.equal(coblong.pengolahOrganik, 2);
  assert.match(pedulisampah(coblong).catatan, /4 pengolah aktif, 2 di antaranya menerima sampah organik/);
  assert.equal(pedulisampah(peta.get('andir')), null); // kecamatan tanpa wilayah FlowGanic
  assert.equal(pedulisampah(undefined), null);
});
test('tanpa data pengolah, wilayah pilot tetap ditandai dengan catatan', () => {
  const peta = terjemahWilayah(wilayahContoh, null);
  assert.match(pedulisampah(peta.get('coblong')).catatan, /belum diketahui/);
});
