"""The race's photographic skies (teste/sky.js): the upper half of five Poly Haven "puresky" HDRIs (CC0), as JPEGs.

Usage: gerar_ceus.py <folder of the .hdr files, 4k; missing ones are downloaded there> [only this sky]
Writes teste/assets/ceu/<sky>_4k.jpg (4096 x 1024) and <sky>_2k.jpg (2048 x 512, phones and Baixo) and prints, for
weather.js SKIES, what the game needs to know of each: the light its white stands for, its horizon and a fit of its
clear air. Deterministic: numpy and Pillow, the same bytes for the same input.

What each picture is: longitude across, the sun (the moon) in the middle column; height up, 0 at the horizon to 90
degrees at the top row. The photo's sun is brought to the game's own height (weather.js sun.direction) by a power law
on the height, so the glow in the clouds stands round the disc the shader draws; the disc itself and its glare are cut
(everything over `knee` eases into `top`). The bytes are the sRGB curve of light/top: the browser's sRGB textures decode
it in hardware. The low band is evened round the compass (`level`): the fog has one colour all round, and a far hill
came out paler than the sky behind it on the side away from the sun.
"""
import io, sys, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'teste' / 'assets' / 'ceu'
LUMA = np.array([.2126, .7152, .0722], np.float32)
H = 1024
# file, the photo's sun height, ours; the light's scale; gamma of the light round `pivot` (under 1 the deep blue comes
# up, the clouds stay); saturation; azure: how far a violet blue turns to azure (deep skies come out of the camera
# purple); warm: (r, g, b) at the horizon, gone by 40 degrees up; tint: all over; core: degrees round
# the sun where the picture loses its colour, whole inside the first, none past the second; quality: the JPEG's at each size.
SKIES = {
    'dia_cumulos': dict(file='kloofendal_48d_partly_cloudy_puresky', photo=48, ours=45, scale=1.45, gamma=.80, pivot=1.1, sat=.92, azure=.42, tint=(.985, 1, 1.0), knee=1.15, top=2.0, level=.8, core=(4, 9), quality=(88, 86)),
    'dia_nuvens': dict(file='sunflowers_puresky', photo=43.07, ours=45, scale=1.35, gamma=.88, pivot=1.1, sat=1.45, azure=.15, tint=(.985, .97, 1.11), knee=1.1, top=1.9, level=.8, core=(5, 10), quality=(85, 84)),
    'tarde': dict(file='kloppenheim_06_puresky', photo=4.7, ours=7, scale=.40, gamma=1.06, pivot=.8, sat=1.12, azure=.1, tint=(1.06, .97, .97), warm=(1.22, .97, .84), knee=1.0, top=2.2, level=.35, quality=(88, 86)),
    'encoberto': dict(file='overcast_soil_puresky', photo=34.6, ours=40, scale=.42, gamma=1.0, pivot=1, sat=.3, azure=0, tint=(.985, 1, 1.03), knee=.95, top=1.4, level=.6, quality=(86, 85)),
    'noite': dict(file='kloppenheim_07_puresky', photo=38.1, ours=38, scale=.12, gamma=1.12, pivot=.05, sat=1.25, azure=.1, tint=(1, 1, 1.06), warm=(1.5, 1.0, .62), knee=.10, top=.22, level=.4, quality=(89, 87)),
}


def fetch(folder, name):
    path = folder / f'{name}_4k.hdr'
    if not path.exists():
        request = urllib.request.Request(f'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/{name}_4k.hdr', headers={'User-Agent': 'visual-assets-fetch/1.0'})
        path.write_bytes(urllib.request.urlopen(request, timeout=300).read())
    return path


