"""The verge grass's picture: clumps of photographed grass seen from the side, twelve cells for verge-vegetation.js.

Sources, all CC0 1.0 (public domain) from Poly Haven, the 1k glTF files and the 1k Alpha map of each, in the folder given
(not kept in the repository): grass_medium_01, grass_medium_02, grass_bermuda_01, weed_plant_02
(https://polyhaven.com/a/<name>).
Usage: python scripts/gerar_capim.py <sources_dir> [out_dir]    (numpy + Pillow; deterministic, about a minute)

capim_v1.webp, 1024 x 512, roots on each cell's bottom edge:
  top half, two rows of four cells 256 x 128, a strip of mown lawn 34 cm wide each: six of grass, two with low weeds
  bottom half, four cells 256 x 256, 44 cm wide: two meadow clumps, tall seeding stalks, long bent blades
Drawn here by a small orthographic rasteriser. As the ground's maps (gerar_chao.py), the picture carries detail only: each
cell's visible colour has its mean at linear .18, and the game gives it the colour of the ground it grows from.
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[1] / 'teste/assets/texturas'
CELL, SS = 256, 3                    # pixels across a cell, samples a pixel each way
WIDE = .44                           # metres across the cell being drawn
rng = np.random.default_rng(20261226)
TYPES = {5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


class Plant:
    def __init__(self, name):
        folder = SRC / name
        doc = json.loads((folder / f'{name}_1k.gltf').read_text())
        blob = (folder / doc['buffers'][0]['uri']).read_bytes()

        def read(i):
            a = doc['accessors'][i]
            v = doc['bufferViews'][a['bufferView']]
            size = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
            return np.frombuffer(blob, TYPES[a['componentType']], a['count'] * size, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, size)

        self.parts = {}
        for m in doc['meshes']:
            p = m['primitives'][0]
            self.parts[m['name']] = (read(p['attributes']['POSITION']).astype(float), read(p['attributes']['TEXCOORD_0']).astype(float), read(p['indices']).reshape(-1, 3).astype(int))
        tex = lambda file: np.asarray(Image.open(file).convert('RGB'), float) / 255
        self.colour = linear(tex(next(folder.glob('textures/*diff*'))))
        self.alpha = tex(folder / f'{name}_Alpha_1k.jpg')[..., 0]


def draw(canvas, plant, part, x, scale=1.0, tall=1.0, yaw=0.0, lean=0.0, depth=0.0, lift=0.0):
    rgb, alpha, zbuf = canvas
    rows, n = zbuf.shape
    pos, uv, tri = plant.parts[part]
    p = pos.copy()
    p -= [p[:, 0].mean(), max(p[:, 1].min(), -.004), p[:, 2].mean()]
    p *= [scale, scale * tall, scale]
    c, s = np.cos(yaw), np.sin(yaw)
    px, pz = p[:, 0] * c - p[:, 2] * s, p[:, 0] * s + p[:, 2] * c
    px = px + lean * p[:, 1]
    sx, sy, sz = (px + x) / WIDE * n, rows - (p[:, 1] + lift) / WIDE * n, pz + depth
    h, w = plant.alpha.shape
    for a, b, d in tri:
        x0, x1, x2, y0, y1, y2 = sx[a], sx[b], sx[d], sy[a], sy[b], sy[d]
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-6:
            continue
        i0, i1 = max(0, int(np.floor(min(x0, x1, x2)))), min(n - 1, int(np.ceil(max(x0, x1, x2))))
        j0, j1 = max(0, int(np.floor(min(y0, y1, y2)))), min(rows - 1, int(np.ceil(max(y0, y1, y2))))
        if j1 < j0 or i1 < i0:
            continue
        gx, gy = np.meshgrid(np.arange(i0, i1 + 1) + .5, np.arange(j0, j1 + 1) + .5)
        w1 = ((gx - x0) * (y2 - y0) - (x2 - x0) * (gy - y0)) / area
        w2 = ((x1 - x0) * (gy - y0) - (gx - x0) * (y1 - y0)) / area
        hit = (w1 >= 0) & (w2 >= 0) & (w1 + w2 <= 1)
        if not hit.any():
            continue
        w1, w2, ix, iy = w1[hit], w2[hit], (gx[hit] - .5).astype(int), (gy[hit] - .5).astype(int)
        u = uv[a] + w1[:, None] * (uv[b] - uv[a]) + w2[:, None] * (uv[d] - uv[a])
        tx, ty = (u[:, 0] * w).astype(int) % w, (u[:, 1] * h).astype(int) % h
        z = sz[a] + w1 * (sz[b] - sz[a]) + w2 * (sz[d] - sz[a])
        keep = (plant.alpha[ty, tx] > .4) & (z > zbuf[iy, ix])
        if not keep.any():
            continue
        ix, iy, z, tx, ty = ix[keep], iy[keep], z[keep], tx[keep], ty[keep]
        # The blades in front catch the light, those deep in the clump and near the roots stand in its shade.
        up = (rows - iy) / n * WIDE
        shade = (.5 + .5 * np.clip(up / .1, 0, 1)) * (.78 + 2.2 * np.clip(z, -.1, .1))
        rgb[iy, ix] = plant.colour[ty, tx] * shade[:, None]
        alpha[iy, ix] = 1
        zbuf[iy, ix] = z


def cell(paint, wide, tall=CELL):
    global WIDE
    WIDE = wide
    n, m = CELL * SS, tall * SS
    canvas = (np.zeros((m, n, 3)), np.zeros((m, n)), np.full((m, n), -9.0))
    paint(canvas)
    rgb, alpha = canvas[0], canvas[1]
    box = lambda v: v.reshape(tall, SS, CELL, SS, -1).mean((1, 3))
    a = box(alpha)
    c = box(rgb * alpha[..., None]) / np.maximum(a, 1e-6)
    seen = a[..., 0] > .5
    c = c / c[seen].mean(0) * .18
    c[a[..., 0] < .02] = 0
    # Colour carried out past the blades' edges, so the smaller mips never mix in black.
    solid = (a[..., 0] >= .02).astype(float)
    for _ in range(40):
        pad = np.pad(c * solid[..., None], ((1, 1), (1, 1), (0, 0)))
        cnt = np.pad(solid, 1)
        around = sum(np.roll(pad, (i, j), (0, 1)) for i, j in ((0, 1), (0, -1), (1, 0), (-1, 0)))[1:-1, 1:-1]
        count = sum(np.roll(cnt, (i, j), (0, 1)) for i, j in ((0, 1), (0, -1), (1, 0), (-1, 0)))[1:-1, 1:-1]
        grow = (solid == 0) & (count > 0)
        c[grow] = around[grow] / count[grow][:, None]
        solid[grow] = 1
    c[solid == 0] = .18
    a = a[..., 0]
    a[:, :2] = a[:, -2:] = 0; a[:2] = 0
    print('celula: cobertura %.2f' % a.mean(), flush=True)
    return np.dstack([srgb(c), a])


def main():
    med, big, bermuda, weed = (Plant(n) for n in ('grass_medium_01', 'grass_medium_02', 'grass_bermuda_01', 'weed_plant_02'))
    U = rng.uniform
    low = ['Plane.047', 'Plane.048', 'Plane.037', 'Plane.039']
    sprigs = [k for k in bermuda.parts if k not in ('Plane.007', 'Plane.010', 'Plane.012')]

    def lawn(canvas, clumps, tall, extra):
        # Three ranks deep, the back one first: a strip that hides the ground behind it, its top uneven.
        for k in range(clumps):
            draw(canvas, med, low[rng.integers(len(low))], WIDE * (.12 + .76 * ((k * .382 + U(0, .12)) % 1)), U(.42, .62), U(.75, 1.2) * tall, U(0, 6.28), U(-.25, .25), -.08 + .16 * k / clumps)
        for _ in range(extra):
            draw(canvas, bermuda, sprigs[rng.integers(len(sprigs))], U(.05, .95) * WIDE, U(.45, .75), U(.6, .9) * tall, U(0, 6.28), U(-.5, .5), U(-.05, .12))

    def weeds(canvas):
        lawn(canvas, 12, .85, 8)
        for part in ('Plane.003', 'Plane.033', 'Plane.042', 'Plane.012'):
            draw(canvas, weed, part, U(.2, .8) * WIDE, U(.5, .75), U(1.0, 1.5), U(0, 6.28), 0, U(0, .1))

    def meadow(canvas, keys, under=9, over=9):
        for _ in range(under):
            draw(canvas, med, low[rng.integers(len(low))], U(.2, .8) * WIDE, U(.7, 1.0), U(.9, 1.4), U(0, 6.28), U(-.2, .2), U(-.1, .06))
        for k in range(over):
            plant, part, size = keys[k % len(keys)]
            draw(canvas, plant, part, U(.3, .7) * WIDE, U(.85, 1.1) * size, U(.85, 1.15), U(0, 6.28), U(-.35, .35), U(-.08, .1))

    strips = [cell(lambda c: lawn(c, n, t, e), .34, CELL // 2) for n, t, e in ((26, 1.0, 14), (24, .85, 18), (28, 1.1, 8), (22, .95, 16), (18, .8, 12), (26, .9, 20))]
    strips += [cell(weeds, .34, CELL // 2), cell(weeds, .34, CELL // 2)]
    clumps = [cell(lambda c: meadow(c, [(med, 'Plane.042', .9), (big, 'Plane.001', 1.2), (med, 'Plane.050', .9), (med, 'Plane.045', 1.0)]), .44),
              cell(lambda c: meadow(c, [(big, 'Plane.001', 1.2), (big, 'Plane.002', 1.1), (med, 'Plane.039', 1.2)], 11), .44),
              cell(lambda c: meadow(c, [(med, 'Plane.042', 1.1), (med, 'Plane.043', 1.05), (med, 'Plane.045', 1.2)], 10, 11), .44),
              cell(lambda c: meadow(c, [(big, 'Plane.003', 1.1), (big, 'Plane.004', .9), (big, 'Plane.002', 1.2)], 9, 5), .44)]
    page = np.concatenate([np.concatenate(strips[:4], 1), np.concatenate(strips[4:], 1), np.concatenate(clumps, 1)], 0)
    Image.fromarray((np.clip(page, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').save(OUT / 'capim_v1.webp', quality=84, alpha_quality=80, method=6, exact=True)
    print('capim_v1.webp', round((OUT / 'capim_v1.webp').stat().st_size / 1024), 'KB')


if __name__ == '__main__':
    main()
