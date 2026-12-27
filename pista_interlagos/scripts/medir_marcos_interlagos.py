"""Interlagos' landmarks measured in the city's 2017 laser survey, for teste/interlagos-marks-data.js:
- the retaining wall between the Laranjinha's run-off and the pit entry (the mural "Nós Somos São Paulo", Eduardo Kobra,
  29/10/2026: 225 m by 8.17 m): its line, the ground at its foot and at its top, as measured (WALL) and smoothed (WALL_LINE);
- the footbridge over the main straight's end (OpenStreetMap ways 189535484 and its stairs): deck and guard heights;
- Sabesp's water tower and its five tanks beside the climb out of Junção (OpenStreetMap 138542322 to 138542327).

Usage: medir_marcos_interlagos.py [folder with dados/lidar_solo_2017.npz and lidar_edificios_2017.npz]
Lengths in the game's local metres (x east, y north, z up from 720 m), at the track's own scale (meta.horizontal_scale_to_fia_length).
"""
import json, sys
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parents[1]
D = Path(sys.argv[1]) if len(sys.argv) > 1 else R / 'dados'
data = json.loads((R / 'dados/pista.json').read_text(encoding='utf-8')); K = data['meta']['horizontal_scale_to_fia_length']; O = np.array([327050, 7377625, 720.])
def local(a):
    a = np.array(a, float) - O; a[:, :2] *= K; return a
G = local(np.load(D / 'lidar_solo_2017.npz')['xyz']); B = local(np.load(D / 'lidar_edificios_2017.npz')['xyz'])
r1 = lambda v, n=2: round(float(v), n)

# --- The wall: across the pit lane's entry, on its right, where the ground drops.
pit = data['pit']; c = {n: i for i, n in enumerate(pit['columns'])}; P = np.array([[p[c['s']], p[c['x']], p[c['y']], p[c['tx']], p[c['ty']]] for p in pit['samples']])
near = G[(G[:, 0] > -470) & (G[:, 0] < -290) & (G[:, 1] > 10) & (G[:, 1] < 330)]; wall = []
for s in np.arange(56, 292, 4.):
    x, y, tx, ty = (np.interp(s, P[:, 0], P[:, k]) for k in (1, 2, 3, 4)); h = np.hypot(tx, ty); tx, ty = tx / h, ty / h; nx, ny = ty, -tx
    d = near[:, :2] - [x, y]; al, ac = d @ [tx, ty], d @ [nx, ny]
    # (the lane turns left by the wall: the right side is the lower one)
    if np.median(near[(abs(al) < 2) & (ac > 18) & (ac < 24), 2]) > 51: nx, ny = -nx, -ny; ac = -ac
    w = (abs(al) < 2.2) & (ac > 0) & (ac < 26); a, z = ac[w], near[w, 2]; bins = np.arange(0, 26, .5); H = np.array([np.median(z[(a >= b) & (a < b + .5)]) if ((a >= b) & (a < b + .5)).any() else np.nan for b in bins])
    # (median of an empty strip is skipped)
    ok = ~np.isnan(H); b, H = bins[ok] + .25, H[ok]
    drop = [(H[i] - H[i + 1], (b[i] + b[i + 1]) / 2, H[i], H[i + 1]) for i in range(len(b) - 1)]; g = max(drop)
    top = np.median(H[(b < g[1]) & (b > g[1] - 3)]); foot = np.median(H[(b > g[1]) & (b < g[1] + 1.6)]); floor = np.median(H[(b > g[1] + 5) & (b < g[1] + 9)]) if ((b > g[1] + 5) & (b < g[1] + 9)).any() else foot
    wall.append([s, x + nx * g[1], y + ny * g[1], top, foot, floor, g[1], g[0]])
W = np.array(wall)
print('parede: s da faixa, x, y, alto, pe, fundo, afastamento, degrau'); print('\n'.join(' '.join(f'{v:8.2f}' for v in w) for w in W[::3]))

