"""Renderer raymarching kecil (numpy) untuk aset 3D landing page Veriqu.

Menghasilkan:
  cangkir.webp        cangkir kopi bermotif kawung, satu sudut (gambar hero)
  cangkir-putar.webp  sprite 48 bingkai (grid 8x6) untuk efek putar saat digeser atau di-scroll
  medali.webp         medali kawung emas (prada) untuk bagian aturan
  og.jpg              pratinjau tautan, dengan flag --og (butuh cangkir.webp)

Jalankan:  python3 scripts/render_aset_landing.py docs/landing/assets
Butuh numpy dan Pillow (dengan dukungan WebP).
"""
import sys
import numpy as np
from PIL import Image

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
OUT = ARGS[0] if ARGS else "."

def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]) ** 2.2  # ke linear

NILA, NILA_TUA, SOGAN, PRADA = hexc("1F3A5F"), hexc("14263F"), hexc("9A5B2E"), hexc("C69A3A")
GADING, KOPI, KREMA = hexc("F4ECDD"), hexc("2A170C"), hexc("8A5A33")

def length(v):
    return np.sqrt(np.sum(v * v, axis=-1))

def norm(v):
    return v / np.maximum(length(v), 1e-9)[..., None]

def rot_y(p, a):
    c, s = np.cos(a), np.sin(a)
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    return np.stack([c * x + s * z, y, -s * x + c * z], -1)

def sd_round_cone_shell(p):
    """Badan cangkir: profil diputar (lathe). Kembalikan sdf luar dan dalam."""
    r = np.sqrt(p[..., 0] ** 2 + p[..., 2] ** 2)
    y = p[..., 1]
    def capped(r0, r1, h, rr, yb):
        # kerucut terpancung y in [yb, yb+h], jari-jari r0 (bawah) ke r1 (atas), sudut membulat rr
        t = np.clip((y - yb) / h, 0, 1)
        rad = r0 + (r1 - r0) * t
        dx = r - rad + rr
        dy = np.maximum(yb - y, y - (yb + h)) + rr
        out = np.sqrt(np.maximum(dx, 0) ** 2 + np.maximum(dy, 0) ** 2) + np.minimum(np.maximum(dx, dy), 0)
        return out - rr
    outer = capped(0.46, 0.62, 1.0, 0.07, 0.0)
    inner = capped(0.40, 0.565, 1.2, 0.05, 0.08)
    return outer, inner

def scene_cup(p):
    outer, inner = sd_round_cone_shell(p)
    body = np.maximum(outer, -inner)
    # gagang: torus di bidang xy
    q = p - np.array([0.70, 0.52, 0.0])
    tq = np.stack([np.sqrt(q[..., 0] ** 2 + q[..., 1] ** 2) - 0.21, q[..., 2]], -1)
    handle = length(tq) - 0.052
    handle = np.maximum(handle, -outer - 0.01)
    # kopi
    r = np.sqrt(p[..., 0] ** 2 + p[..., 2] ** 2)
    coffee = np.maximum(np.abs(p[..., 1] - 0.80) - 0.01, r - 0.545)
    # lepek
    y = p[..., 1]
    sr = r - 1.02
    lepek = np.maximum(np.sqrt(np.maximum(sr, 0) ** 2) + np.minimum(sr, 0), np.abs(y + 0.04 - 0.035 * np.clip(r / 1.02, 0, 1) ** 4) - 0.035)
    lepek = lepek - 0.012
    d = np.stack([body, handle, coffee, lepek], -1)
    mid = np.argmin(d, -1)
    return np.min(d, -1), mid

def kawung(u, v):
    """Pola kawung pada koordinat tile (u, v). Kembalikan kelopak (0/1) dan titik pusat."""
    fu, fv = u - np.floor(u) - 0.5, v - np.floor(v) - 0.5
    # putar 45 derajat
    a, b = (fu + fv) * 0.7071, (fu - fv) * 0.7071
    petal = np.zeros_like(u)
    for cx, cy in ((0.25, 0.0), (-0.25, 0.0), (0.0, 0.25), (0.0, -0.25)):
        # elips memanjang ke arah pusat
        if cy == 0:
            e = ((a - cx) / 0.2) ** 2 + (b / 0.13) ** 2
        else:
            e = (a / 0.13) ** 2 + ((b - cy) / 0.2) ** 2
        petal = np.maximum(petal, (e < 1).astype(float))
        petal = np.maximum(petal, 0.0)
    ring = np.zeros_like(u)
    dot = (np.sqrt(fu ** 2 + fv ** 2) < 0.06).astype(float)
    return petal, dot

