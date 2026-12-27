"""Branchlets for the game's trees: an atlas of photographed leaves arranged on twigs, and the trunks' bark.

The trees (teste/tree-models.js) are built in the browser from cards that each show one branchlet. This script
arranges those branchlets out of scanned leaves (Poly Haven, CC0): every leaf is a small plane turned in 3D (its
photo, its normal map), drawn over a depth buffer, so a branchlet carries real leaf shapes, foreshortening, its own
normals and the shade its leaves cast into its own depth. Species plausible round the Brazilian tracks:
 0,1  bipinnate fronds (sibipiruna, jacarandá, tipuana): jacaranda_tree
 2,3  a dense broad-leaved crown (mangueira, ficus / oiti): island_tree_01, searsia_lucida
 4,5  hanging lance leaves (eucalipto): shrub_02
 6,7  ipê blossom, near white (each tree brings its yellow, pink or purple): petals drawn here, no photo
 8,9  shrubs and young trees of the wood's edge: shrub_01, shrub_01 + island_tree_01
 10   (two cells wide) a palm frond (jerivá, coqueiro): the lance leaves of shrub_02 as leaflets
A branchlet stands on the middle of its cell's bottom edge and grows up; the frond grows from left to right.

Uso: gerar_folhagem.py <pasta das fontes> [pasta de saida]      (numpy + Pillow; --baixar fetches the sources first)
Fontes na pasta: <asset>__<mapa>_1k.jpg|png of the Poly Haven API (see SOURCES).
Grava em teste/assets/texturas:
 folhagem_v1.webp         2048 x 1536 RGBA: albedo (spread under the cut-out, so no dark fringe) and coverage
 folhagem_nor_v1.webp     1024 x 768: normal of the card (R x, G y), B how open to the light (own shade)
 casca_v1.jpg             1536 x 512: three barks side by side (ridged, peeling eucalypt, ringed palm)
and prints each cell's mean albedo and coverage (tree-models.js CELL_MEAN).
"""
import json, sys, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
SRC = Path(ARGS[0]); OUT = Path(ARGS[1]) if len(ARGS) > 1 else Path(__file__).resolve().parents[1] / 'teste/assets/texturas'
SOURCES = {'jacaranda_tree': ('leaves_diff', 'leaves_alpha', 'leaves_nor_gl'), 'island_tree_01': ('leaves_diff', 'leaves_alpha', 'leaves_nor_gl'),
           'searsia_lucida': ('Diffuse', 'Alpha', 'nor_gl'), 'shrub_01': ('Diffuse', 'Alpha', 'nor_gl'), 'shrub_02': ('Diffuse', 'Alpha', 'nor_gl'),
           'bark_brown_02': ('Diffuse',), 'japanese_zelkova_bark': ('Diffuse',), 'palm_tree_bark': ('Diffuse',)}
CELL, SS = 512, 2
N = CELL * SS


def fetch():
    get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'visual-assets-fetch/1.0'}), timeout=120).read()
    SRC.mkdir(parents=True, exist_ok=True)
    for asset, maps in SOURCES.items():
        files = json.loads(get('https://api.polyhaven.com/files/' + asset))
        for m in maps:
            ext = 'png' if 'lpha' in m else 'jpg'; path = SRC / f'{asset}__{m}_1k.{ext}'
            if not path.exists():
                path.write_bytes(get(files[m]['1k'][ext]['url']))


def srgb(v):
    return np.where(v <= .04045, v / 12.92, ((np.maximum(v, 0) + .055) / 1.055) ** 2.4)


def encode(v):
    v = np.clip(v, 0, 1); return np.where(v <= .0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - .055)


# --- Leaves cut out of the scans --------------------------------------------------------------------------------
SHEETS = {}


def sheet(asset):
    if asset not in SHEETS:
        maps = SOURCES[asset]; load = lambda m: np.asarray(Image.open(next(SRC.glob(f'{asset}__{m}_1k.*'))))
        a = load(maps[1]).astype(np.float32)
        if a.ndim == 3:
            a = a[..., 0]
        a /= 65535. if a.max() > 255 else 255.
        rgb = srgb(load(maps[0])[..., :3].astype(np.float32) / 255.); nor = load(maps[2])[..., :3].astype(np.float32) / 127.5 - 1
        SHEETS[asset] = (rgb, a, nor)
    return SHEETS[asset]


