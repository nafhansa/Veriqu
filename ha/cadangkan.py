#!/usr/bin/env python3
"""Cadangan konsisten keempat layanan PocketBase lewat API backup bawaan.

Dipakai di STB (project katalogku-pocketbase) dan di VPS (project veriqu).
Tiap layanan dicadangkan sebagai zip dari pb_data, ditulis lewat berkas .tmp lalu
di-rename, jadi berkas tujuan tidak pernah setengah jadi.

  cadangkan.py --project NAMA --env BERKAS_ENV --out FOLDER
"""
import argparse, json, os, subprocess, sys, time, urllib.request, zipfile

SERVIS = ['product', 'account', 'review', 'signal']


def baca_env(path):
    d = {}
    for baris in open(path):
        baris = baris.strip()
        if not baris or baris.startswith('#') or '=' not in baris:
            continue
        k, v = baris.split('=', 1)
        d[k.strip()] = v.strip().strip('"\'')
    return d


def ip_kontainer(nama):
    fmt = '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'
    out = subprocess.check_output(['docker', 'inspect', '-f', fmt, nama]).decode().strip()
    if not out:
        raise RuntimeError('kontainer %s tidak punya alamat IP (belum jalan?)' % nama)
    return out


def panggil(metode, url, data=None, token=None, batas=120):
    req = urllib.request.Request(url, method=metode)
    if data is not None:
        req.data = json.dumps(data).encode()
        req.add_header('Content-Type', 'application/json')
    if token:
        req.add_header('Authorization', token)
    with urllib.request.urlopen(req, timeout=batas) as r:
        return r.read()


def cadangkan(project, env, svc, folder):
    base = 'http://%s:8090' % ip_kontainer('%s-%s-service-1' % (project, svc))
    masuk = json.loads(panggil('POST', base + '/api/collections/_superusers/auth-with-password',
                               {'identity': env['SU_EMAIL'], 'password': env['SU_PASSWORD']}))
    token = masuk['token']
    nama = 'ha-%s-%d.zip' % (svc, int(time.time()))
    panggil('POST', base + '/api/backups', {'name': nama}, token)
    try:
        ft = json.loads(panggil('POST', base + '/api/files/token', None, token))['token']
        tujuan = os.path.join(folder, svc + '.zip')
        tmp = tujuan + '.tmp'
        with urllib.request.urlopen(base + '/api/backups/' + nama + '?token=' + ft, timeout=300) as r, open(tmp, 'wb') as f:
            while True:
                potong = r.read(1 << 20)
                if not potong:
                    break
                f.write(potong)
        with zipfile.ZipFile(tmp) as z:
            if z.testzip() is not None or 'data.db' not in z.namelist():
                raise RuntimeError('zip %s rusak atau tidak berisi data.db' % svc)
        os.replace(tmp, tujuan)
        return os.path.getsize(tujuan)
    finally:
        try:
            panggil('DELETE', base + '/api/backups/' + nama, None, token)
        except Exception:
            pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--project', required=True)
    ap.add_argument('--env', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    env = baca_env(a.env)
    os.makedirs(a.out, exist_ok=True)
    for svc in SERVIS:
        try:
            n = cadangkan(a.project, env, svc, a.out)
            print('%s ok %d bita' % (svc, n))
        except Exception as e:
            print('%s GAGAL: %s' % (svc, e), file=sys.stderr)
            sys.exit(1)


if __name__ == '__main__':
    main()