def cup_albedo(p, n, mid):
    col = np.zeros(p.shape)
    metal = np.zeros(p.shape[:-1])
    y = p[..., 1]
    r = np.sqrt(p[..., 0] ** 2 + p[..., 2] ** 2)
    ang = np.arctan2(p[..., 2], p[..., 0])
    col[:] = GADING
    # badan: pita batik di luar
    m_body = mid == 0
    outer, inner = sd_round_cone_shell(p)
    outside = m_body & (inner > 0.03)
    band = outside & (y > 0.22) & (y < 0.78)
    tiles = 9
    u = ang / (2 * np.pi) * tiles
    v = (y - 0.22) / 0.56 * 1.6
    petal, dot = kawung(u, v + 0.2)
    bandcol = NILA[None, None, :] * (1 - petal[..., None]) + GADING[None, None, :] * petal[..., None]
    bandcol = np.where(dot[..., None] > 0, PRADA, bandcol)
    col = np.where(band[..., None], bandcol, col)
    metal = np.where(band & (dot > 0), 1.0, metal)
    # tumpal: deret segitiga sogan di atas dan bawah pita
    tu = (ang / (2 * np.pi) * 36) % 1.0
    tri_top = outside & (y >= 0.78) & (y < 0.88) & ((y - 0.78) / 0.10 < 1 - np.abs(tu - 0.5) * 2)
    tri_bot = outside & (y <= 0.22) & (y > 0.12) & ((0.22 - y) / 0.10 < 1 - np.abs(tu - 0.5) * 2)
    col = np.where((tri_top | tri_bot)[..., None], SOGAN, col)
    # bibir prada
    lip = m_body & (y > 0.955)
    col = np.where(lip[..., None], PRADA, col)
    metal = np.where(lip, 1.0, metal)
    # gagang
    col = np.where((mid == 1)[..., None], NILA, col)
    # kopi dengan krema
    m_cof = mid == 2
    crema = np.clip(1 - np.abs(r - 0.47) / 0.08, 0, 1) * 0.6 + 0.25 * np.sin(ang * 3 + r * 18) * (r < 0.4) * 0.3
    cofcol = KOPI[None, None, :] * (1 - crema[..., None]) + KREMA[None, None, :] * crema[..., None]
    col = np.where(m_cof[..., None], cofcol, col)
    # lepek nila tua dengan cincin prada
    m_lep = mid == 3
    ring = np.abs(r - 0.88) < 0.018
    lepcol = np.where(ring[..., None], PRADA, NILA_TUA * 1.15)
    col = np.where(m_lep[..., None], lepcol, col)
    metal = np.where(m_lep & ring, 1.0, metal)
    return col, metal

def scene_medal(p):
    # koin tebal di bidang xy (menghadap kamera), relief kawung timbul
    r = np.sqrt(p[..., 0] ** 2 + p[..., 1] ** 2)
    z = p[..., 2]
    coin = np.maximum(r - 1.0, np.abs(z) - 0.10)
    rim = np.maximum(np.maximum(r - 1.0, 0.86 - r), np.abs(z) - 0.15)
    # kelopak kawung: 4 elips diputar 45 derajat, timbul ke depan (z negatif = ke kamera)
    a, b = (p[..., 0] + p[..., 1]) * 0.7071, (p[..., 0] - p[..., 1]) * 0.7071
    pet = np.full(r.shape, 9.0)
    for cx, cy in ((0.36, 0), (-0.36, 0), (0, 0.36), (0, -0.36)):
        ra, rb = (0.30, 0.19) if cy == 0 else (0.19, 0.30)
        e = np.sqrt(((a - cx) / ra) ** 2 + ((b - cy) / rb) ** 2)
        de = (e - 1) * min(ra, rb)
        pet = np.minimum(pet, de)
    petal = np.maximum(pet, np.abs(z + 0.10) - 0.07)
    petal = petal - 0.015
    dot = np.sqrt(p[..., 0] ** 2 + p[..., 1] ** 2 + (z + 0.12) ** 2) - 0.11
    d = np.stack([coin, rim, petal, dot], -1)
    return np.min(d, -1), np.argmin(d, -1)

def medal_albedo(p, n, mid):
    col = np.zeros(p.shape)
    col[:] = PRADA
    col = np.where((mid == 0)[..., None], NILA_TUA * 1.2, col)
    metal = (mid != 0).astype(float)
    return col, metal

