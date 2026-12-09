#!/usr/bin/env python3
"""Pasang gambar demo Coblong ke product-service (PocketBase).

Yang dilakukan:
  1. Masuk sebagai superuser (email dan password diketik sendiri, tidak disimpan).
  2. Menambah kolom `thumbnail` (url) ke koleksi cafes bila belum ada.
  3. Mengisi products.thumbnail dan cafes.thumbnail dari data/gambar_coblong.json.

Pakai:
  python3 scripts/pasang_gambar.py                 # default http://100.70.145.86:8091
  python3 scripts/pasang_gambar.py --url http://localhost:8091
  python3 scripts/pasang_gambar.py --cek           # hanya cek gambar bisa diakses, tanpa login

Gambar harus sudah bisa dibuka di https://veriqu.stei.fun/landing/assets/media/
(git pull di server dulu). Hanya memakai pustaka bawaan Python.
"""
import argparse
import getpass
import json
import os
import random
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PETA = os.path.join(ROOT, 'data', 'gambar_coblong.json')


def panggil(method, url, token=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header('Content-Type', 'application/json')
    if token:
        req.add_header('Authorization', token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raise SystemExit(f'{method} {url} gagal: {e.code} {e.read().decode()[:300]}')


def cek_gambar(urls):
    gagal = []
    for u in sorted(set(urls)):
        try:
            # alamat acak supaya hasil 404 tidak tersimpan di cache Cloudflare
            sep = '&' if '?' in u else '?'
            req = urllib.request.Request(f'{u}{sep}cek={random.randrange(10**9)}', method='HEAD')
            # Cloudflare menolak User-Agent bawaan Python (403), jadi pakai UA peramban
            req.add_header('User-Agent', 'Mozilla/5.0')
            with urllib.request.urlopen(req, timeout=15) as r:
                if r.status != 200:
                    gagal.append(u)
        except Exception:
            gagal.append(u)
    return gagal


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://100.70.145.86:8091', help='alamat product-service')
    ap.add_argument('--cek', action='store_true', help='hanya cek gambar')
    ap.add_argument('--lewati-cek', action='store_true', help='tetap pasang walau gambar belum bisa diakses')
    a = ap.parse_args()
    base = a.url.rstrip('/')

    peta = json.load(open(PETA))
    semua = list(peta['products'].values()) + list(peta['cafes'].values())
    print(f'Memeriksa {len(set(semua))} berkas gambar...')
    gagal = cek_gambar(semua)
    if gagal:
        print('Belum bisa diakses (sudah git pull di server?):')
        for u in gagal:
            print('  ', u)
        if a.cek or not a.lewati_cek:
            sys.exit(1)
    else:
        print('Semua gambar bisa diakses.')
    if a.cek:
        return

    email = input('Email superuser: ').strip()
    password = getpass.getpass('Password superuser: ')
    auth = panggil('POST', f'{base}/api/collections/_superusers/auth-with-password',
                   body={'identity': email, 'password': password})
    token = auth['token']
    del password

    col = panggil('GET', f'{base}/api/collections/cafes', token)
    if not any(f['name'] == 'thumbnail' for f in col['fields']):
        fields = col['fields'] + [{'name': 'thumbnail', 'type': 'url'}]
        panggil('PATCH', f'{base}/api/collections/cafes', token, {'fields': fields})
        print('Kolom cafes.thumbnail ditambahkan.')
    else:
        print('Kolom cafes.thumbnail sudah ada.')

    for nama, koleksi in (('products', 'products'), ('cafes', 'cafes')):
        n = 0
        for rid, url in peta[nama].items():
            panggil('PATCH', f'{base}/api/collections/{koleksi}/records/{rid}', token, {'thumbnail': url})
            n += 1
        print(f'{koleksi}: {n} rekaman diperbarui.')
    print('Selesai.')


if __name__ == '__main__':
    main()