class Leaf:
    """One leaf (or frond) of a scan: box in the scan's pixels, base: the stalk's end, roughly."""

    def __init__(self, asset, box, base, solid=.5):
        rgb, a, nor = sheet(asset); x0, y0, x1, y1 = box; a = a[y0:y1, x0:x1].copy()
        # Only the piece that holds the box's middle: neighbours reach into the box.
        on = a > solid; seed = np.zeros_like(on); ys, xs = np.nonzero(on)
        k = np.argmin((xs - (x1 - x0) / 2) ** 2 + (ys - (y1 - y0) / 2) ** 2); seed[ys[k], xs[k]] = True
        while True:
            grown = seed.copy()
            grown[1:] |= seed[:-1]; grown[:-1] |= seed[1:]; grown[:, 1:] |= seed[:, :-1]; grown[:, :-1] |= seed[:, 1:]
            grown[1:, 1:] |= seed[:-1, :-1]; grown[:-1, :-1] |= seed[1:, 1:]; grown[1:, :-1] |= seed[:-1, 1:]; grown[:-1, 1:] |= seed[1:, :-1]
            grown &= on
            if grown.sum() == seed.sum():
                break
            seed = grown
        a = np.where(seed, a, 0)
        ys, xs = np.nonzero(seed); pts = np.stack([xs, ys], 1).astype(np.float64); mid = pts.mean(0)
        axis = np.linalg.eigh(np.cov((pts - mid).T))[1][:, 1]; along = (pts - mid) @ axis
        if np.hypot(*(mid + axis * along.max() - (np.array(base) - [x0, y0]))) < np.hypot(*(mid + axis * along.min() - (np.array(base) - [x0, y0]))):
            axis = -axis; along = -along
        self.base = mid + axis * along.min(); self.axis = axis; self.length = float(along.max() - along.min())
        side = np.array([-axis[1], axis[0]]); self.width = float(np.abs((pts - mid) @ side).max() * 2)
        n = nor[y0:y1, x0:x1]
        # The scan's normals (y up) in the leaf's own frame: along it, across it.
        nx, ny = n[..., 0], -n[..., 1]
        frame = np.stack([nx * axis[0] + ny * axis[1], nx * side[0] + ny * side[1], n[..., 2]], -1)
        self.levels = [np.concatenate([rgb[y0:y1, x0:x1] * a[..., None], frame * a[..., None], a[..., None]], -1).astype(np.float32)]
        while min(self.levels[-1].shape[:2]) > 16:
            p = self.levels[-1]; h, w = p.shape[0] // 2 * 2, p.shape[1] // 2 * 2; p = p[:h, :w]
            self.levels.append((p[::2, ::2] + p[1::2, ::2] + p[::2, 1::2] + p[1::2, 1::2]) / 4)