def read_hdr(path, rows):
    """The first rows of a Radiance .hdr (new run-length scanlines), linear light."""
    b = path.read_bytes(); p = b.index(b'\n\n') + 2; q = b.index(b'\n', p); size = b[p:q].split(); w = int(size[3]); p = q + 1
    out = np.zeros((rows, w, 3), np.float32)
    for y in range(rows):
        if b[p] != 2 or b[p + 1] != 2 or (b[p + 2] << 8 | b[p + 3]) != w:
            raise ValueError(f'{path.name}: not a run-length scanline')
        p += 4; line = np.empty((4, w), np.uint8)
        for c in range(4):
            row = bytearray()
            while len(row) < w:
                n = b[p]
                if n > 128:
                    row += b[p + 1:p + 2] * (n - 128); p += 2
                else:
                    row += b[p + 1:p + 1 + n]; p += 1 + n
            line[c] = np.frombuffer(bytes(row), np.uint8)
        scale = np.ldexp(1.0, line[3].astype(np.int32) - 136).astype(np.float32); scale[line[3] == 0] = 0
        out[y] = (line[:3] * scale).T
    return out


def around(values, sigma):
    """A blur round the compass (a row of columns), sigma in columns."""
    n = len(values); f = np.fft.fft(values); k = np.fft.fftfreq(n)
    return np.real(np.fft.ifft(f * np.exp(-2 * (np.pi * k * sigma) ** 2)))


def srgb(c):
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)


def height(n=H):
    return 90 - (np.arange(n) + .5) / n * 90


