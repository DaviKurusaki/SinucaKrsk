"""Gera o personagem do SinucaKrsk no Blender (módulo bpy), do zero e sem assets de terceiros.

Uso: python3 scripts/personagem.py [pasta_de_saida]
Etapas: campos de distância (SDF) -> marching cubes -> decimação no Blender -> pesos de esqueleto -> GLB + .blend
Eixos do SDF: x = esquerda do personagem, y = cima, z = frente. Altura base 1,75 m, braços em A.
"""
import os, sys
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'apps', 'web', 'public', 'modelos')
SRC = os.path.join(os.path.dirname(__file__), '..', 'fontes')
F = np.float32
S2 = np.sqrt(.5)

# ---------------------------------------------------------------- esqueleto
A = np.array([S2, -S2, 0])            # direção do braço esquerdo em repouso
SH = np.array([.174, 1.412, -.012]); EL = SH + A * .282; WR = EL + A * .252 + [0, 0, .012]
BN = np.array([S2, S2, 0])            # dorso da mão (perpendicular ao braço)
KN = WR + A * .092                    # linha das juntas dos dedos
J = {
    'hips': ([0, .95, 0], None), 'spine': ([0, 1.07, .0], 'hips'), 'chest': ([0, 1.23, -.008], 'spine'),
    'neck': ([0, 1.462, -.022], 'chest'), 'head': ([0, 1.555, -.008], 'neck'),
    'clav': ([.03, 1.43, -.005], 'chest'), 'uarm': (SH, 'clav'), 'farm': (EL, 'uarm'), 'hand': (WR, 'farm'),
    'thigh': ([.092, .925, 0], 'hips'), 'shin': ([.104, .5, .012], 'thigh'), 'foot': ([.11, .085, -.018], 'shin'), 'toe': ([.122, .025, .105], 'foot'),
}
SIDED = ['clav', 'uarm', 'farm', 'hand', 'thigh', 'shin', 'foot', 'toe']
# dedos: base (ao longo do braço, z lateral, dorso), comprimentos, raios. z positivo = lado do polegar
FING = {
    'f1': (.094, .030, .002, (.040, .025, .021), (.0092, .0083, .0072)),
    'f2': (.098, .009, .004, (.044, .028, .022), (.0095, .0085, .0074)),
    'f3': (.094, -.012, .003, (.041, .026, .021), (.0091, .0081, .0071)),
    'f4': (.086, -.031, .000, (.032, .020, .018), (.0080, .0071, .0063)),
}
fj = {}
for k, (a, z, d, ls, rs) in FING.items():
    p = WR + A * a + [0, 0, z] + BN * d
    dr = A * np.cos(.12) - BN * np.sin(.12) + np.array([0, 0, z * 1.6]); dr /= np.linalg.norm(dr)
    pts = [p]
    for l in ls:
        pts.append(pts[-1] + dr * l); dr = dr - BN * .13; dr /= np.linalg.norm(dr)
    fj[k] = (pts, rs)
tp = WR + A * .022 + np.array([0, 0, .024]) - BN * .008
td = A * .62 + np.array([0, 0, .72]) - BN * .25; td /= np.linalg.norm(td)
tq = [tp, tp + td * .044]; td2 = td * .8 + A * .45; td2 /= np.linalg.norm(td2); tq += [tq[-1] + td2 * .033, tq[-1] + td2 * .033 + (td2 + A * .15) * .026]
fj['f0'] = (tq, (.0135, .0108, .0092))
for k in ['f0', 'f1', 'f2', 'f3', 'f4']:
    par = 'hand'
    for i in range(3):
        J[f'{k}{"abc"[i]}'] = (fj[k][0][i], par); par = f'{k}{"abc"[i]}'
        SIDED.append(par)
BONES = {}
for k, (p, par) in J.items():
    if k in SIDED:
        for s, sg in (('L', 1), ('R', -1)):
            BONES[f'{k}.{s}'] = (np.array(p) * [sg, 1, 1], None if par is None else (f'{par}.{s}' if par in SIDED else par))
    else:
        BONES[k] = (np.array(p, float), par)

# ---------------------------------------------------------------- SDF
class Grid:
    def __init__(s, lo, hi, h):
        s.lo, s.h = np.array(lo, F), h
        s.n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
        ax = [s.lo[i] + np.arange(s.n[i], dtype=F) * h for i in range(3)]
        s.x, s.y, s.z = np.meshgrid(*ax, indexing='ij', copy=False)
        s.x, s.y, s.z = [q.astype(F) for q in (s.x, s.y, s.z)]

def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def cone(g, a, b, r1, r2, sq=None):
    """cápsula afilada; sq=(eixo, fator) achata a seção."""
    a, b = np.array(a, F), np.array(b, F); d = b - a; l2 = float(d @ d)
    px, py, pz = g.x - a[0], g.y - a[1], g.z - a[2]
    t = np.clip((px * d[0] + py * d[1] + pz * d[2]) / l2, 0, 1)
    q = [px - t * d[0], py - t * d[1], pz - t * d[2]]
    if sq:
        n, f = np.array(sq[0], F), sq[1]; c = (q[0] * n[0] + q[1] * n[1] + q[2] * n[2]) * (f - 1); q = [q[i] + c * n[i] for i in range(3)]
    return np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) - (r1 + (r2 - r1) * t)
def ell(g, c, r):
    k = np.sqrt(((g.x - c[0]) / r[0]) ** 2 + ((g.y - c[1]) / r[1]) ** 2 + ((g.z - c[2]) / r[2]) ** 2)
    return (k - 1) * min(r)
def sym(f): return smin(f(1), f(-1), .004)
_rs = np.random.default_rng(19)
def noise(g, scale, amp, seed=0, warp=(1, 1, 1)):
    """ruído suave determinístico por interpolação de uma grade aleatória."""
    r = np.random.default_rng(100 + seed).standard_normal((48, 48, 48)).astype(F)
    r = gaussian_filter(r, 1.0, mode='wrap'); r /= np.abs(r).max()
    c = [((q * w / scale) % 48) for q, w in ((g.x + 5, warp[0]), (g.y + 5, warp[1]), (g.z + 5, warp[2]))]
    return map_coordinates(r, c, order=1, mode='grid-wrap').astype(F) * amp