class Canvas:
    """A cell (or two side by side) drawn at twice its size over a depth buffer. x to the right, y up, z to the eye;
    lengths in cells."""

    def __init__(self, wide=1):
        self.w = N * wide; self.rgb = np.zeros((N, self.w, 3), np.float32); self.nor = np.zeros((N, self.w, 3), np.float32); self.nor[..., 2] = 1
        self.a = np.zeros((N, self.w), np.float32); self.z = np.full((N, self.w), -9., np.float32)

    def keep(self, y0, y1, x0, x1, z, a, rgb, nor):
        win = (slice(y0, y1), slice(x0, x1)); top = (a > .45) & (z > self.z[win]); edge = (a > .02) & ~top & (self.z[win] < -8) & (a > self.a[win])
        for m, depth in ((top, True), (edge, False)):
            self.rgb[win][m] = rgb[m]; self.nor[win][m] = nor[m]; self.a[win][m] = a[m]
            if depth:
                self.z[win][m] = z[m]

    def leaf(self, leaf, at, axis, face, length, width=1., bend=0., tint=(1, 1, 1), parts=1, gain=1.):
        """at: the stalk's foot; axis: where the leaf points; face: its upper side; bend: droop toward -y by the tip (radians)."""
        at = np.array(at, float); axis = np.array(axis, float); axis /= np.linalg.norm(axis); face = np.array(face, float)
        side = np.cross(face, axis); side /= max(np.linalg.norm(side), 1e-6); face = np.cross(axis, side)
        scale = leaf.length / (length * N); level = int(np.clip(np.floor(np.log2(max(scale, 1))), 0, len(leaf.levels) - 1)); src = leaf.levels[level]; k = 2. ** level
        for p in range(parts):
            u0, u1 = p / parts, (p + 1) / parts; foot = at
            if bend:
                t = np.array([0, -1, 0.]); d = axis + t * np.tan(bend * (p + .5) / parts); a3 = d / np.linalg.norm(d)
            else:
                a3 = axis
            s3 = side; f3 = np.cross(a3, s3)
            if f3[2] < 0 and False:
                f3 = -f3
            half = leaf.width / leaf.length * length * width * .52
            corners = np.array([foot + a3 * (u * length / 1) + s3 * v for u in (0, 1 / parts) for v in (-half, half)])
            x0, x1 = int(max(0, np.floor(corners[:, 0].min() * N) - 1)), int(min(self.w, np.ceil(corners[:, 0].max() * N) + 2))
            y0, y1 = int(max(0, np.floor(N - corners[:, 1].max() * N) - 1)), int(min(N, np.ceil(N - corners[:, 1].min() * N) + 2))
            det = a3[0] * s3[1] - a3[1] * s3[0]
            if x1 > x0 and y1 > y0 and abs(det) > .06:
                X, Y = np.meshgrid((np.arange(x0, x1) + .5) / N - foot[0], (N - (np.arange(y0, y1) + .5)) / N - foot[1])
                along, across = (X * s3[1] - Y * s3[0]) / det, (Y * a3[0] - X * a3[1]) / det
                u = u0 + along / length; v = across / (length * width)   # v in leaf lengths
                sx = leaf.base[0] + leaf.length * (leaf.axis[0] * u - leaf.axis[1] * v); sy = leaf.base[1] + leaf.length * (leaf.axis[1] * u + leaf.axis[0] * v)
                sx = sx / k - .5; sy = sy / k - .5; inside = (u >= u0 - 1e-6) & (u < u1 + (.02 if p == parts - 1 else 1e-6)) & (sx > 0) & (sy > 0) & (sx < src.shape[1] - 1.001) & (sy < src.shape[0] - 1.001)
                if inside.any():
                    sx = np.where(inside, sx, 0); sy = np.where(inside, sy, 0); ix, iy = sx.astype(int), sy.astype(int); fx, fy = (sx - ix)[..., None], (sy - iy)[..., None]
                    ix2, iy2 = np.minimum(ix + 1, src.shape[1] - 1), np.minimum(iy + 1, src.shape[0] - 1)
                    t = (src[iy, ix] * (1 - fx) + src[iy, ix2] * fx) * (1 - fy) + (src[iy2, ix] * (1 - fx) + src[iy2, ix2] * fx) * fy
                    a = np.where(inside, t[..., 6], 0); inv = 1 / np.maximum(t[..., 6:7], 1e-4); rgb = t[..., :3] * inv * np.array(tint, np.float32) * gain; n = t[..., 3:6] * inv
                    back = f3[2] < 0
                    nor = n[..., 0:1] * a3 + n[..., 1:2] * s3 + n[..., 2:3] * f3
                    if back:      # The leaf's paler underside, its normal toward the eye.
                        nor = -nor; lum = rgb.mean(-1, keepdims=True); rgb = (rgb * .7 + lum * .3) * 1.12
                    nor /= np.maximum(np.linalg.norm(nor, axis=-1, keepdims=True), 1e-4)
                    self.keep(y0, y1, x0, x1, (foot[2] + along * a3[2] + across * s3[2]).astype(np.float32), a.astype(np.float32), rgb.astype(np.float32), nor.astype(np.float32))
            at = foot + a3 * (length / parts)
        return at

    def stem(self, p, q, r0, r1, color):
        p, q = np.array(p, float), np.array(q, float); r = max(r0, r1) + 2 / N
        x0, x1 = int(max(0, (min(p[0], q[0]) - r) * N)), int(min(self.w, (max(p[0], q[0]) + r) * N + 1)); y0, y1 = int(max(0, N - (max(p[1], q[1]) + r) * N)), int(min(N, N - (min(p[1], q[1]) - r) * N + 1))
        if x1 <= x0 or y1 <= y0:
            return
        X, Y = np.meshgrid((np.arange(x0, x1) + .5) / N, (N - (np.arange(y0, y1) + .5)) / N); d = q[:2] - p[:2]; L2 = max(d @ d, 1e-9)
        t = np.clip(((X - p[0]) * d[0] + (Y - p[1]) * d[1]) / L2, 0, 1); ox, oy = X - p[0] - t * d[0], Y - p[1] - t * d[1]; dist = np.hypot(ox, oy); rad = r0 + (r1 - r0) * t
        a = np.clip((rad - dist) * N + .5, 0, 1); h = np.clip(dist / np.maximum(rad, 1e-6), 0, 1); up = np.sqrt(1 - h * h); inv = 1 / np.maximum(dist, 1e-6)
        nor = np.stack([ox * inv * h, oy * inv * h, up], -1)
        self.keep(y0, y1, x0, x1, (p[2] + (q[2] - p[2]) * t + rad * up).astype(np.float32), a.astype(np.float32), np.broadcast_to(np.array(color, np.float32) * (.75 + .25 * up[..., None]), nor.shape).astype(np.float32), nor.astype(np.float32))

    def flower(self, at, face, r, tint, rng):
        """An ipê's trumpet seen from its mouth: five frilled petals, a darker throat."""
        face = np.array(face, float); face /= np.linalg.norm(face); u = np.cross([0, 1, .3], face); u /= np.linalg.norm(u); v = np.cross(face, u); at = np.array(at, float)
        x0, x1 = int(max(0, (at[0] - r) * N - 1)), int(min(self.w, (at[0] + r) * N + 2)); y0, y1 = int(max(0, N - (at[1] + r) * N - 1)), int(min(N, N - (at[1] - r) * N + 2)); det = u[0] * v[1] - u[1] * v[0]
        if x1 <= x0 or y1 <= y0 or abs(det) < .12:
            return
        X, Y = np.meshgrid((np.arange(x0, x1) + .5) / N - at[0], (N - (np.arange(y0, y1) + .5)) / N - at[1]); a, b = (X * v[1] - Y * v[0]) / det / r, (Y * u[0] - X * u[1]) / det / r
        rho, th = np.hypot(a, b), np.arctan2(b, a); turn = rng.random() * 6.3
        petal = np.abs(np.cos(2.5 * (th + turn))); rim = .62 + .36 * petal ** .55 + .04 * np.sin(th * 17 + turn * 5)
        cover = np.clip((rim - rho) * r * N / 1.3 + .5, 0, 1); shade = np.clip(.42 + .75 * rho, 0, 1) * (.86 + .14 * petal)
        cup = .75 * (1 - rho * .5); nx, ny = -a / np.maximum(rho, 1e-3) * cup, -b / np.maximum(rho, 1e-3) * cup; nor = nx[..., None] * u + ny[..., None] * v + face * .8
        nor /= np.linalg.norm(nor, axis=-1, keepdims=True); nor[..., 2] = np.abs(nor[..., 2])
        rgb = np.array(tint, np.float32) * shade[..., None]
        self.keep(y0, y1, x0, x1, (at[2] + r * .5 * rho).astype(np.float32), cover.astype(np.float32), rgb.astype(np.float32), nor.astype(np.float32))

    def finish(self):
        """Down to the cell's size: {albedo, coverage, normal, openness}; the colour spread under the cut-out."""
        # Each leaf's shade on what lies deeper: how far a point sinks under its neighbourhood, at two scales.
        solid = (self.a > .45).astype(np.float32); z = np.where(solid > 0, self.z, 0); open_ = np.ones_like(z)
        for r, k in ((10, 9.), (34, 6.5)):
            weight = blur(solid, r); near = blur(z * solid, r) / np.maximum(weight, 1e-3); open_ *= 1 / (1 + k * np.maximum(near - z, 0) * np.clip(weight * 1.6, 0, 1))
        # The leaves behind are in the shade of those before them (the colour too: a spray far off is still light and dark).
        depth = np.clip((z - np.percentile(z[solid > 0], 8)) / max(1e-3, np.ptp(np.percentile(z[solid > 0], (8, 92)))), 0, 1); self.rgb = self.rgb * (.70 + .42 * depth ** .8)[..., None].astype(np.float32)
        a = np.clip(self.a, 0, 1); half = lambda v: (v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2]) / 4
        al = half(a); w = np.maximum(al[..., None], 1e-4)
        rgb = half(self.rgb * a[..., None]) / w; nor = half(self.nor * a[..., None]) / w; op = (half(open_ * a)[..., None] / w)[..., 0]
        data = np.concatenate([rgb, nor, op[..., None]], -1); data = spread(data, al)
        nor = data[..., 3:6]; nor /= np.maximum(np.linalg.norm(nor, axis=-1, keepdims=True), 1e-4)
        return data[..., :3], al, nor, np.clip(data[..., 6], 0, 1)