def develop(light, s):
    w = light.shape[1]; luma = light @ LUMA
    coarse = luma.reshape(H // 4, 4, w // 4, 4).mean((1, 3)); column = int((coarse.max(0).argmax() + .5) * 4)
    light = np.roll(light, w // 2 - column, 1)
    # Our height e reads the photo's 90*(e/90)^g: the photo's sun lands on ours, the horizon and the zenith stay.
    g = np.log(s['photo'] / 90) / np.log(s['ours'] / 90); e = height()
    y = np.clip((90 - 90 * (e / 90) ** g) / 90 * H - .5, 0, H - 1.001); i = y.astype(int); f = (y - i)[:, None, None].astype(np.float32)
    light = light[i] * (1 - f) + light[i + 1] * f
    light *= s['scale'] * np.array(s['tint'], np.float32)
    if s['azure']:
        blue = np.clip((light[..., 2] - np.maximum(light[..., 0], light[..., 1])) / np.maximum(light[..., 2], 1e-5), 0, 1)
        light[..., 1] += s['azure'] * blue * (light[..., 2] - light[..., 1])
    # The sun's core: the camera's burnt disc and its starburst (a ring of odd colour once cut) turn to a warm white.
    a = np.radians((np.arange(w) + .5) / w * 360 - 180); se, r = np.radians(s['ours']), np.radians(e)[:, None]
    apart = np.degrees(np.arccos(np.clip(np.sin(r) * np.sin(se) + np.cos(r) * np.cos(se) * np.cos(a)[None, :], -1, 1)))
    if s.get('core'):
        inner, outer = s['core']; t = np.clip((outer - apart) / (outer - inner), 0, 1)[..., None]; t = t * t * (3 - 2 * t)
        light = (light * (1 - t) + (light @ LUMA)[..., None] * np.array([1.02, 1, .965]) * t).astype(np.float32)
    if 'warm' in s:
        t = np.clip(1 - e / 40, 0, 1)[:, None, None] ** 1.5; light *= (1 + (np.array(s['warm'], np.float32) - 1) * t).astype(np.float32)
    l = np.maximum(light @ LUMA, 1e-5)[..., None]; light *= (l / s['pivot']) ** (s['gamma'] - 1)
    l = (light @ LUMA)[..., None]; light = np.maximum(l + (light - l) * s['sat'], 0)
    low = around((np.minimum(light @ LUMA, s['top'])[e < 5]).mean(0), w / 16); share = (np.clip(1 - e / 22, 0, 1) ** 1.5 * s['level'])[:, None]
    light *= ((low.mean() / low)[None, :] ** share)[..., None].astype(np.float32)
    peak = light.max(-1, keepdims=True); knee, top = s['knee'], s['top']
    return light * np.where(peak > knee, knee + (top - knee) * (1 - np.exp(-(peak - knee) / (top - knee))), peak) / np.maximum(peak, 1e-6)


def clear_air(light, sun):
    """The gradient behind the clouds, least squares on the darker third of each height: the shader's own terms (horizon,
    zenith by h^k, the glow round the sun), which the drifting clouds are measured against (sky.js clearAir)."""
    small = light.reshape(H // 16, 16, light.shape[1] // 16, 16, 3).mean((1, 3)); n, m = small.shape[:2]
    e = np.radians(height(n)); a = (np.arange(m) + .5) / m * 2 * np.pi - np.pi; se = np.radians(sun)
    mu = np.sin(e)[:, None] * np.sin(se) + np.cos(e)[:, None] * np.cos(se) * np.cos(a)[None, :]
    toward = np.maximum(mu, 0) ** 6 * .14 + .45 * .014 / np.maximum(1 - .94 * mu, .065) ** 1.35
    l = small @ LUMA; keep = l <= np.percentile(l - 1.2 * toward, 35, axis=1)[:, None] + 1.2 * toward
    best = None
    for k in (.3, .35, .4, .45, .5, .55, .6, .7):
        p = np.broadcast_to((np.sin(e) ** k)[:, None], l.shape); weight = np.broadcast_to(np.sqrt(np.cos(e))[:, None], l.shape)[keep]
        A = np.stack([(1 - p)[keep], p[keep], toward[keep]], 1) * weight[:, None]; b = small[keep] * weight[:, None]
        x, *_ = np.linalg.lstsq(A, b, rcond=None); x = np.maximum(x, .0005); error = np.abs(A @ x - b).mean()
        if best is None or error < best[0]:
            best = (error, k, x)
    return best


def main():
    folder = Path(sys.argv[1]); only = sys.argv[2] if len(sys.argv) > 2 else None; OUT.mkdir(parents=True, exist_ok=True); total = 0
    for name, s in SKIES.items():
        if only and name != only:
            continue
        light = develop(read_hdr(fetch(folder, s['file']), H), s); e = height(); w = light.shape[1]
        byte = np.clip(srgb(np.clip(light / s['top'], 0, 1)) * 255 + .5, 0, 255).astype(np.uint8)
        half = light.reshape(H // 2, 2, w // 2, 2, 3).mean((1, 3)); small = np.clip(srgb(np.clip(half / s['top'], 0, 1)) * 255 + .5, 0, 255).astype(np.uint8)
        sizes = []
        for pixels, label, quality in ((byte, '4k', s['quality'][0]), (small, '2k', s['quality'][1])):
            data = io.BytesIO(); Image.fromarray(pixels).save(data, 'JPEG', quality=quality, optimize=True, progressive=True, subsampling='4:2:0')
            (OUT / f'{name}_{label}.jpg').write_bytes(data.getvalue()); sizes.append(len(data.getvalue()))
        total += sum(sizes)
        low = light[e < 3].mean(0); mid = w // 2; error, k, fit = clear_air(light, s['ours'])
        r = lambda v: '[' + ','.join(f'{x:.3f}'.lstrip('0') if x >= .1 else f'{x:.4f}'.lstrip('0') for x in v) + ']'
        # cos-weighted mean over the dome: the light a flat ground takes from this sky (times pi).
        cosine = np.sin(np.radians(e)) * np.cos(np.radians(e)); ground = (light.mean(1) * cosine[:, None]).sum(0) / cosine.sum()
        print(f"{name}: {sizes[0] / 1024:.0f} + {sizes[1] / 1024:.0f} KB  scale:{s['top']},horizon:{r(low.mean(0))},sunward:{r(low[mid - w // 24:mid + w // 24].mean(0))},"
              f"air:{{horizon:{r(fit[0])},zenith:{r(fit[1])},glow:{r(fit[2])},power:{k}}}  ground {r(ground)} erro {error:.4f}")
    print(f'total {total / 1024:.0f} KB')


if __name__ == '__main__':
    main()