def torso(g, o=0.0):
    d = ell(g, (0, 1.29, -.006), (.158, .185, .108))
    d = smin(d, ell(g, (0, 1.05, .004), (.138, .17, .098)), .09)
    d = smin(d, ell(g, (0, .93, -.008), (.162, .115, .112)), .07)
    d = smin(d, sym(lambda s: cone(g, (s * .04, 1.425, -.018), (s * .172, 1.405, -.012), .052, .058)), .06)
    d = smin(d, sym(lambda s: ell(g, (s * .072, 1.31, .062), (.075, .062, .045))), .05)     # peitoral
    d = smin(d, sym(lambda s: ell(g, (s * .085, 1.33, -.07), (.075, .1, .045))), .05)       # escápula
    d = smin(d, sym(lambda s: ell(g, (s * .068, .90, -.062), (.078, .085, .068))), .05)     # glúteo
    return d - o
def arm(g, s, o=0.0, b=1.0):
    m = lambda p: np.array(p) * [s, 1, 1]
    d = cone(g, m(SH), m(EL), .050 * b, .038 * b)
    d = smin(d, ell(g, m(SH + A * .03), (.056 * b,) * 3), .04)
    d = smin(d, cone(g, m(SH + A * .1 + [0, 0, .012]), m(SH + A * .2 + [0, 0, .01]), .036 * b, .032 * b), .03)
    d = smin(d, cone(g, m(EL), m(EL + A * .09), .038 * b, .041 * b), .025)
    d = smin(d, cone(g, m(EL + A * .08), m(WR), .040 * b, .0255 * b), .03)
    return d - o
def leg(g, s, o=0.0):
    H, K, N = [s * .092, .90, 0], [s * .104, .5, .012], [s * .11, .1, -.018]
    d = cone(g, H, K, .083, .055)
    d = smin(d, cone(g, [s * .104, .5, .008], [s * .108, .34, -.02], .053, .055), .03)
    d = smin(d, cone(g, [s * .108, .36, -.02], N, .054, .037), .04)
    return d - o
def neck(g): return cone(g, (0, 1.42, -.026), (0, 1.57, -.016), .055, .049)

def head(g, detail=True):
    d = ell(g, (0, 1.668, -.012), (.0755, .083, .096))
    d = smin(d, ell(g, (0, 1.612, .018), (.063, .085, .068)), .03)
    d = smin(d, sym(lambda s: ell(g, (s * .040, 1.580, .034), (.023, .024, .026))), .024)     # bochecha
    d = smin(d, sym(lambda s: cone(g, (s * .052, 1.582, .000), (s * .013, 1.533, .066), .017, .0165)), .032)
    d = smin(d, ell(g, (0, 1.532, .071), (.018, .013, .013)), .016)                          # queixo
    d = smin(d, sym(lambda s: ell(g, (s * .043, 1.609, .050), (.021, .017, .022))), .022)    # maçãs
    d = smin(d, ell(g, (0, 1.565, .066), (.030, .022, .020)), .022)                          # boca
    d = smin(d, neck(g), .028)
    d = smin(d, sym(lambda s: cone(g, (s * .056, 1.585, -.030), (s * .016, 1.445, .022), .010, .010)), .022)
    if not detail: return smin(d, sym(lambda s: ell(g, (s * .078, 1.628, -.012), (.011, .032, .019))), .01)
    d = smin(d, sym(lambda s: cone(g, (s * .046, 1.6585, .064), (s * .010, 1.654, .081), .0085, .0085)), .014)  # sobrolho
    d = smax(d, -sym(lambda s: ell(g, (s * .0325, 1.6365, .0905), (.0185, .0125, .0145))), .012)               # órbita
    # nariz
    n = cone(g, (0, 1.650, .080), (0, 1.603, .1005), .0062, .0088)
    n = smin(n, ell(g, (0, 1.5985, .1025), (.0098, .0088, .0098)), .008)
    n = smin(n, sym(lambda s: ell(g, (s * .0118, 1.5955, .0925), (.0068, .0068, .0095))), .006)
    d = smin(d, n, .011)
    d = smax(d, -sym(lambda s: ell(g, (s * .0062, 1.5885, .0975), (.0036, .0040, .0052))), .003)
    # pálpebras com abertura amendoada
    e = lambda s: smax(ell(g, (s * .0315, 1.6365, .0655), (.0152,) * 3), -ell(g, (s * .0322, 1.6362 + 0 * s, .0815), (.0136, .0058, .0125)), .0016)
    d = smin(d, sym(e), .0045)
    d = smax(d, -sym(lambda s: ell(g, (s * .0315, 1.6365, .0655), (.0122,) * 3)), .001)
    # lábios
    up = smin(sym(lambda s: cone(g, (s * .0225, 1.5648, .0815), (s * .004, 1.5700, .0915), .0032, .0050)), ell(g, (0, 1.569, .0905), (.009, .005, .0055)), .004)
    lo = sym(lambda s: cone(g, (s * .0195, 1.5620, .0805), (0, 1.5585, .0895), .0034, .0064))
    d = smin(d, smin(up, lo, .0015), .005)
    d = smax(d, -ell(g, (0, 1.5641, .0945), (.0245, .0011, .0125)), .0022)
    d = smax(d, -ell(g, (0, 1.5455, .0905), (.016, .0045, .006)), .008)                      # sulco do queixo
    d = smax(d, -cone(g, (0, 1.588, .098), (0, 1.577, .096), .0022, .0026), .004)            # filtro
    # orelhas
    def ear(s):
        o = ell(g, (s * .0800, 1.6300, -.013), (.0085, .0310, .0190))
        o = smin(o, ell(g, (s * .0770, 1.6040, -.006), (.0060, .0095, .0085)), .008)
        o = smax(o, -ell(g, (s * .0885, 1.6330, -.011), (.0060, .0215, .0110)), .005)
        o = smin(o, ell(g, (s * .0830, 1.6300, -.016), (.0032, .0140, .0045)), .004)
        return smax(o, -ell(g, (s * .0860, 1.6230, -.004), (.0070, .0070, .0050)), .003)
    return smin(d, smin(ear(1), ear(-1), .004), .007)