def blur(v, r):
    for axis in (0, 1, 0, 1):
        c = np.cumsum(np.pad(v, [(r + 1, r) if k == axis else (0, 0) for k in (0, 1)], mode='edge'), axis=axis, dtype=np.float64)
        v = ((c.take(range(2 * r + 1, c.shape[axis]), axis) - c.take(range(0, c.shape[axis] - 2 * r - 1), axis)) / (2 * r + 1)).astype(np.float32)
    return v


def spread(data, a):
    """Fills what the leaves leave open with the colours beside it, coarser the farther (pull and push)."""
    levels = [(data * a[..., None], a[..., None])]
    while min(levels[-1][0].shape[:2]) > 1:
        d, w = levels[-1]; s = lambda v: (v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2]) / 4; levels.append((s(d), s(w)))
    d, w = levels[-1]; full = d / np.maximum(w, 1e-6)
    for d, w in reversed(levels[:-1]):
        full = np.repeat(np.repeat(full, 2, 0), 2, 1)[:d.shape[0], :d.shape[1]]; k = np.clip(w * 4, 0, 1); full = full * (1 - k) + d / np.maximum(w, 1e-5) * k
    return full


# --- The branchlets ---------------------------------------------------------------------------------------------
TWIG = (.10, .085, .055)
unit = lambda v: np.array(v, float) / np.linalg.norm(v)


