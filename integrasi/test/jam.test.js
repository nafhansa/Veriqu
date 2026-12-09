import test from 'node:test';
import assert from 'node:assert/strict';
import { bacaJam, bukaSampai, formatMenit } from '../src/jam.js';

test('membaca jam harian dan per hari', () => {
  assert.deepEqual(bacaJam('Mo-Su 08:00-22:00')[3], [[480, 1320]]);
  const j = bacaJam('Mo-Fr 08:00-17:00; Sa,Su 09:00-23:00');
  assert.deepEqual(j[0], [[480, 1020]]);
  assert.deepEqual(j[5], [[540, 1380]]);
});
test('hari libur dan 24/7', () => {
  assert.equal(bacaJam('Mo-Sa 10:00-22:00; Su off')[6], 'tutup');
  assert.deepEqual(bacaJam('24/7')[2], [[0, 1440]]);
});
test('format yang tidak dikenal menghasilkan null, bukan tebakan', () => {
  assert.equal(bacaJam('sunrise-sunset'), null);
  assert.equal(bacaJam('Mo-Fr 08:00-17:00; PH off'), null);
  assert.equal(bacaJam(''), null);
});
test('lewat tengah malam', () => {
  const j = bacaJam('Mo-Su 18:00-02:00');
  assert.deepEqual(j[0], [[1080, 1560]]);
  assert.deepEqual(bukaSampai('Mo-Su 18:00-02:00', 0, '01:00'), { status: 'cukup', tutup: '02:00' });
});
test('bukaSampai membedakan cukup, tutup awal, libur, dan tidak tercatat', () => {
  assert.equal(bukaSampai('Mo-Su 08:00-22:00', 0, '21:00').status, 'cukup');
  assert.equal(bukaSampai('Mo-Su 08:00-18:00', 0, '21:00').status, 'tutup_awal');
  assert.equal(bukaSampai('Mo-Sa 08:00-22:00; Su off', 6, '10:00').status, 'tutup_hari_ini');
  assert.equal(bukaSampai('', 0, '21:00').status, 'tidak_tercatat');
});
test('formatMenit', () => assert.equal(formatMenit(1560), '02:00'));