def hand(g, only=None, o=0.0):
    pal = cone(g, WR - A * .02, WR + A * .02, .0245, .0225, (BN, 1.35))
    pal = smin(pal, cone(g, WR + A * .035 + [0, 0, .022], WR + A * .086 + [0, 0, .028], .016, .0118, (BN, 1.15)), .016)
    pal = smin(pal, cone(g, WR + A * .03, WR + A * .088 + [0, 0, .006], .017, .0122, (BN, 1.15)), .016)
    pal = smin(pal, cone(g, WR + A * .03 + [0, 0, -.018], WR + A * .080 + [0, 0, -.026], .0155, .0108, (BN, 1.15)), .016)
    pal = smin(pal, ell(g, WR + A * .034 + [0, 0, .026] - BN * .008, (.017, .019, .017)), .014)
    ds = []
    for k in ['f0', 'f1', 'f2', 'f3', 'f4']:
        p, r = fj[k]
        d = cone(g, p[0], p[1], r[0], r[1])
        d = smin(d, cone(g, p[1], p[2], r[1], r[2]), .003); d = smin(d, cone(g, p[2], p[3], r[2], r[2] * .86), .003)
        d = smin(d, ell(g, p[1], (r[1] * 1.08,) * 3), .003); d = smin(d, ell(g, p[2], (r[2] * 1.07,) * 3), .003)
        # unha: leve chanfro com borda
        t = p[3] - p[2]; t = t / np.linalg.norm(t); up = BN if k != 'f0' else np.array([.35, .35, -.3]) + BN * .6
        up = up - t * (up @ t); up = up / np.linalg.norm(up); c = p[3] + up * r[2] * 1.02 - t * .001
        d = smax(d, -ell(g, c, (r[2] * .62,) * 3), .0012)
        ds.append(d - o)
    d = pal - o
    for i, f in enumerate(ds):
        if only is None or i in only: d = smin(d, f, .007 if i else .012)
    for i in range(1, 5):                            # juntas
        d = smin(d, ell(g, fj[f'f{i}'][0][0] + BN * .004, (.0088 + o,) * 3), .008)
    return d, ds, pal

def folds(g, s, amp, seed):
    """dobras de tecido concentradas em cotovelo, axila e cintura."""
    e = EL * [s, 1, 1]; de = np.sqrt((g.x - e[0]) ** 2 + (g.y - e[1]) ** 2 + (g.z - e[2]) ** 2)
    return np.exp(-(de / .11) ** 2) * amp
# ---------------------------------------------------------------- extração
def mesh(g, d):
    v, f, n, _ = marching_cubes(d, 0, spacing=(g.h,) * 3)
    p = v + g.lo
    gx = [map_coordinates(q, (v / g.h).T, order=1) for q in np.gradient(d, g.h)]
    n = np.stack(gx, 1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    return p.astype(np.float64), f, n

import bpy, bmesh  # noqa: E402
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
to_b = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
from_b = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)

def make(name, p, f, tris, islands=False):
    m = bpy.data.meshes.new(name); m.from_pydata(to_b(p).tolist(), [], f.tolist()); m.update()
    ob = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(ob)
    # descarta ilhas pequenas
    bm = bmesh.new(); bm.from_mesh(m); seen = set(); isl = []
    for v in bm.verts:
        if v in seen: continue
        st = [v]; seen.add(v); c = []
        while st:
            q = st.pop(); c.append(q)
            for e in q.link_edges:
                w = e.other_vert(q)
                if w not in seen: seen.add(w); st.append(w)
        isl.append(c)
    big = max(len(c) for c in isl)
    for c in isl:
        if len(c) < big * .02 and not islands:
            for v in c: bm.verts.remove(v)
    bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(m); bm.free()
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    mod = ob.modifiers.new('dec', 'DECIMATE'); mod.ratio = min(1, tris / len(m.polygons)); bpy.ops.object.modifier_apply(modifier='dec'); ob.select_set(False)
    return ob
def coords(ob):
    a = np.empty(len(ob.data.vertices) * 3); ob.data.vertices.foreach_get('co', a); return from_b(a.reshape(-1, 3))

PARTS = []   # (nome, objeto, fonte de pesos, função de cor)
def part(name, g, d, tris, color=None, weights='body', keep=None, lo=True, islands=False):
    p, f, n = mesh(g, d)
    if keep is not None:
        k = keep(p); f = f[k[f].all(1)]; used = np.unique(f); idx = -np.ones(len(p), int); idx[used] = np.arange(len(used)); p, n, f = p[used], n[used], idx[f]
    tree = cKDTree(p)
    for suf, t in ((('', tris), ('_lo', max(160, int(tris * .22)))) if lo else (('', tris),)):
        ob = make(name + suf, p, f, t, islands); c = coords(ob); _, i = tree.query(c)
        ob.data.shade_smooth(); nn = to_b(n[i]); ob.data.normals_split_custom_set_from_vertices(nn.tolist())
        if color is not None:
            col = np.clip(color(c, n[i]), 0, 1); at = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1))], 1).ravel())
            ob.data.color_attributes.render_color_index = 0; ob.data.color_attributes.active_color_index = 0
        PARTS.append((name + suf, ob, weights))
    print(f'{name}: {len(f)} -> {tris} triângulos', flush=True)

def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def blob(c, p, r): return np.exp(-(((c - p) / r) ** 2).sum(1))