def grow(c, rng, *, side=8, reach=.47, rise=.5, thick=.009, color=TWIG, top=.95, curl=.05, forks=3, spray=.17):
    """A branchlet's wood: a wavering stem, side twigs left and right (some toward the eye), each forking into smaller
    ones: it fans out over the whole cell. Returns the twigs as polylines."""
    n = 9; stem = [np.array([.5, -.01, 0.])]; x, zz = .5, 0.
    for i in range(1, n + 1):
        x += (rng.random() - .5) * curl; zz += (rng.random() - .4) * .02; stem.append(np.array([x, top * i / n * .8, zz]))
    for i in range(n):
        c.stem(stem[i], stem[i + 1], thick * (1 - .75 * i / n), thick * (1 - .75 * (i + 1) / n), color)
    twigs = [stem[3:]]

    def twig(p, d, length, w, depth):
        line = [p]
        for j in range(5):
            d = unit(d + [(rng.random() - .5) * .16, -.05 + .1 * rng.random(), 0]); q = line[-1] + d * length / 5
            if not (.03 < q[0] < .97 and .03 < q[1] < .96):
                break
            line.append(q)
        for j in range(len(line) - 1):
            c.stem(line[j], line[j + 1], w * (1 - .15 * j), w * (1 - .15 * (j + 1)), color)
        if len(line) > 1:
            twigs.append(line)
        if depth:
            for k in range(forks):
                t = .3 + .6 * (k + rng.random() * .7) / forks; i = min(len(line) - 1, int(t * 5)); s = 1 if k % 2 else -1; a = s * (.5 + .45 * rng.random())
                e = np.array([d[0] * np.cos(a) - d[1] * np.sin(a), d[0] * np.sin(a) + d[1] * np.cos(a) + .1, d[2] + (rng.random() - .4) * .6]); twig(line[i], unit(e), spray * (.7 + .6 * rng.random()), w * .6, depth - 1)

    for k in range(side):
        t = .13 + .8 * (k + rng.random() * .6) / side; i = min(n - 1, int(t * n)); p = stem[i] + (stem[i + 1] - stem[i]) * (t * n - i); s = 1 if k % 2 else -1
        length = reach * (1 - .5 * abs(t - .4)) * (.8 + .35 * rng.random()); twig(p, unit([s * (.8 + .3 * rng.random()), (rise - .35 + .7 * t) + .4 * rng.random(), (rng.random() - .25) * .9]), length, thick * .55, 1)
    return twigs


def along(line, t):
    i = min(len(line) - 2, int(t * (len(line) - 1))); f = t * (len(line) - 1) - i; return line[i] + (line[i + 1] - line[i]) * f, unit(line[i + 1] - line[i])


def shade(rng, green, spread_=.16, warm=.12):
    k = 1 + (rng.random() - .5) * 2 * spread_; w = (rng.random() - .4) * 2 * warm; return np.array(green) * k * [1 + w, 1, 1 - w]