def render(scene, albedo, size, cam_pos, target, fov, obj_rot=0.0, ss=2, steps=140, tilt=0.0):
    W = H = size * ss
    fwd = norm(np.array(target) - np.array(cam_pos))
    right = norm(np.cross(fwd, [0, 1, 0]))
    up = np.cross(right, fwd)
    xs = (np.arange(W) + 0.5) / W * 2 - 1
    ys = 1 - (np.arange(H) + 0.5) / H * 2
    X, Y = np.meshgrid(xs, ys)
    f = 1 / np.tan(np.radians(fov) / 2)
    rd = norm(X[..., None] * right + Y[..., None] * up + f * fwd)
    ro = np.broadcast_to(np.array(cam_pos, float), rd.shape).copy()

    def S(p):
        q = rot_y(p, obj_rot)
        if tilt:
            c, s = np.cos(tilt), np.sin(tilt)
            q = np.stack([q[..., 0], c * q[..., 1] - s * q[..., 2], s * q[..., 1] + c * q[..., 2]], -1)
        return scene(q)

    t = np.zeros((H, W))
    hit = np.zeros((H, W), bool)
    alive = np.ones((H, W), bool)
    for _ in range(steps):
        idx = np.nonzero(alive)
        if idx[0].size == 0:
            break
        p = ro[idx] + rd[idx] * t[idx][:, None]
        d, _m = S(p[None])
        d = d[0]
        t[idx] += d * 0.9
        h = d < 1e-3
        hit[idx[0][h], idx[1][h]] = True
        dead = h | (t[idx] > 20)
        alive[idx[0][dead], idx[1][dead]] = False

    img = np.zeros((H, W, 4))
    iy, ix = np.nonzero(hit)
    p = ro[iy, ix] + rd[iy, ix] * t[iy, ix][:, None]
    e = 1e-3
    def dd(off):
        return S((p + off)[None])[0][0]
    n = norm(np.stack([dd([e, 0, 0]) - dd([-e, 0, 0]), dd([0, e, 0]) - dd([0, -e, 0]), dd([0, 0, e]) - dd([0, 0, -e])], -1))
    _, mid = S(p[None])
    mid = mid[0]
    # albedo dalam ruang objek
    q = rot_y(p, obj_rot)
    if tilt:
        c, s = np.cos(tilt), np.sin(tilt)
        q = np.stack([q[..., 0], c * q[..., 1] - s * q[..., 2], s * q[..., 1] + c * q[..., 2]], -1)
    alb, metal = albedo(q[None], None, mid[None])
    alb, metal = alb[0], metal[0]
    # emas prada dibuat lebih kalem (sedikit desaturasi) supaya tidak kuning menyala
    lum = (alb @ np.array([0.3, 0.55, 0.15]))[:, None]
    alb = np.where(metal[:, None] > 0, alb * 0.7 + lum * 0.3, alb)

    v = -rd[iy, ix]
    lights = [(norm(np.array([-0.6, 0.9, -0.5])), np.array([1.0, 0.92, 0.80]) * 2.6),
              (norm(np.array([0.9, 0.3, -0.2])), np.array([0.55, 0.65, 0.9]) * 0.9),
              (norm(np.array([0.3, 0.6, 1.0])), np.array([1.0, 0.8, 0.5]) * 1.6)]
    # oklusi ambien sederhana
    ao = np.ones(len(p))
    for k in range(1, 5):
        hk = 0.04 * k
        ao -= (hk - S((p + n * hk)[None])[0][0]) * (0.6 / k)
    ao = np.clip(ao, 0.25, 1)
    # bayangan lembut dari lampu utama
    L0 = lights[0][0]
    sh = np.ones(len(p))
    ts = np.full(len(p), 0.02)
    for _ in range(40):
        ds = S((p + n * 0.003 + L0 * ts[:, None])[None])[0][0]
        sh = np.minimum(sh, 10 * ds / ts)
        ts += np.clip(ds, 0.02, 0.2)
    sh = np.clip(sh, 0.15, 1)

    col = alb * (np.array([0.20, 0.22, 0.28]) * ao[:, None] + 0.12 * (0.5 + 0.5 * n[:, 1:2]))
    for li, (L, lc) in enumerate(lights):
        ndl = np.clip(np.sum(n * L, -1), 0, 1)
        if li == 0:
            ndl = ndl * sh
        hv = norm(L + v)
        ndh = np.clip(np.sum(n * hv, -1), 0, 1)
        gloss = np.where(metal > 0, 60, 90)
        spec = ndh ** gloss * np.where(metal > 0, 1.6, 0.55)
        diff = alb * (1 - 0.7 * metal[:, None]) * ndl[:, None]
        specc = np.where(metal[:, None] > 0, alb * 1.1 + 0.05, 0.9) * spec[:, None] * (ndl > 0)[:, None]
        col += (diff + specc) * lc
    # pantulan lingkungan untuk logam (langit hangat ke nila)
    rfl = norm(2 * np.sum(n * v, -1)[:, None] * n - v)
    env = np.where(rfl[:, 1:2] > 0, np.array([1.0, 0.9, 0.7]), np.array([0.12, 0.16, 0.28]))
    col += (metal[:, None] * 0.3) * env * alb * ao[:, None]
    fres = (1 - np.clip(np.sum(n * v, -1), 0, 1)) ** 4
    col += fres[:, None] * 0.12
    # tone map ACES sederhana lalu gamma
    a, b, c2, d2, e2 = 2.51, 0.03, 2.43, 0.59, 0.14
    col = np.clip((col * (a * col + b)) / (col * (c2 * col + d2) + e2), 0, 1) ** (1 / 2.2)
    img[iy, ix, :3] = col
    img[iy, ix, 3] = 1
    # turunkan resolusi (supersampling) untuk anti-alias, alfa premultiplied
    img[..., :3] *= img[..., 3:4]
    img = img.reshape(size, ss, size, ss, 4).mean((1, 3))
    rgb = np.where(img[..., 3:4] > 0, img[..., :3] / np.maximum(img[..., 3:4], 1e-6), 0)
    out = np.concatenate([rgb, img[..., 3:4]], -1)
    return Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")