def build():
    # ---- cabeça ----
    g = Grid((-.105, 1.40, -.125), (.105, 1.77, .125), .0017)
    d = head(g)
    def skin(c, n):
        m = np.ones((len(c), 3)); ax = np.abs(c[:, 0])
        lip = np.exp(-((ax / .021) ** 4)) * np.exp(-(((c[:, 1] - 1.5642) / .0098) ** 4)) * ss(.078, .084, c[:, 2])
        fl = blob(np.stack([ax, c[:, 1], c[:, 2]], 1), [.046, 1.600, .062], [.020, .016, .03]) * .55 + blob(c, [0, 1.598, .104], [.014, .012, .012]) * .6 + ss(.074, .084, ax) * .5
        m = m * (1 - fl[:, None] * np.array([.02, .16, .16])); m = m * (1 - lip[:, None] * np.array([.18, .46, .42]))
        und = blob(np.stack([ax, c[:, 1], c[:, 2]], 1), [.032, 1.624, .08], [.014, .006, .012]); return m * (1 - und[:, None] * np.array([.10, .14, .10]))
    part('head', g, d, 13000, skin)
    base = d
    # ---- olhos (íris por cor de vértice via coordenada) ----
    for s, nm in ((1, 'eyeL'), (-1, 'eyeR')):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=20, radius=.0128)
        me = bpy.data.meshes.new(nm); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(nm, me); bpy.context.scene.collection.objects.link(ob)
        for v in me.vertices: x, y, z = v.co; v.co = (x + s * .0315, -(z + .0655), y + 1.6365)
        me.shade_smooth(); PARTS.append((nm, ob, 'head'))
    # ---- cabelo ----
    skull = ell(g, (0, 1.668, -.012), (.0755, .083, .096)); ax = np.abs(g.x)
    strand = noise(g, .0042, .0032, 3, (1, .22, .8)) + noise(g, .013, .003, 4, (1, .4, 1))
    line = (g.y - (1.700 - .55 * np.clip(.055 - g.z, 0, .2) * 1.0 - 1.0 * np.clip(.02 - g.z, 0, .06) + 5 * np.clip(ax - .045, 0, .05) * 0.0))  # linha do cabelo
    def hairv(th, bottom, extra=None, front=.0):
        side = np.clip((ax - .040) / .035, 0, 1); lim = 1.703 + front - side * .030
        cut = lim - (.072 - g.z) * 0.10 - np.clip(.028 - g.z, 0, .035) * 2.2 - np.clip(-.006 - g.z, 0, .06) * bottom
        o = smax(skull - th - strand, (cut - g.y) * .75, .007)
        o = smax(o, -(base + .0025), .001)
        ear = smin(ell(g, (.081, 1.630, -.008), (.018, .036, .024)), ell(g, (-.081, 1.630, -.008), (.018, .036, .024)), .001)
        return smax(o, -ear, .004) if extra != 'long' else o
    part('hair1', g, hairv(.0085, 1.5), 3600)
    vol = hairv(.012 + .016 * np.clip((g.y - 1.70) / .05, 0, 1) + .010 * np.clip((g.z + .0) / .08, 0, 1) * np.clip((g.y - 1.69) / .04, 0, 1) * (1 + .7 * np.tanh(g.x / .02)), 1.4)
    part('hair2', g, vol, 4200)
    G = Grid((-.16, 1.34, -.19), (.16, 1.86, .175), .0034)
    hb = head(G, False); sk = ell(G, (0, 1.668, -.012), (.0755, .083, .096)); aX = np.abs(G.x); st = noise(G, .0075, .0055, 5, (1, .10, .8)) + noise(G, .024, .005, 6, (1, .35, 1))
    long = sk - .015 - st
    sheet = smax(cone(G, (0, 1.66, -.03), (0, 1.43, -.060), .094, .098, ((0, 0, 1), 1.25)) - st, (1.405 + .012 * np.sin(G.x * 90) - G.y), .012)
    long = smin(long, sheet, .02)
    face = cone(G, (0, 1.655, .11), (0, 1.38, .13), .066, .080); long = smax(long, -face, .010)
    long = smax(long, (1.703 - .35 * np.abs(G.x) - G.y) * .8 + np.where(G.z > .045, 0, -1), .004); long = smax(long, -(hb + .002), .002); long = smax(long, -(torso(G) - .004), .004)
    part('hair3', G, long, 5200)
    bun = smin(hairv(.0085, 1.6), 1e3 * np.ones_like(g.x), .001); part('hair4', g, bun, 3400)
    b2 = ell(G, (0, 1.735, -.112), (.040, .038, .036)) - noise(G, .008, .005, 8, (.4, 1, .4)); part('hair4b', G, b2, 1100)
    curl = noise(G, .0075, .014, 9) + noise(G, .018, .008, 10)
    afro = smax(ell(G, (0, 1.700, -.028), (.126, .112, .122)) - curl, -ell(G, (0, 1.600, .085), (.082, .108, .080)), .012); afro = smax(afro, 1.605 - G.y, .02); afro = smax(afro, -(hb + .002), .002)
    part('hair5', G, afro, 6200)
    # boné
    cap = smax(sk - .0135, 1.690 - .10 * (G.z + .0) * 0 - G.y, .003); inner = sk - .010
    cap = smax(cap, -smax(inner, 1.60 - G.y, .001), .001)
    brim = smax(np.abs(G.y - (1.697 - 2.6 * G.x ** 2 - .16 * (G.z - .08))) - .0022, np.sqrt((G.x / .078) ** 2 + ((G.z - .075) / .082) ** 2) * .07 - .07, .002); brim = smax(brim, -(sk - .009), .002)
    cap = smin(cap, brim, .003); cap = smin(cap, ell(G, (0, 1.766, -.012), (.007, .004, .007)), .003)
    part('hair6', G, cap, 3000); part('hair6b', g, smax(hairv(.006, 1.5), g.y - 1.694, .003), 1600)
    # ---- barba e sobrancelha ----
    hs = noise(g, .0035, .0022, 12, (1, .3, 1)); mouth = ell(g, (0, 1.5640, .092), (.026, .0088, .02))
    top = 1.585 + 1.1 * np.clip(ax - .046, 0, .05); low = 1.566 - .72 * np.clip(g.z, 0, .075)
    fullb = smax(base - .0050 - hs, smax(g.y - top, low - g.y, .006), .005); fullb = smax(fullb, -.004 + .35 * np.clip(g.y - 1.59, 0, 1) - g.z, .004); fullb = smax(fullb, -(ell(g, (0, 1.605, .10), (.027, .024, .03))), .006)
    fullb = smax(fullb, -(base + .004), .001)
    part('beard3', g, smax(fullb, -mouth, .003), 3000)
    goat = smax(base - .0050 - hs, ell(g, (0, 1.552, .088), (.030, .034, .034)), .004); goat = smax(goat, -mouth, .003); part('beard2', g, smax(goat, g.y - 1.5835, .003), 1500)
    mus = smax(base - .0058 - hs, smin(cone(g, (.002, 1.5785, .097), (.026, 1.5700, .083), .0062, .0040), cone(g, (-.002, 1.5785, .097), (-.026, 1.5700, .083), .0062, .0040), .002), .002); part('beard1', g, mus, 900)
    for i, (r, arch) in enumerate(((.0026, .002), (.0036, .001), (.0046, .0035))):
        def b2(s0):
            x = g.x * s0; t = np.clip((x - .013) / .036, 0, 1); yc = 1.6545 + (.0045 + arch) * np.sin(np.clip(t * 1.25, 0, 1.3) * 1.9) - .0025 * t; w = r * (1.15 - .75 * t ** 2)
            return np.maximum(np.abs(g.y - yc) - w, np.maximum(.012 - x, x - .050))
        br = smax(smin(b2(1), b2(-1), .0005), .03 - g.z, .001)
        part(f'brow{i}', g, smax(smax(br - hs * .5, base - .0022 - hs * .5, .0012), -(base + .003), .001), 700)
    # ---- mão (esquerda modelada, direita espelhada na exportação) ----
    H = Grid(WR + [-.045, -.215, -.062], WR + [.175, .04, .095], .0017)
    dh, ds, _ = hand(H); global HANDG; HANDG = (H, ds)
    def hskin(c, n):
        m = np.ones((len(c), 3)); r = np.zeros(len(c))
        for k in ['f0', 'f1', 'f2', 'f3', 'f4']:
            for q in fj[k][0][1:3]: r += blob(c, q, [.011] * 3) * .5
            r += blob(c, fj[k][0][3], [.012] * 3) * .5
            if k != 'f0': r += blob(c, fj[k][0][0] + BN * .01, [.011] * 3) * .5
        return m * (1 - np.clip(r, 0, 1)[:, None] * np.array([.05, .17, .17]))
    part('hand', H, dh, 4600, hskin, 'hand')
    gl, _, _ = hand(H, (0, 1, 2), .0016); cuff = (H.x - WR[0]) * A[0] + (H.y - WR[1]) * A[1]
    tips = np.full_like(H.x, 1e3)
    for k in ('f0', 'f1', 'f2'):
        q = fj[k][0]; t = (q[3] - q[2]) / np.linalg.norm(q[3] - q[2]); tips = np.minimum(tips, np.maximum(-((H.x - q[2][0]) * t[0] + (H.y - q[2][1]) * t[1] + (H.z - q[2][2]) * t[2]) + .012, np.sqrt((H.x - q[3][0]) ** 2 + (H.y - q[3][1]) ** 2 + (H.z - q[3][2]) ** 2) - .024))
    gl = smax(gl, -tips, .001); gl = smax(gl, -.012 - cuff, .002); part('glove', H, gl, 3000, None, 'hand')
    # ---- braços nus e pescoço ----
    B = Grid((-.62, .99, -.10), (.62, 1.50, .10), .0045)
    part('arms', B, smin(arm(B, 1), arm(B, -1), .001), 5000, keep=lambda p: (np.abs(p[:, 0]) > .20) & ((np.abs(p[:, 0]) - WR[0]) * A[0] + (p[:, 1] - WR[1]) * A[1] < -.002))
    # ---- roupas ----
    T = Grid((-.62, .80, -.19), (.62, 1.56, .19), .0040); ax = np.abs(T.x)
    along = (ax - SH[0]) * A[0] + (T.y - SH[1]) * A[1]; seam = lambda c, w, dp: -dp * np.exp(-(c / w) ** 2)
    wr = noise(T, .030, 1, 20, (1, 1, 1)); wr2 = noise(T, .017, 1, 21, (.7, 1.5, .7))
    ebow = np.exp(-((ax - EL[0]) ** 2 + (T.y - EL[1]) ** 2 + (T.z - EL[2]) ** 2) / .088 ** 2); pit = np.exp(-(((ax - .15) / .06) ** 2 + ((T.y - 1.31) / .08) ** 2)); waist = np.exp(-((T.y - .99) / .09) ** 2)
    ring = np.sin(along * 210 + wr * 2.4 + T.z * 25)
    cloth = wr * .0035 + ebow * ring * .0036 + pit * wr2 * .007 + waist * np.sin(T.y * 75 + wr * 2.2 + T.x * 6) * .0022
    # camiseta
    t = smin(torso(T, .011 + .015 * ss(1.06, .96, T.y)), smax(smin(arm(T, 1, .013, 1.12), arm(T, -1, .013, 1.12), .001), along - .165 - .006 * wr, .002), .035) - cloth * .8
    t = smax(t, .893 + .006 * wr - T.y, .003); t = smax(t, -smax(cone(T, (0, 1.30, -.026), (0, 1.62, -.012), .063, .063), 1.425 - .10 * T.z * 5 * .5 - T.y, .004), .003)
    collar = np.abs(np.sqrt((T.x / 1.0) ** 2 + ((T.z + .021) / 1.02) ** 2) - .0625) - .0050; t = smin(t, smax(collar, np.abs(T.y - (1.472 - .26 * (T.z + .02))) - .014, .004), .004)
    t = t + np.where(ax > .2, seam(along - .150, .0022, -.0016), 0) + seam(T.y - .908, .0022, -.0016)
    part('top0', T, t, 8200)
    # camisa social de manga longa
    s = smin(torso(T, .014 - .009 * ss(1.03, .985, T.y)), smin(arm(T, 1, .012, 1.12), arm(T, -1, .012, 1.12), .001), .035) - cloth
    s = smin(s, smin(cone(T, WR - A * .052, WR - A * .006, .0375, .0355), cone(T, (WR - A * .052) * [-1, 1, 1], (WR - A * .006) * [-1, 1, 1], .0375, .0355), .001), .004)
    s = smax(s, along - .528, .002); s = smax(s, .850 + .02 * np.cos(T.x * 16) - T.y, .003); s = smax(s, -smax(cone(T, (0, 1.30, -.026), (0, 1.62, -.012), .062, .062), 1.428 - .55 * T.z * .5 - T.y, .004), .003)
    plk = smax(np.abs(T.x) - .0165, -T.z, .002); s = np.where((np.abs(T.x) < .03) & (T.z > 0), s - .0022 * ss(.0185, .0150, np.abs(T.x)), s)
    def shirt_collar(r, h, sp, th):
        rr = np.sqrt(T.x ** 2 + ((T.z + .022)) ** 2); y0 = 1.480 - .26 * (T.z + .02)
        stand = smax(np.abs(rr - r) - th, np.abs(T.y - y0) - h, .003)
        fold = smax(np.abs(rr - (r + .010 + (y0 + h - T.y) * (.20 + .18 * ss(-.02, .03, T.z)))) - th, np.abs(T.y - (y0 + .002)) - h - .004 - .010 * ss(.02, .07, T.z), .003)
        gap = .004 + np.clip(y0 + h - T.y, 0, .06) * sp; return smax(smin(stand, fold, .003), gap - ax - (T.z < .02) * 1.0, .003)
    s = smin(s, shirt_collar(.0625, .024, .55, .0036), .003); s = s + seam(along - .468, .002, -.0014)
    part('top1', T, s, 10500)
    bt = np.full_like(T.x, 1e3); ix = int(round((0 - T.lo[0]) / T.h))
    for y in np.arange(1.03, 1.42, .078):
        col = s[ix, int(round((y - T.lo[1]) / T.h))]; z = T.lo[2] + T.h * np.nonzero(col < 0)[0].max(); bt = np.minimum(bt, ell(T, (0, y, z + .002), (.0062, .0062, .0042)))
    part('buttons1', T, bt, 420, lo=False, islands=True)
    # jaqueta: gola, zíper, bolsos, punhos e barra canelados
    jc = wr * .0050 + ebow * ring * .0050 + pit * wr2 * .010 + np.exp(-((T.y - 1.0) / .08) ** 2) * np.sin(T.y * 70 + wr * 2.0 + T.x * 5) * .0030
    j = smin(torso(T, .027), smin(arm(T, 1, .022, 1.16), arm(T, -1, .022, 1.16), .001), .04) - jc
    rib = np.sin(np.arctan2(T.z, T.x) * 58) * .0010
    band = smax(torso(T, .021) - rib, np.abs(T.y - .905) - .030, .006); j = smax(j, .925 - T.y, .008); j = smin(j, band, .008)
    for sg in (1, -1):
        a0, a1 = (WR - A * .060) * [sg, 1, 1], (WR - A * .008) * [sg, 1, 1]; j = smin(j, cone(T, a0, a1, .0420, .0385) - np.sin(np.arctan2(T.z, (T.x * sg - WR[0]) * S2 + (T.y - WR[1]) * S2) * 34) * .0011, .006)
    j = smax(j, along - .526, .002); opening = .012 + .085 * ss(.98, 1.42, T.y); j = smax(j, np.where(T.z > .0, opening - ax, -1), .006)
    j = smax(j, -torso(T, .0175), .002); j = smax(j, -smax(cone(T, (0, 1.30, -.026), (0, 1.62, -.012), .069, .069), 1.432 - .3 * T.z - T.y, .004), .003)
    rr = np.sqrt(T.x ** 2 + (T.z + .024) ** 2); y0 = 1.500 - .30 * (T.z + .02); cl = smax(np.abs(rr - .076 - (y0 + .02 - T.y) * .30) - .0056, np.abs(T.y - y0) - .032, .005); cl = smax(cl, np.where(T.z > .0, .026 - ax, -1), .006); j = smin(j, cl, .008)
    pock = np.where(T.z > 0, np.abs((T.y - 1.03) - (ax - .10) * 1.5) * .55 - .0016, 1); j = np.where((ax > .082) & (ax < .125) & (T.z > 0), smax(j, -(np.abs(j) - .003 + 1e3 * (pock > 0)), .001), j)
    j = j + seam(along - .035 - .25 * np.abs(T.z), .0025, -.0022) + np.where(T.z < 0, seam(T.y - 1.36, .0025, -.0020), 0)
    part('top2', T, j, 12500)
    # calças
    P = Grid((-.22, .04, -.19), (.22, 1.04, .19), .0048); pw = noise(P, .030, 1, 30); ax = np.abs(P.x)
    for i, (o1, o2) in enumerate(((.010, .016), (.016, .024))):
        kn = np.exp(-((P.y - .5) / .10) ** 2) * np.sin(P.y * 125 + pw * 6 + P.z * 30) * .0030 + np.exp(-((P.y - .13) / .08) ** 2) * np.sin(P.y * 150 + pw * 5) * (.0042 if i == 0 else .0022) + np.exp(-((P.y - .86) / .05) ** 2) * np.sin(P.y * 120 + ax * 60 + pw * 5) * .0030
        lg = lambda s: smin(leg(P, s, o1), cone(P, (s * .106, .50, .0), (s * .112, .072, -.012), .066 + o2 * .3, .058 + o2 * .5), .03)
        p = smin(smax(torso(P, .009), P.y - 1.0, .01), smin(lg(1), lg(-1), .016), .03) - kn - pw * .003
        p = smax(p, P.y - .992, .003); p = smin(p, smax(torso(P, .0125), np.abs(P.y - .975) - .0165, .003), .002)
        p = smax(p, .062 - P.y, .002)
        side = np.arctan2(P.z, ax - .1); p = p + np.where((ax > .12) | (P.y < .8), seam(side * .06, .0018, -.0013), 0) + seam(P.y - .083, .002, -.0016)
        pk = np.abs(np.sqrt((ax - .165) ** 2 + (P.y - .955) ** 2) - .072); p = np.where(P.z > .02, p + seam(pk, .0016, -.0018), p)
        bp = np.maximum(np.abs(ax - .072) - .048, np.abs(P.y - .885) - .055); p = np.where(P.z < -.03, p + seam(bp, .0018, -.0020), p)
        part(f'pants{i}', P, p, 8000)
        if i == 0:
            belt = smax(np.abs(torso(P, .0145)) - .0022, np.abs(P.y - .975) - .0155, .002); bk = np.maximum(np.maximum(np.abs(P.x) - .021, np.abs(P.y - .975) - .0185), -P.z); bk = np.maximum(bk, np.abs(torso(P, .0178)) - .0028); bk = np.maximum(bk, -np.maximum(np.maximum(np.abs(P.x) - .015, np.abs(P.y - .975) - .0125), 0) - .0015 * 0)
            part('belt', P, belt, 1500, lo=False); part('buckle', P, smin(bk, bk, .0001), 260, lo=False)
    # calçados
    Q = Grid((.04, -.004, -.12), (.20, .17, .20), .0026); sx = Q.x - .114 - .10 * np.clip(Q.z, 0, .2) * .25
    for i in range(2):
        wid = (.041 if i else .046) * (1 - .30 * ss(.02, -.09, Q.z)) 
        foot = ((np.abs(sx) / wid) ** 2.4 + (np.abs(Q.z - .038) / (.136 if i else .131)) ** (2.9 if i else 3.6)) ** (1 / 2.6) * .042 - .042
        top = .090 - .042 * ss(-.01, .07, Q.z) - (.022 if i else .010) * ss(.07, .16, Q.z)
        up = smax(foot, Q.y - top + 6 * sx ** 2, .022); up = smax(up, .012 - Q.y, .002)
        ank = cone(Q, (.111, .06, -.030), (.111, .125, -.026), .044, .042); up = smin(up, smax(ank, Q.y - .112, .004), .022)
        up = smax(up, -smax(cone(Q, (.111, .085, -.026), (.111, .18, -.024), .034, .036), .075 - Q.y, .003), .003)
        part(f'shoes{i}', Q, up, 3200, weights='foot')
        sole = smax(foot - (.004 if not i else .003), np.abs(Q.y - .0105) - (.0115 if not i else .0085), .003); part(f'sole{i}', Q, sole, 2400, weights='foot')
        lc = np.full_like(Q.x, 1e3)
        def top_y(x, z): c = up[int(round((x - Q.lo[0]) / Q.h)), :, int(round((z - Q.lo[2]) / Q.h))]; return Q.lo[1] + Q.h * np.nonzero(c < 0)[0].max()
        for z in (.026, .042, .058, .074):
            xs = np.linspace(-.022, .022, 5) + .115; pt = [np.array([x, top_y(x, z + .004 * (k % 2)) + .0008, z + .004 * (k % 2)]) for k, x in enumerate(xs)]
            for u0, u1 in zip(pt, pt[1:]): lc = np.minimum(lc, cone(Q, u0, u1, .0030, .0030))
        part(f'laces{i}', Q, lc, 700, weights='foot', lo=False, islands=True)
    # relógio
    W = Grid(WR + [-.06, -.02, -.045], WR + [.02, .06, .045], .0015); wc = WR - A * .026; u = (W.x - wc[0]) * A[0] + (W.y - wc[1]) * A[1]; v = (W.x - wc[0]) * BN[0] + (W.y - wc[1]) * BN[1]; w = W.z - wc[2]
    r = np.sqrt((v / 1.0) ** 2 + (w / 1.12) ** 2); part('watch', W, smax(np.abs(r - .0285) - .0016, np.abs(u) - .0095, .001), 700, weights='farm', lo=False)
    part('watchface', W, smax(np.sqrt(u ** 2 + w ** 2) - .0175, np.abs(v - .0320) - .0042, .0015), 500, weights='farm', lo=False)
    # óculos
    for i in range(2):
        fr = np.full_like(g.x, 1e3)
        for s in (1, -1):
            cx, cy = s * .0330, 1.6340; q = ((np.abs(g.x - cx) / (.0225 if i == 0 else .0245)) ** (2 if i == 0 else 3.2) + (np.abs(g.y - cy) / (.0215 if i == 0 else .0175)) ** (2 if i == 0 else 3.2)) ** (1 / (2 if i == 0 else 3.2))
            fr = np.minimum(fr, np.maximum(np.abs(q - 1) * .021 - .0016, np.abs(g.z - (.0985 - .10 * np.abs(g.x))) - .0018))
            fr = np.minimum(fr, cone(g, (s * .0570, 1.642, .0920), (s * .0830, 1.640, -.004), .0016, .0016)); fr = np.minimum(fr, cone(g, (s * .083, 1.640, -.004), (s * .080, 1.620, -.028), .0016, .0016))
        fr = np.minimum(fr, cone(g, (-.0115, 1.640, .0985), (.0115, 1.640, .0985), .0015, .0015)); part(f'glasses{i + 1}', g, fr, 2200, weights='head', lo=False)