def bipinnate(seed, leaves, green, fronds):
    c, rng = Canvas(), np.random.default_rng(seed); twigs = grow(c, rng, side=7, reach=.42, forks=3)
    for k in range(fronds):
        t = (k + .5) / fronds; line = twigs[0] if k % 3 == 0 else twigs[1 + k % (len(twigs) - 1)]; p, d = along(line, .15 + .85 * rng.random() if k % 3 else .3 + .7 * t)
        s = 1 if rng.random() < .5 else -1; axis = unit([d[0] * .5 + s * (.35 + .8 * rng.random()), d[1] * .5 + .15 + .6 * rng.random(), (rng.random() - .35) * 1.0])
        face = unit([-(axis[0]) * .3 + (rng.random() - .5) * .7, .55 + .3 * rng.random(), .75 + .4 * rng.random()])
        leaf = leaves[int(rng.integers(len(leaves)))]; room = .115 + .085 * rng.random()
        # Never past the cell's edge.
        for _ in range(12):
            tip = p + axis * room
            if .02 < tip[0] < .98 and tip[1] < .97:
                break
            room *= .92
        c.leaf(leaf, p, axis, face, room, 1.12, .55 + .5 * rng.random(), shade(rng, green, .26), parts=6)
    return c.finish()


def rosettes(seed, leaves, green, size=.09, count=600, side=9, droop=.35, width=1.05, reach=.46, warm=.12, rise=.5, flush=0.):
    """Leaves crowded toward the ends of the twigs."""
    c, rng = Canvas(), np.random.default_rng(seed); twigs = grow(c, rng, side=side, reach=reach, rise=rise)
    for k in range(count):
        line = twigs[int(rng.integers(len(twigs)))]; t = 1 - .8 * rng.random() ** 1.5; p, d = along(line, t); a = rng.random() * 6.283
        out = unit([np.cos(a), .35 * np.sin(a) + .12, np.sin(a) * .9]); axis = unit(d * (.35 + .5 * t) + out * .9 + [0, -droop * rng.random(), 0])
        face = unit([(rng.random() - .5) * .8, .7, .6 + .5 * rng.random()]); L = size * (.7 + .5 * rng.random()); tip = p + axis * L
        if not (.01 < tip[0] < .99 and tip[1] < .985):
            continue
        young = flush * max(0, t - .6) * 2.5 * rng.random(); tint = shade(rng, green, .2, warm) * (1 + young * np.array([.9, .55, .1]))
        c.leaf(leaves[int(rng.integers(len(leaves)))], p, axis, face, L, width, .25 + .4 * rng.random(), tint, parts=2)
    return c.finish()


def hanging(seed, leaves, green, count=430):
    """A eucalypt's sprays: long thin leaves hanging from arching twigs."""
    c, rng = Canvas(), np.random.default_rng(seed); twigs = grow(c, rng, side=8, reach=.46, rise=.55, thick=.007, color=(.16, .10, .06), curl=.09, forks=3)
    for k in range(count):
        line = twigs[int(rng.integers(len(twigs)))]; t = 1 - .92 * rng.random() ** 1.2; p, d = along(line, t)
        axis = unit([d[0] * .55 + (rng.random() - .5) * 1.1, -.25 - .75 * rng.random() + (.5 if rng.random() < .25 else 0), (rng.random() - .35) * .8]); face = unit([rng.random() - .5, .35, 1.])
        L = .085 + .06 * rng.random(); tip = p + axis * L
        if not (.01 < tip[0] < .99 and .01 < tip[1] < .985):
            continue
        c.leaf(leaves[int(rng.integers(len(leaves)))], p, axis, face, L, .92, .2 + .5 * rng.random(), shade(rng, green, .2, .13), parts=2)
    return c.finish()