CUP_CAM = dict(cam_pos=(0.0, 2.3, -4.3), target=(0.0, 0.42, 0.0), fov=30)

if __name__ == "__main__" and "--og" not in sys.argv:
    import os
    os.makedirs(OUT, exist_ok=True)
    hero = render(scene_cup, cup_albedo, 640, obj_rot=-0.5, **CUP_CAM)
    hero.save(f"{OUT}/cangkir.webp", quality=82, method=6)
    print("cangkir.webp")
    # 48 bingkai (7,5 derajat per langkah) disusun grid 8x6 supaya tidak
    # melewati batas lebar WebP; halaman menyilang-pudarkan dua bingkai terdekat
    N, S, COLS = 48, 320, 8
    rows = N // COLS
    sheet = Image.new("RGBA", (COLS * S, rows * S))
    for i in range(N):
        fr = render(scene_cup, cup_albedo, S, obj_rot=-0.5 + i * 2 * np.pi / N, **CUP_CAM)
        sheet.paste(fr, ((i % COLS) * S, (i // COLS) * S))
        print("bingkai", i + 1, "/", N, flush=True)
    sheet.save(f"{OUT}/cangkir-putar.webp", quality=68, method=6)
    medal = render(scene_medal, medal_albedo, 360, cam_pos=(0.0, 0.0, -3.4), target=(0, 0, 0), fov=40, obj_rot=0.35, tilt=-0.25)
    medal.save(f"{OUT}/medali.webp", quality=82, method=6)
    print("medali.webp")


def og_image(out_dir):
    """Gambar pratinjau tautan (Open Graph) 1200x630 dari cangkir yang sudah dirender."""
    from PIL import ImageDraw, ImageFont
    W, H = 1200, 630
    im = Image.new("RGB", (W, H), (20, 38, 63))
    d = ImageDraw.Draw(im, "RGBA")
    # kawung samar
    for y in range(-28, H + 56, 56):
        for x in range(-28, W + 56, 56):
            for dx, dy in ((0, -13), (0, 13), (-13, 0), (13, 0)):
                rx, ry = (7, 11) if dx == 0 else (11, 7)
                d.ellipse([x + dx - rx, y + dy - ry, x + dx + rx, y + dy + ry], fill=(241, 227, 208, 14))
    # tumpal di bawah
    for x in range(0, W, 24):
        d.polygon([(x, H), (x + 12, H - 14), (x + 24, H)], fill=(154, 91, 46))
    cup = Image.open(f"{out_dir}/cangkir.webp").convert("RGBA").resize((560, 560), Image.LANCZOS)
    im.paste(cup, (630, 40), cup)
    def font(name, size):
        for path in (f"/usr/share/fonts/noto/{name}", f"/usr/share/fonts/TTF/{name}"):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                pass
        return ImageFont.load_default()
    serif, sans = font("NotoSerif-Bold.ttf", 76), font("NotoSans-Regular.ttf", 30)
    d.text((70, 120), "MENU DAN KAFE BANDUNG", font=font("NotoSans-Bold.ttf", 22), fill=(198, 154, 58))
    d.text((70, 170), "Cek ulasan asli\nsebelum beli.", font=serif, fill=(255, 255, 255), spacing=10)
    d.text((70, 380), "Satu akun, satu ulasan per menu.\nDirektori kafe Bandung dari OpenStreetMap.", font=sans, fill=(211, 220, 234), spacing=10)
    d.text((70, 510), "veriqu.stei.fun", font=font("NotoSans-Bold.ttf", 28), fill=(198, 154, 58))
    im.save(f"{out_dir}/og.jpg", quality=84, optimize=True, progressive=True)
    print("og.jpg")


if __name__ == "__main__" and "--og" in sys.argv:
    og_image(OUT)