def weights():
    """Pesos automáticos por calor do Blender num corpo contínuo, depois transferidos às peças."""
    g = Grid((-.62, 0, -.16), (.62, 1.78, .20), .009)
    d = smin(torso(g, .006), smin(arm(g, 1, .004), arm(g, -1, .004), .001), .03); d = smin(d, smin(leg(g, 1, .006), leg(g, -1, .006), .004), .03); d = smin(d, head(g, False), .02)
    for s in (1, -1): d = smin(d, cone(g, (s * .111, .06, -.03), (s * .122, .035, .13), .042, .030), .03); d = smin(d, cone(g, WR * [s, 1, 1], (WR + A * .16) * [s, 1, 1], .027, .020), .02)
    p, f, _ = mesh(g, d); body = make('corpo_base', p, f, 14000)
    arm_d = bpy.data.armatures.new('esqueleto'); rig = bpy.data.objects.new('esqueleto', arm_d); bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
    kids = {}
    for k, (q, par) in BONES.items(): kids.setdefault(par, []).append(k)
    main = {'hips': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head'}
    for k, (q, par) in BONES.items():
        b = arm_d.edit_bones.new(k); b.head = to_b(q[None])[0]
        ch = main.get(k) or (kids.get(k, [None])[0] if not k.startswith('hand') else 'f2a' + k[-2:])
        if ch: tail = BONES[ch][0]
        elif k == 'head': tail = q + [0, .19, .01]
        elif k.startswith('toe'): tail = q + [0, 0, .07]
        else: s = 1 if k.endswith('L') else -1; tail = fj[k[:2]][0][3] * [s, 1, 1]
        b.tail = to_b(np.array(tail, float)[None])[0]
        if par: b.parent = arm_d.edit_bones[par]
    bpy.ops.object.mode_set(mode='OBJECT')
    # os dedos não participam do cálculo automático
    for b in arm_d.bones: b.use_deform = not (b.name[0] == 'f' and b.name[1].isdigit())
    bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    for b in arm_d.bones: b.use_deform = True
    names = [v.name for v in body.vertex_groups]; Wt = np.zeros((len(body.data.vertices), len(names)))
    for v in body.data.vertices:
        for q in v.groups: Wt[v.index, q.group] = q.weight
    print('pesos: vértices sem influência =', int((Wt.sum(1) < .01).sum()))
    c = coords(body); ok = Wt.sum(1) > .01; tree = cKDTree(c[ok]); Wt = Wt[ok]; bpy.data.objects.remove(body)
    H, ds = HANDG
    for name, ob, src in list(PARTS):
        c = coords(ob)
        if src == 'hand':
            sg = (c - H.lo) / H.h; dd = np.stack([map_coordinates(q, sg.T, order=1, mode='nearest') for q in ds], 1); near = dd.argmin(1); dist = dd.min(1); w = {}
            on = ss(.010, -.001, dist); u = (c - WR) @ A
            fw = ss(-.030, .012, u); w['farm.L'] = 1 - fw; w['hand.L'] = fw * (1 - on)
            for i in range(5):
                pts = fj[f'f{i}'][0]; m = near == i
                def cut(q, a, b, r): t = (b - a) / np.linalg.norm(b - a); return ss(-r, r, (c - q) @ t)
                k0 = cut(pts[0], pts[0], pts[1], .010); k1 = cut(pts[1], pts[0], pts[2], .007); k2 = cut(pts[2], pts[1], pts[3], .006); f = on * m * fw
                w['hand.L'] = w['hand.L'] + f * (1 - k0); w[f'f{i}a.L'] = f * k0 * (1 - k1); w[f'f{i}b.L'] = f * k0 * k1 * (1 - k2); w[f'f{i}c.L'] = f * k0 * k1 * k2
        elif src == 'head': w = {'head': np.ones(len(c))}
        elif src == 'farm': w = {'farm.L': np.ones(len(c))}
        elif src == 'foot': t = ss(.075, .125, c[:, 2]); w = {'foot.L': 1 - t, 'toe.L': t}
        else:
            di, ix = tree.query(c, k=10); k = 1 / (di + .004) ** 2; k /= k.sum(1, keepdims=True); m = (Wt[ix] * k[..., None]).sum(1); m /= m.sum(1, keepdims=True); w = {n: m[:, i] for i, n in enumerate(names)}
            if name.startswith(('head', 'hair', 'beard', 'brow')):
                h = ss(1.50, 1.585, c[:, 1] + .35 * np.clip(c[:, 2], 0, .1));
                if name.startswith(('beard', 'brow')) or name[:5] in ('hair1', 'hair2', 'hair4', 'hair5', 'hair6'): h[:] = 1
                nk = ss(1.43, 1.49, c[:, 1]) * (1 - h); w = {'head': h, 'neck': nk, 'chest': 1 - h - nk}
        for n, a in w.items():
            if a.max() < .004: continue
            vg = ob.vertex_groups.new(name=n)
            for i in np.nonzero(a > .004)[0]: vg.add([int(i)], float(a[i]), 'REPLACE')
        bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
        if src in ('hand', 'foot') and name != 'glove': mirror(ob)
        ob.parent = rig; md = ob.modifiers.new('esqueleto', 'ARMATURE'); md.object = rig
        mat = bpy.data.materials.get(name.replace('_lo', '')) or bpy.data.materials.new(name.replace('_lo', '')); ob.data.materials.clear(); ob.data.materials.append(mat)
    return rig

def mirror(ob):
    """junta a cópia espelhada (.L -> .R) à própria peça."""
    o2 = ob.copy(); o2.data = ob.data.copy(); bpy.context.scene.collection.objects.link(o2)
    n = np.empty(len(o2.data.vertices) * 3); cn = np.array([v.normal[:] for v in o2.data.vertices]);
    for v in o2.data.vertices: v.co.x = -v.co.x
    o2.data.flip_normals(); cn = cn * [-1, 1, 1]; o2.data.normals_split_custom_set_from_vertices(cn.tolist())
    for vg in o2.vertex_groups: vg.name = vg.name.replace('.L', '.R')
    bpy.ops.object.select_all(action='DESELECT'); o2.select_set(True); ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.join()

if __name__ == '__main__':
    reset(); build(); weights()
    os.makedirs(OUT, exist_ok=True); os.makedirs(SRC, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(SRC, 'personagem.blend')), compress=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(os.path.join(OUT, 'personagem.glb')), export_format='GLB', export_yup=True, export_skins=True, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_texcoords=False, export_materials='EXPORT', export_def_bones=False)
    print('ok', os.path.getsize(os.path.join(OUT, 'personagem.glb')) // 1024, 'KB', sum(len(o.data.polygons) for _, o, _ in PARTS), 'triângulos')
