"""The cast concrete of walls, stands and garages (landscape.js structureMaterial): teste/assets/texturas/concreto_parede_v1.jpg.

Usage: gerar_concreto_parede.py <folder with Diffuse.jpg and Rough.jpg of Poly Haven's concrete_wall_009, 1k JPG (CC0)>
A grey detail map, not a colour: .5 is the wall's own tone (the shader multiplies by twice the texel, read as linear), so the
material's colour decides the grey of each circuit's concrete. The scan's broad light and shade is taken out (it tiled every
1.8 m in plain sight; the shader paints its own panels, streaks and stains by world position) and its pores and form marks
raised. The scan is one cast slab, chipped and black round its rim and crossed by two form joints: laid as a tile they drew
a second set of joints beside the wall's own and, in the shader's turned reading, the same diagonal line over and over. They
are healed with the slab's own plain parts, so the tile wraps and no line is left in it.
Deterministic. Run with apps/venv_apps (Pillow, numpy)."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

SOURCE = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[1] / 'teste' / 'assets' / 'texturas' / 'concreto_parede_v1.jpg'
# What is healed, in order (texels): the first and last row and column, over how many the patch fades out round them, and
# how far off (rows, columns) it is taken from. The curls of tape and the rust drips, cast twice in the slab, that the
# eye finds again in every tile; the two form joints; then the rim, across the tile's border, its top and bottom and its sides.
PATCHES = [
    (134, 258, 172, 332, 14, 300, 0), (770, 868, 196, 332, 12, 0, 340), (22, 56, 446, 488, 12, 60, 90),
    (198, 230, 350, 366, 8, 230, 60), (832, 862, 350, 366, 8, -110, 60),
    (332, 350, 0, 1023, 12, 100, 0), (673, 691, 0, 1023, 12, -120, 0),
    (-22, 21, 0, 1023, 24, 760, 0), (0, 1023, -48, 47, 34, 410, 343),
]


def blur(a, sigma):
    """Gaussian blur that wraps round the tile (by FFT)."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None, :]
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))))


def cover(size, first, last, fade):
    """Along one side of the tile: 1 from first to last (round the border when they pass it), easing to 0 over fade."""
    middle, half = (first + last) / 2, (last - first) / 2
    if last - first >= size - 1:
        return np.ones(size)
    away = np.abs((np.arange(size) - middle + size / 2) % size - size / 2) - half
    t = np.clip(1 - away / fade, 0, 1)
    return t * t * (3 - 2 * t)


srgb = np.asarray(Image.open(SOURCE / 'Diffuse.jpg').convert('RGB'), dtype=np.float64) / 255
linear = np.where(srgb <= .04045, srgb / 12.92, ((srgb + .055) / 1.055) ** 2.4) @ [.2126, .7152, .0722]
rough = np.asarray(Image.open(SOURCE / 'Rough.jpg').convert('L'), dtype=np.float64) / 255
h, w = linear.shape
masks = [cover(h, r0, r1, f)[:, None] * cover(w, c0, c1, f)[None, :] for r0, r1, c0, c1, f, _, _ in PATCHES]
# The broad light and the mean gloss, read off the sound concrete only.
sound = np.prod([1 - m for m in masks], axis=0) + 1e-4
detail = linear / (blur(linear * sound, 90) / blur(sound, 90))
gloss = rough / (blur(rough * sound, 40) / blur(sound, 40))
# The pores and scratches the light catches: the roughness scan holds them sharper than the colour.
detail = (detail - 1) * 1.3 - (gloss - 1) * .22
for m, (*_, dy, dx) in zip(masks, PATCHES):
    # As contrasty where the two cross as elsewhere.
    detail = (detail * (1 - m) + np.roll(detail, (-dy, -dx), (0, 1)) * m) / np.sqrt(m ** 2 + (1 - m) ** 2)
detail += 1 - detail.mean()
Image.fromarray((np.clip(detail * .5, 0, 1) * 255).round().astype(np.uint8), 'L').save(OUT, quality=85, optimize=True, progressive=True)
print(OUT.name, OUT.stat().st_size, 'mean', round(float(detail.mean()), 3), 'std', round(float(detail.std()), 3))