# --- The same wall as one smooth line for the mural (teste/pit-lane.js muralPlan), from its south end, where the ground in front
# comes up to its top, to its north end: the step found again every 2 m within 1.7 m of the line above (the survey sees it as
# the vertical wall it is, 8.0 to 8.3 m high over the south half), outliers out, smoothed on each side of its one corner.
guide = np.array([[-375.6, 40.], [-375.8, 50.], *[[x, y] for y, x in sorted((v[2], v[1]) for v in wall if 56 < v[2] < 262)], [-409.4, 266.], [-408.9, 280.], [-407.9, 291.]])
ys = np.arange(42, 291, 2.); found = []
for y in ys:
    q = near[abs(near[:, 1] - y) < 1.4]; x0 = np.interp(y, guide[:, 1], guide[:, 0]); best = (0, x0)
    for x in np.arange(x0 - 1.7, x0 + 1.7, .1):
        a, b_ = q[(q[:, 0] > x - 1.5) & (q[:, 0] <= x), 2], q[(q[:, 0] > x) & (q[:, 0] < x + 1.5), 2]
        if len(a) > 2 and len(b_) > 2:
            # (as clean a step as it can be: the west side whole above, the east side whole below)
            step = np.percentile(a, 20) - np.percentile(b_, 80)
            if step > best[0]: best = (step, x)
    found.append(best[1] if best[0] > .4 else np.nan)
found = np.array(found); CORNER = 101.
def smooth_line(y, x, lam):
    w = np.isfinite(x).astype(float); x0 = np.where(w > 0, x, 0); D2 = np.diff(np.eye(len(y)), 2, axis=0)
    for _ in range(12):
        z = np.linalg.solve(np.diag(w) + lam * D2.T @ D2, w * x0); r = np.where(np.isfinite(x), x - z, 9); w = np.where(np.isfinite(x), 1 / (1 + (r / .25) ** 2), 0)
    return z
south = ys <= CORNER; mx = np.r_[smooth_line(ys[south], found[south], 200), smooth_line(ys[~south], found[~south], 60)]
line = np.c_[mx, ys]; top, foot = [], []
for i, (x, y) in enumerate(line):
    t = line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]; t /= np.hypot(*t); e = np.array([t[1], -t[0]]); q = near[:, :2] - [x, y]; al, ac = q @ t, q @ e; m = abs(al) < 2.5
    up, low = near[m & (ac < -.5) & (ac > -3), 2], near[m & (ac > .5) & (ac < 2), 2]; top.append(np.median(up) if len(up) else np.nan); foot.append(np.median(low) if len(low) else np.nan)
def level(v, lam):
    v = np.array(v); ok = np.isfinite(v); v = np.interp(ys, ys[ok], v[ok]); D2 = np.diff(np.eye(len(v)), 2, axis=0); return np.linalg.solve(np.eye(len(v)) + lam * D2.T @ D2, v)
top, foot = level(top, 60), level(foot, 4); mural = np.c_[line, top, foot]
print('muro: comprimento', round(np.hypot(*np.diff(line, axis=0).T).sum(), 1)); print('\n'.join(' '.join(f'{v:8.2f}' for v in m) + f' {m[2]-m[3]:6.2f}' for m in mural[::4]))

# --- The footbridge: along its axis from the west (stands) end.
a, b = local([[326727.4, 7377280.1, 720], [326789., 7377296.8, 720]])[:, :2]; u = (b - a) / np.linalg.norm(b - a); n = np.array([-u[1], u[0]]); q = B[:, :2] - a; s, t = q @ u, q @ n; w = (s > -16) & (s < 82) & (abs(t) < 6); Q = np.c_[s[w], t[w], B[w, 2]]
deck = []
for x in np.arange(4, 60, 4.):
    e = Q[(Q[:, 0] >= x) & (Q[:, 0] < x + 4) & (Q[:, 1] > -2.2) & (Q[:, 1] < 1.6)]; e = e[e[:, 2] > 64]
    if len(e) > 20: deck.append([x + 2, *np.percentile(e[:, 2], [30, 98]), *np.percentile(e[:, 1], [2, 98])])
print('passarela origem', a.round(2), 'eixo', u.round(4)); print('\n'.join(' '.join(f'{v:7.2f}' for v in d) for d in deck))