def blossom(seed, leaves=None, green=None, puffs=64):
    """An ipê in flower: clusters of trumpets, some still opening, at the ends of bare twigs."""
    c, rng = Canvas(), np.random.default_rng(seed); twigs = grow(c, rng, side=9, reach=.44, thick=.009, color=(.13, .115, .095), rise=.45); centres = []
    for k in range(puffs * 6):
        line = twigs[k % len(twigs)]; p, _ = along(line, 1 - .6 * rng.random() ** 1.6); r = .026 + .032 * rng.random()
        if not (r < p[0] < 1 - r and p[1] < 1 - r) or any(np.hypot(*(p - q)[:2]) < (r + s) * .5 for q, s in centres):
            continue
        centres.append((p, r))
        if len(centres) >= puffs:
            break
    for p, r in centres:
        squash = np.array([.8 + .5 * rng.random(), .65 + .4 * rng.random(), 1]); age = .8 + .28 * rng.random()
        for _ in range(26):
            d = unit(rng.normal(size=3) + [0, .25, .6]); tone = age * (.62 + .24 * rng.random()); c.flower(p + d * squash * r * (.5 + .5 * rng.random()), d + rng.normal(size=3) * .35, r * (.36 + .2 * rng.random()), (tone, tone * (.96 + .04 * rng.random()), tone * .95), rng)
    if leaves:
        for k in range(150):
            line = twigs[int(rng.integers(len(twigs)))]; p, d = along(line, rng.random()); axis = unit([rng.random() * 2 - 1, .3 + rng.random(), rng.random() - .6]); c.leaf(leaves[int(rng.integers(len(leaves)))], p - [0, 0, .05], axis, unit([rng.random() - .5, .6, .8]), .07, 1, .4, shade(rng, green), parts=2)
    return c.finish()


