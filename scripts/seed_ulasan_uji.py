#!/usr/bin/env python3
"""Isi ulasan dan favorit demo dari 6 akun uji (nama "Akun Uji N", email ujiN@veriqu.local).

Ulasan dikirim lewat gateway memakai token tiap akun, jadi melewati aturan review-service
yang sama dengan aplikasi. Setelah itu rating rata-rata tiap menu ditulis ke product-service.

Pemakaian (dari folder proyek, .env berisi SU_EMAIL dan SU_PASSWORD):
  python3 scripts/seed_ulasan_uji.py [GATEWAY] [PRODUCT_SERVICE]
  default: http://localhost:8080/api http://localhost:8091
Password akun uji ditulis ke .akun_uji (jangan di-commit).
"""
import json
import os
import random
import secrets
import sys
import urllib.error
import urllib.request

GW = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8080/api'
PS = sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:8091'
env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
random.seed(27)  # hasil sama setiap dijalankan

KOMENTAR = {
    5: ['Pas banget, bakal pesan lagi.', 'Paling enak dari yang pernah aku coba di Bandung.', 'Porsinya pas, rasanya juara.'],
    4: ['Enak, cuma agak lama datangnya.', 'Rasanya pas, harganya sedikit mahal.', 'Suka, manisnya tidak berlebihan.'],
    3: ['Lumayan, tidak ada yang istimewa.', 'Biasa saja, tapi tempatnya nyaman.'],
    2: ['Kurang hangat waktu disajikan.'],
}


def call(method, url, body=None, token=None):
    req = urllib.request.Request(
        url, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'Content-Type': 'application/json', **({'Authorization': token} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            text = r.read()
            return r.status, (json.loads(text) if text else None)
    except urllib.error.HTTPError as e:
        return e.code, None


def akun(i):
    email = f'uji{i}@veriqu.local'
    tersimpan = dict(l.strip().split('=', 1) for l in open('.akun_uji')) if os.path.exists('.akun_uji') else {}
    pw = tersimpan.get(email) or 'Uji-' + secrets.token_hex(6)
    call('POST', f'{GW}/auth/records', {'name': f'Akun Uji {i}', 'email': email, 'password': pw, 'passwordConfirm': pw})
    status, data = call('POST', f'{GW}/auth/auth-with-password', {'identity': email, 'password': pw})
    if status != 200:
        sys.exit(f'gagal login {email} ({status})')
    tersimpan[email] = pw
    with open('.akun_uji', 'w') as f:
        f.writelines(f'{k}={v}\n' for k, v in tersimpan.items())
    return data['token'], data['record']['id']


menu = call('GET', f'{GW}/products?perPage=200')[1]['items']
ulasan, favorit = 0, 0
for i in range(1, 7):
    token, uid = akun(i)
    for p in random.sample(menu, 12):
        nilai = random.choices([5, 4, 3, 2], weights=[5, 4, 2, 1])[0]
        s, _ = call('POST', f'{GW}/reviews', {'product_id': p['id'], 'rating': nilai,
                                               'comment': random.choice(KOMENTAR[nilai])}, token)
        ulasan += s == 200
    for p in menu[:7]:  # 7 menu teratas difavoritkan semua akun, supaya sinyal "produk terkait" muncul
        s, _ = call('POST', f'{GW}/favorites', {'user': uid, 'product_id': p['id']}, token)
        favorit += s == 200

# rating rata-rata per menu, ditulis oleh superuser product-service
st, su = call('POST', f'{PS}/api/collections/_superusers/auth-with-password',
              {'identity': env['SU_EMAIL'], 'password': env['SU_PASSWORD']})
token, _ = akun(1)
for p in menu:
    rv = call('GET', f"{GW}/reviews?perPage=200&filter=product_id%3D'{p['id']}'", token=token)[1]['items']
    if rv:
        avg = round(sum(r['rating'] for r in rv) / len(rv), 1)
        call('PATCH', f"{PS}/api/collections/products/records/{p['id']}", {'rating': avg}, su['token'])
print(f'ulasan baru: {ulasan}, favorit baru: {favorit}, rating diperbarui untuk {len(menu)} menu')
