"""The ground's photographic textures, packed for the game's shaders (track-surface.js, landscape.js).

Sources, all CC0 1.0 (public domain), downloaded beforehand into the folder given (not kept in the repository):
  asphalt_04/{asphalt_04_Diffuse_2k,asphalt_04_nor_gl_2k}.jpg                    https://polyhaven.com/a/asphalt_04
  dry_ground_rocks/dry_ground_rocks_{Diffuse,nor_gl,Displacement}_1k.jpg         https://polyhaven.com/a/dry_ground_rocks
  withered_grass/withered_grass_{Diffuse,nor_gl,Displacement}_1k.jpg             https://polyhaven.com/a/withered_grass
  Grass004_1K/Grass004_1K-JPG_{Color,NormalGL,Displacement}.jpg                  https://ambientcg.com/view?id=Grass004
Usage: python scripts/gerar_chao.py <sources_dir> [out_dir]    (numpy + Pillow; deterministic)

Every map holds its material's detail only, round a known mean: the game gives each place its colour (the circuit's
grass, earth and asphalt, the aerial photograph), so one set of files serves every circuit, and the broad stains that
make a tile recognisable are taken out here (divided by the local mean).
- asfalto_v4.jpg   1024 x 1024, 2.02 m a tile: R the aggregate's albedo over its mean, as sqrt(ratio/4) (.5 = the mean);
                   G, B the normal's x and y. 4:4:4, the three channels are unrelated.
- chao_cor_v1.webp 1024 x 3072: three square layers, one under the other (soil, dry grass, green grass), sRGB, each
                   channel's mean at linear .18.
- chao_relevo_v1.jpg 512 x 1536: the same layers: R, G the normal's x and y, B the height (.5 the mean). 4:4:4.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[1] / 'teste/assets/texturas'
LUMA = np.array([.2126, .7152, .0722])


def load(name):
    return np.asarray(Image.open(SRC / name).convert('RGB'), np.float64) / 255


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def blur(a, sigma):
    """Gaussian blur on the torus (the tiles wrap)."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None, :]
    k = np.exp(-2 * (np.pi * sigma) ** 2 * (fy * fy + fx * fx))
    if a.ndim == 2:
        return np.fft.ifft2(np.fft.fft2(a) * k).real
    return np.stack([np.fft.ifft2(np.fft.fft2(a[..., c]) * k).real for c in range(a.shape[2])], -1)


def shrink(a, size):
    return np.stack([np.asarray(Image.fromarray(a[..., c].astype(np.float32), 'F').resize((size, size), Image.BOX), np.float64) for c in range(a.shape[2])], -1)


def wrap(a, border):
    """A crop made to tile: across a band at its edges the crop fades into itself shifted by half a tile. The weights
    keep the variance (these are noise-like fields round a zero mean), so the band shows no flat, blurred frame."""
    n = a.shape[0]
    t = np.clip(np.minimum(np.arange(n), n - 1 - np.arange(n)) / border, 0, 1)
    t = t * t * (3 - 2 * t)
    w = np.minimum(t[:, None], t[None, :])[..., None]
    other = np.roll(a, (n // 2, n // 2), (0, 1))
    return (a * w + other * (1 - w)) / np.sqrt(w * w + (1 - w) ** 2)


def normals(name):
    n = load(name) * 2 - 1
    return n[..., :2]


def asphalt():
    crop = (slice(560, 1584), slice(180, 1204))     # clean of the scan's pale patches and of its cracks
    lum = linear(load('asphalt_04/asphalt_04_Diffuse_2k.jpg')) @ LUMA
    lum = lum / blur(lum, 70)                        # nothing broader than some 30 cm stays: it would mark the tile
    ratio = np.log(np.maximum(lum[crop], .05))
    nrm = normals('asphalt_04/asphalt_04_nor_gl_2k.jpg')
    nrm = (nrm - blur(nrm, 40))[crop]
    packed = wrap(np.dstack([ratio - ratio.mean(), nrm - nrm.mean((0, 1))]), 180)
    ratio = np.exp(packed[..., 0] * 1.0)
    ratio /= ratio.mean()
    print('asfalto: desvio do albedo %.3f, relevo %.3f' % (ratio.std(), np.hypot(packed[..., 1], packed[..., 2]).std()))
    out = np.dstack([np.sqrt(np.clip(ratio / 4, 0, 1)), packed[..., 1] * .5 + .5, packed[..., 2] * .5 + .5])
    Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / 'asfalto_v4.jpg', quality=84, subsampling=0, optimize=True)


# name, colour, normal, height; flatten: the wavelength (pixels of 1024) above which the layer keeps only `keep` of its
# own variation; sat: how much of its own hue shifts stay; contrast: of its light and dark.
LAYERS = (
    ('terra', 'dry_ground_rocks/dry_ground_rocks_Diffuse_1k.jpg', 'dry_ground_rocks/dry_ground_rocks_nor_gl_1k.jpg', 'dry_ground_rocks/dry_ground_rocks_Displacement_1k.jpg', dict(flatten=60, keep=.25, sat=.8, contrast=1.0)),
    ('seca', 'withered_grass/withered_grass_Diffuse_1k.jpg', 'withered_grass/withered_grass_nor_gl_1k.jpg', 'withered_grass/withered_grass_Displacement_1k.jpg', dict(flatten=40, keep=.2, sat=1.0, contrast=1.15)),
    ('verde', 'Grass004_1K/Grass004_1K-JPG_Color.jpg', 'Grass004_1K/Grass004_1K-JPG_NormalGL.jpg', 'Grass004_1K/Grass004_1K-JPG_Displacement.jpg', dict(flatten=40, keep=.2, sat=.75, contrast=.95)),
)


def ground():
    colours, reliefs = [], []
    for name, colour, normal, height, o in LAYERS:
        c = linear(load(colour))
        low = blur(c, o['flatten'])
        mean = c.mean((0, 1))
        c = c / np.maximum(low, 1e-3) * (mean + (low - mean) * o['keep'])
        c = np.maximum(c, 1e-4) / c.mean((0, 1))
        grey = (c @ LUMA)[..., None]
        c = np.power(np.maximum(grey, 1e-3), o['contrast']) * np.power(np.maximum(c / np.maximum(grey, 1e-3), 1e-3), o['sat'])
        c = c / c.mean((0, 1)) * .18
        colours.append(srgb(c))
        n = normals(normal)
        n -= n.mean((0, 1))
        h = load(height)[..., 0]
        h = h - blur(h, o['flatten'])
        h = h / (h.std() * 5) + .5
        reliefs.append(shrink(np.dstack([n * .5 + .5, h]), 512))
        print('%s: desvio da cor %s, relevo %.3f' % (name, (c / .18).std((0, 1)).round(3), np.hypot(n[..., 0], n[..., 1]).std()))
    Image.fromarray((np.clip(np.concatenate(colours), 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / 'chao_cor_v1.webp', quality=78, method=6)
    Image.fromarray((np.clip(np.concatenate(reliefs), 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / 'chao_relevo_v1.jpg', quality=82, subsampling=0, optimize=True)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    asphalt()
    ground()
    for f in ('asfalto_v4.jpg', 'chao_cor_v1.webp', 'chao_relevo_v1.jpg'):
        print(f, round((OUT / f).stat().st_size / 1024), 'KB')