def frond(seed, leaves, green, pairs=58):
    """A palm frond across two cells: the rib from the left edge, leaflets raked toward the tip on both sides."""
    c, rng = Canvas(2), np.random.default_rng(seed); rib = lambda t: np.array([.01 + 1.96 * t, .5 + .035 * np.sin(t * 2.6), .10 * np.sin(np.pi * t)])
    for i in range(24):
        c.stem(rib(i / 24), rib((i + 1) / 24), .017 * (1 - .85 * i / 24), .017 * (1 - .85 * (i + 1) / 24), (.21, .24, .08))
    for k in range(pairs * 2):
        t = .1 + .895 * (k // 2 + .5 * (k % 2) * .6 + (rng.random() - .5) * .5) / pairs; s = 1 if k % 2 else -1; p = rib(min(1, t)); rake = 1.12 - .78 * t + (rng.random() - .5) * .22
        L = .47 * (np.sin(np.pi * min(1, .16 + .8 * t)) ** .62) * (.9 + .16 * rng.random()); lift = (rng.random() - .3) * .5
        axis = unit([np.cos(rake), s * np.sin(rake), lift]); room = .485 / max(abs(axis[1]), .2); c.leaf(leaves[int(rng.integers(len(leaves)))], p, axis, unit([(rng.random() - .5) * .5, -s * .35, 1]), min(L, room), .3, 0, shade(rng, green, .2, .16), parts=1)
    return c.finish()


def tile_bark(asset, mean, sat=.8, contrast=1.):
    v = srgb(np.asarray(Image.open(SRC / f'{asset}__Diffuse_1k.jpg').convert('RGB').resize((512, 512), Image.LANCZOS)).astype(np.float32) / 255)
    lum = v @ [.2126, .7152, .0722]
    # The scan's broad patches down to a third (they would show the tile), its ridges kept.
    f = np.fft.fftfreq(512)[:, None] ** 2 + np.fft.fftfreq(512)[None] ** 2; broad = np.fft.ifft2(np.fft.fft2(lum) * np.exp(-f * 512 ** 2 / 18)).real
    v = v / np.maximum(broad[..., None], 1e-3) ** .66; lum = v @ [.2126, .7152, .0722]; v = lum[..., None] + (v - lum[..., None]) * sat; v = v / v.mean((0, 1)).mean()
    return np.clip(np.maximum(v, 0) ** contrast * np.array(mean), 0, 1)


def main():
    if '--baixar' in sys.argv:
        fetch()
    jac = [Leaf('jacaranda_tree', b, p) for b, p in (((160, 15, 1020, 485), (166, 228)), ((0, 325, 445, 720), (4, 507)), ((240, 595, 1024, 1022), (1018, 820)))]
    s = 1024 / 480; box = lambda *b: tuple(int(max(0, min(1024, v * s))) for v in b); at = lambda x, y: (x * s, y * s)
    isl = [Leaf('island_tree_01', box(*b), at(*p)) for b, p in (((4, 8, 74, 250), (28, 245)), ((76, 6, 166, 192), (132, 188)), ((168, 12, 236, 176), (198, 172)), ((244, 18, 316, 176), (285, 172)), ((330, 6, 396, 202), (361, 198)), ((4, 296, 92, 480), (43, 465)), ((100, 274, 176, 480), (150, 478)), ((200, 286, 274, 480), (237, 478)))]
    sea = [Leaf('searsia_lucida', box(*b), at(*p)) for b, p in (((20, 32, 96, 104), (90, 98)), ((104, 32, 164, 84), (158, 38)), ((130, 62, 214, 118), (208, 70)), ((238, 8, 284, 98), (250, 95)), ((10, 94, 86, 190), (80, 184)), ((84, 108, 158, 192), (152, 187)), ((172, 106, 240, 184), (176, 180)))]
    lan = [Leaf('shrub_02', box(*b), at(*p)) for b, p in (((80, 138, 148, 410), (127, 405)), ((248, 153, 300, 408), (275, 403)), ((326, 196, 382, 396), (373, 390)), ((396, 176, 456, 396), (447, 390)), ((340, 12, 376, 200), (370, 195)))]
    shr = [Leaf('shrub_01', box(*b), at(*p)) for b, p in (((208, 4, 330, 240), (298, 238)), ((94, 194, 230, 390), (175, 385)), ((338, 184, 448, 370), (393, 368)), ((354, 58, 426, 168), (395, 163)))]
    cells = [bipinnate(11, jac, (.80, .92, .62), fronds=165), bipinnate(23, jac, (.72, .90, .62), fronds=185),
             rosettes(31, isl, (.95, 1.18, .95), size=.1, count=900, side=10, flush=.35), rosettes(43, sea, (.62, .78, .50), size=.062, count=1900, side=12, droop=.2),
             hanging(51, lan, (.86, 1.0, .80), count=680), hanging(67, lan, (.80, .98, .84), count=740),
             blossom(71, puffs=96), blossom(83, isl, (.95, 1.2, .9), puffs=70),
             rosettes(91, shr, (.62, .74, .60), size=.085, count=850, side=11), rosettes(97, isl + shr[2:], (.95, 1.12, .8), size=.075, count=1300, side=12, rise=.7),
             frond(101, lan, (.78, 1.02, .55))]
    W, H = 4 * CELL, 3 * CELL; rgb = np.zeros((H, W, 3)); a = np.zeros((H, W)); nor = np.zeros((H, W, 3)); op = np.ones((H, W)); x = y = 0; means = []
    for k, (c, al, n, o) in enumerate(cells):
        w = c.shape[1]
        # Nothing on the cell's rim: a smaller mipmap would show the neighbour's leaves along the card's edge.
        fade = np.ones(al.shape); m = 3; fade[:m] = 0; fade[:, :m] = 0; fade[:, -m:] = 0; al = al * fade if k < 10 else al
        win = (slice(y, y + CELL), slice(x, x + w)); rgb[win] = c; a[win] = al; nor[win] = n; op[win] = o
        lit = (c * (al * (.45 + .55 * o))[..., None]).sum((0, 1)) / al.sum(); means.append([round(float(v), 4) for v in lit] + [round(float(al.mean()), 3)]); x += w
        if x >= W:
            x, y = 0, y + CELL
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.dstack([encode(rgb), np.clip(a, 0, 1)]) * 255 + .5).astype(np.uint8), 'RGBA').save(OUT / 'folhagem_v1.webp', quality=82, alpha_quality=80, exact=True, method=6)
    small = np.dstack([nor[..., 0] * .5 + .5, nor[..., 1] * .5 + .5, op]); small = (small[::2, ::2] + small[1::2, ::2] + small[::2, 1::2] + small[1::2, 1::2]) / 4
    Image.fromarray((np.clip(small, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / 'folhagem_nor_v1.webp', quality=84, method=6)
    bark = np.concatenate([tile_bark('bark_brown_02', (.125, .108, .085), .55), tile_bark('japanese_zelkova_bark', (.24, .205, .16), .75), tile_bark('palm_tree_bark', (.20, .185, .16), .5)], 1)
    Image.fromarray((encode(bark) * 255 + .5).astype(np.uint8)).save(OUT / 'casca_v1.jpg', quality=84, subsampling=0, optimize=True)
    print('CELL_MEAN', json.dumps(means))
    for f in ('folhagem_v1.webp', 'folhagem_nor_v1.webp', 'casca_v1.jpg'):
        print(f, (OUT / f).stat().st_size // 1024, 'KB')


main()