# --- The tower: a circle through its rim, and its tanks.
T = local([[326563.7, 7378205.9, 720]])[0, :2]; e = B[(np.hypot(*(B[:, :2] - T).T) < 16) & (B[:, 2] > 98)]; ctr = e[:, :2].mean(0)
for _ in range(30):
    r = np.hypot(*(e[:, :2] - ctr).T); ang = np.arctan2(*(e[:, :2] - ctr).T[::-1]); rim = [e[(ang >= q0) & (ang < q0 + .2)][:, :2][np.argsort(r[(ang >= q0) & (ang < q0 + .2)])[-6:]].mean(0) for q0 in np.arange(-np.pi, np.pi, .2) if ((ang >= q0) & (ang < q0 + .2)).sum() > 12]
    rim = np.array(rim); A = np.c_[2 * rim, np.ones(len(rim))]; sol = np.linalg.lstsq(A, (rim ** 2).sum(1), rcond=None)[0]; ctr = sol[:2]
R0 = np.sqrt(sol[2] + (ctr ** 2).sum()); r = np.hypot(*(e[:, :2] - ctr).T); print('torre centro', ctr.round(2), 'raio', R0.round(2), 'setores', len(rim))
print('cuba: raio -> altura', [(x, r1(np.median(e[(r >= x) & (r < x + 1), 2]))) for x in range(0, 11) if ((r >= x) & (r < x + 1)).any()], 'mastro', r1(B[np.hypot(*(B[:, :2] - ctr).T) < 3][:, 2].max()))
g = G[np.hypot(*(G[:, :2] - ctr).T) < 12]; print('chao da torre', r1(np.median(g[:, 2])) if len(g) else None)
tanks = []
for x, y, rad in ((326596.3, 7378246., 17), (326588.1, 7378212.2, 17), (326604.6, 7378354., 24), (326556.1, 7378336.9, 24), (326598.1, 7378293.9, 24)):
    p = local([[x, y, 720]])[0, :2]; m = np.hypot(*(B[:, :2] - p).T); m2 = np.hypot(*(G[:, :2] - p).T)
    tanks.append([r1(p[0]), r1(p[1]), rad - .5, r1(np.median(G[(m2 > rad + 1) & (m2 < rad + 5), 2])), r1(np.median(B[m < rad * .8, 2]))]); print('tanque', tanks[-1])

# --- What the game reads.
w = W[(W[:, 0] >= 56) & (W[:, 0] <= 272)]
out = f'''// Written by scripts/medir_marcos_interlagos.py from the city's 2017 laser survey: Interlagos' landmarks, in the game's local
// metres (x east, y north, z up). The wall runs south from the pit entry, its face to the east, over the Laranjinha's
// run-off: [x, y, top of the ground above it, ground at its foot, the run-off's level].
export const WALL=Object.freeze({json.dumps([[r1(v) for v in p[1:6]] for p in w], separators=(',', ':'))});
// The same wall as one smooth line, from its south end to its north end, every 2 m of northing: [x, y, the ground above it, the ground at its foot].
export const WALL_LINE=Object.freeze({json.dumps([[r1(v) for v in m] for m in mural], separators=(',', ':'))});
// The footbridge: the west end of its axis and its direction; deck: [metres along, deck z, top of its guard z]; its width across.
export const BRIDGE=Object.freeze({{x:{r1(a[0])},y:{r1(a[1])},ux:{r1(u[0], 5)},uy:{r1(u[1], 5)},width:3.2,across:-.27,deck:{json.dumps([[r1(v) for v in d[:3]] for d in deck], separators=(',', ':'))}}});
// The water tower: middle, radius of its bowl's rim, the ground, the rim, the crown and the mast's tip; its tanks: [x, y, radius, ground, roof].
export const TOWER=Object.freeze({{x:{r1(ctr[0])},y:{r1(ctr[1])},r:{r1(R0)},ground:{r1(np.median(g[:, 2]))},rim:{r1(np.median(e[r > 9, 2]))},crown:{r1(np.median(e[r < 1.8, 2]))},mast:{r1(B[np.hypot(*(B[:, :2] - ctr).T) < 3][:, 2].max())}}});
export const TANKS=Object.freeze({json.dumps(tanks, separators=(',', ':'))});
'''
(R / 'teste/interlagos-marks-data.js').write_text(out, encoding='utf-8', newline='\n'); print('teste/interlagos-marks-data.js', len(out))
