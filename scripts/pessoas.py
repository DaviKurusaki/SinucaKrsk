"""Converte personagens do Microsoft Rocketbox (licença MIT) para o esqueleto do SinucaKrsk.

Uso: python3 scripts/pessoas.py <pasta do microsoft-rocketbox> [nomes...]
Cada pessoa vira `pessoas/<id>.bin` (malha, pesos, expressões e oclusão, em gzip) e texturas AVIF: cor e detalhe (normal em RG, brilho em B).
As articulações vão para as medidas do esqueleto do jogo, para que todas as animações sirvam sem mudança.
"""
import bpy, glob, gzip, json, os, struct, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); PUB = os.path.join(ROOT, 'apps/web/public/modelos'); OUT = os.path.join(PUB, 'pessoas')
# ordem = índice em `look.pessoa`, a partir de 1
GENTE = ['Male_Adult_02', 'Male_Adult_17', 'Male_Adult_04', 'Male_Adult_01', 'Male_Adult_05', 'Male_Adult_06', 'Male_Adult_08', 'Male_Adult_11', 'Male_Adult_12', 'Male_Adult_16', 'Male_Adult_20', 'Business_Male_04', 'Business_Male_06', 'Delivery_Male_01',
         'Female_Adult_01', 'Female_Adult_03', 'Female_Adult_04', 'Female_Adult_05', 'Female_Adult_08', 'Female_Adult_13', 'Female_Adult_15', 'Female_Adult_17']
MORPHS = {'piscaL': 'AK_09_EyeBlinkLeft', 'piscaR': 'AK_10_EyeBlinkRight', 'boca': 'AK_25_JawOpen', 'aa': 'AA_VI_10_aa', 'oh': 'AA_VI_13_O', 'ih': 'AA_VI_12_I', 'sorriso': 'AU_12_LipCornerPuller', 'bravo': 'AU_04_BrowLowerer', 'susto': 'AU_02_OuterBrowRaiser', 'bico': 'AU_18_LipPuckerer', 'triste': 'AU_15_LipCornerDepressor', 'olho': 'AU_44_Squint'}

# marcas escritas na roupa: retângulo na textura do corpo onde o desenho claro vira a cor do tecido
LIMPA = {'Male_Adult_17': [(1066, 1018, 1150, 1060)]}
def limpa(im, name):
    a = np.asarray(im).copy()
    for x0, y0, x1, y1 in LIMPA.get(name, []):
        q = a[y0:y1, x0:x1].astype(float); m = q.min(-1) > 46
        for _ in range(3): m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
        dark = q[(q.max(-1) < 46) & ~m]; q[m] = dark[np.random.default_rng(1).integers(0, len(dark), m.sum())]; a[y0:y1, x0:x1] = q.astype('u1')
    return Image.fromarray(a)

# ---------------------------------------------------------------- esqueleto do jogo
def game_rest():
    f = open(os.path.join(PUB, 'personagem.glb'), 'rb'); f.read(12); n, _ = struct.unpack('<II', f.read(8)); N = json.loads(f.read(n))['nodes']; par = {c: i for i, q in enumerate(N) for c in q.get('children', [])}
    def M(i):
        q = N[i]; m = np.eye(4); x, y, z, w = q.get('rotation', [0, 0, 0, 1]); R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        m[:3, :3] = R * np.array(q.get('scale', [1, 1, 1])); m[:3, 3] = q.get('translation', [0, 0, 0]); return M(par[i]) @ m if i in par else m
    return {q['name'].replace('.', ''): M(i)[:3, 3] for i, q in enumerate(N) if 'mesh' not in q and 'name' in q}
G = game_rest()

RB = {'Pelvis': 'hips', 'Spine': 'spine', 'Spine1': 'spine', 'Spine2': 'chest', 'Neck': 'neck', 'Head': 'head'}
for s in 'LR':
    RB |= {f'{s} Clavicle': 'clav' + s, f'{s} UpperArm': 'uarm' + s, f'{s} Forearm': 'farm' + s, f'{s} Hand': 'hand' + s, f'{s} Thigh': 'thigh' + s, f'{s} Calf': 'shin' + s, f'{s} Foot': 'foot' + s, f'{s} Toe0': 'toe' + s, s + 'Eye': 'eye' + s}
    for k in range(5):
        for j, c in enumerate('abc'): RB[f'{s} Finger{k}{j or ""}'] = f'f{k}{c}{s}'
NAMES = ['hips', 'spine', 'chest', 'neck', 'head'] + [a + s for s in 'LR' for a in ['clav', 'uarm', 'farm', 'hand', 'thigh', 'shin', 'foot', 'toe', 'eye', 'tw'] + [f'f{k}{c}' for k in range(5) for c in 'abc']]
IX = {n: i for i, n in enumerate(NAMES)}
unit = lambda q: q / np.linalg.norm(q)
def turn(a, b):
    a, b = unit(a), unit(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
def along(a, b, k, lat):
    """Leva a direção a para b, estica por k no comprimento e por lat na largura."""
    d = unit(a); return turn(a, b) @ (np.eye(3) * lat + np.outer(d, d) * (k - lat))

def convert(src, idx, name):
    bpy.ops.wm.read_factory_settings(use_empty=True); d = glob.glob(f'{src}/Assets/Avatars/*/{name}')[0]; bpy.ops.import_scene.fbx(filepath=f'{d}/Export/{name}_facial.fbx')
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); ob = next(o for o in bpy.data.objects if o.type == 'MESH'); me = ob.data; Y = lambda q: np.stack([q[..., 0], q[..., 2], -q[..., 1]], -1)
    W = np.array(ob.matrix_world); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); P = Y(co @ W[:3, :3].T + W[:3, 3]); AW = np.array(arm.matrix_world); J = {b.name[6:]: Y(AW[:3, :3] @ np.array(b.head_local) + AW[:3, 3]) for b in arm.data.bones}
    s = G['head'][1] / J['Head'][1]; ys = [0, J['L Thigh'][1], J['L UpperArm'][1], J['Neck'][1], J['Head'][1]]; yt = [0, G['thighL'][1], 1.405, 1.487, G['head'][1] - .004]
    def trunk(q):
        y = q[..., 1]; o = q * s; o[..., 1] = np.where(y > ys[-1], yt[-1] + (y - ys[-1]) * s, np.interp(y, ys, yt)); o[..., 2] += np.interp(y, [J['L Thigh'][1], J['Spine2'][1], J['Neck'][1], J['Head'][1]], [0, -.006, -.010, G['head'][2] - J['Head'][2] * s]); return o
    rest = {n: G[n].copy() for n in G}; T = {}
    for S, sg in (('L', 1), ('R', -1)):
        sh = trunk(J[f'{S} UpperArm'][None])[0]; mv = sh - G['uarm' + S]; up = J[f'{S} Forearm'] - J[f'{S} UpperArm']; fo = J[f'{S} Hand'] - J[f'{S} Forearm']; gu = G['farm' + S] - G['uarm' + S]; gf = G['hand' + S] - G['farm' + S]
        for n in rest:
            if n[-1] == S and (n[:-1] in ('uarm', 'farm', 'hand') or n[0] == 'f' and n[1].isdigit()): rest[n] = G[n] + mv
        rest['clav' + S] = trunk(J[f'{S} Clavicle'][None])[0]
        T[f'{S} UpperArm'] = (J[f'{S} UpperArm'], rest['uarm' + S], along(up, gu, np.linalg.norm(gu) / np.linalg.norm(up), s)); T[f'{S} Forearm'] = (J[f'{S} Forearm'], rest['farm' + S], along(fo, gf, np.linalg.norm(gf) / np.linalg.norm(fo), s))
        # mão: base formada pelas juntas dos dedos nos dois esqueletos
        def basis(h, f): a = unit(sum(f) / 4 - h); l = f[0] - f[3]; l = unit(l - a * (l @ a)); return np.stack([a, l, np.cross(a, l)], 1)
        hb = basis(J[f'{S} Hand'], [J[f'{S} Finger{k}'] for k in (1, 2, 3, 4)]); hg = basis(rest['hand' + S], [rest[f'f{k}a{S}'] for k in (1, 2, 3, 4)]); k_ = np.linalg.norm(rest['f2a' + S] - rest['hand' + S]) / np.linalg.norm(J[f'{S} Finger2'] - J[f'{S} Hand']); RH = hg @ hb.T
        T[f'{S} Hand'] = (J[f'{S} Hand'], rest['hand' + S], RH * k_)
        for k in range(5):
            for j in range(3):
                a = f'{S} Finger{k}{j or ""}'; n = f'f{k}{"abc"[j]}{S}'
                if j < 2: da = J[f'{S} Finger{k}{j + 1}'] - J[a]; db = rest[f'f{k}{"abc"[j + 1]}{S}'] - rest[n]; L = along(RH @ da, db, np.linalg.norm(db) / np.linalg.norm(da), k_ * .97) @ RH
                T[a] = (J[a], rest[n], L)
        th = J[f'{S} Calf'] - J[f'{S} Thigh']; ca = J[f'{S} Foot'] - J[f'{S} Calf']; gt = G['shin' + S] - G['thigh' + S]; gc = G['foot' + S] - G['shin' + S]
        T[f'{S} Thigh'] = (J[f'{S} Thigh'], G['thigh' + S], along(th, gt, np.linalg.norm(gt) / np.linalg.norm(th), s)); T[f'{S} Calf'] = (J[f'{S} Calf'], G['shin' + S], along(ca, gc, np.linalg.norm(gc) / np.linalg.norm(ca), s))
        t = J[f'{S} Toe0'] - J[f'{S} Foot']; g = G['toe' + S] - G['foot' + S]; an = np.arctan2(g[0], g[2]) - np.arctan2(t[0], t[2]); c, q = np.cos(an), np.sin(an); F = np.array([[c, 0, q], [0, 1, 0], [-q, 0, c]]) @ np.diag([s, .855, s]); T[f'{S} Foot'] = T[f'{S} Toe0'] = (J[f'{S} Foot'], G['foot' + S], F)
    # pesos
    vg = [g.name[6:] for g in ob.vertex_groups]; nv = len(P); full = {}; raw = np.zeros((nv, len(vg)))
    for i, v in enumerate(me.vertices):
        for g in v.groups: raw[i, g.group] = g.weight
    raw /= raw.sum(1, keepdims=True); tr = trunk(P); eps = 1e-3; H = np.stack([(trunk(P + e * eps) - tr) / eps for e in np.eye(3)], -1); X = np.zeros((nv, 3)); L = np.zeros((nv, 3, 3)); wt = np.zeros((nv, len(NAMES)))
    for i, n in enumerate(vg):
        w = raw[:, i]
        if not w.any(): continue
        if n in T: a, b, M = T[n]; X += w[:, None] * (b + (P - a) @ M.T); L += w[:, None, None] * M
        else: X += w[:, None] * tr; L += w[:, None, None] * H
        if n == 'Spine': wt[:, IX['hips']] += w * .35; wt[:, IX['spine']] += w * .65
        elif n == 'Spine1': wt[:, IX['spine']] += w * .55; wt[:, IX['chest']] += w * .45
        elif n[2:] == 'Forearm':
            # torção do punho cresce ao longo do antebraço
            S = n[0]; a, b = rest['farm' + S], rest['hand' + S]; t = np.clip(((b + (P - T[f'{S} Hand'][0]) @ T[n][2].T - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); t = np.clip((t - .15) / .75, 0, 1); wt[:, IX['farm' + S]] += w * (1 - t); wt[:, IX['tw' + S]] += w * t
        else: wt[:, IX[RB.get(n, 'head')]] += w
    order = np.argsort(-wt, 1)[:, :4]; w4 = np.take_along_axis(wt, order, 1); w4 /= w4.sum(1, keepdims=True); jw = np.round(w4 * 255).astype(int); jw[:, 0] += 255 - jw.sum(1)
    for S in 'LR': rest['tw' + S] = rest['farm' + S].copy(); rest['eye' + S] = trunk(J[S + 'Eye'][None])[0]
    nw = np.linalg.inv(L).transpose(0, 2, 1); keys = {}
    for k, q in MORPHS.items():
        kb = me.shape_keys.key_blocks[q]; o = np.empty(nv * 3); kb.data.foreach_get('co', o); dl = Y((o.reshape(-1, 3) - co) @ W[:3, :3].T); keys[k] = np.einsum('nij,nj->ni', L, dl)
    # sombra de contato por vértice: quanto do céu cada ponto enxerga
    bvh = BVHTree.FromPolygons([Vector(q) for q in X], [tuple(p.vertices) for p in me.polygons if 'opacity' not in me.materials[p.material_index].name]); vn = np.zeros((nv, 3)); tri = np.array([p.vertices[:] for p in me.polygons]); fn = np.cross(X[tri[:, 1]] - X[tri[:, 0]], X[tri[:, 2]] - X[tri[:, 0]])
    for k in range(3): np.add.at(vn, tri[:, k], fn)
    vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12; rg = np.random.default_rng(3); N = 72; i_ = np.arange(N) + .5; ph = np.pi * (1 + 5 ** .5) * i_; ct = np.sqrt(1 - i_ / N); st = np.sqrt(1 - ct ** 2); hemi = np.stack([np.cos(ph) * st, np.sin(ph) * st, ct], 1); ao = np.ones(nv)
    for i in range(nv):
        n = vn[i]; t = unit(np.cross(n, [0, 1, 0] if abs(n[1]) < .9 else [1, 0, 0])); b = np.cross(n, t); o = Vector(X[i] + n * .0012); hit = 0
        for q in hemi: r = bvh.ray_cast(o, Vector(t * q[0] + b * q[1] + n * q[2]), .30); hit += 0 if r[0] is None else 1 - r[3] / .30
        ao[i] = 1 - hit / N
    # malhas: rosto, corpo e fios com transparência, separados por UV e normal
    uv = me.uv_layers[0].data; cn = np.array([c.vector[:] for c in me.corner_normals]); cn = Y(cn @ np.linalg.inv(W[:3, :3])); parts = []; blob = b''
    def push(a):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4); o = len(blob); blob += a.tobytes(); return o
    for kind in ('head', 'body', 'opacity'):
        seen = {}; ix = []; V = []; U = []; NN = []
        for p in me.polygons:
            if not me.materials[p.material_index].name.lower().endswith(kind): continue
            for l in p.loop_indices:
                v = me.loops[l].vertex_index; u = uv[l].uv; n = unit(nw[v] @ cn[l]); key = (v, round(u[0], 5), round(u[1], 5), *np.round(n, 1)); i = seen.get(key)
                if i is None: i = seen[key] = len(V); V.append(v); U.append((u[0], u[1])); NN.append(n)
                ix.append(i)
        if not ix: continue
        V = np.array(V); part = {'k': kind, 'nv': len(V), 'ni': len(ix), 'p': push(np.round(X[V] * 16000).astype('<i2')), 'n': push(np.round(np.array(NN) * 127).astype('i1')), 'u': push(np.round(np.clip(np.array(U), -.5, 1.5) * 20000).astype('<i2')), 'j': push(order[V].astype('u1')), 'w': push(jw[V].astype('u1')), 'a': push(np.round(ao[V] * 255).astype('u1')), 'i': push(np.array(ix, '<u2')), 'm': {}}
        for k, q in keys.items():
            q = q[V]; mv_ = np.where(np.abs(q).max(1) > 6e-5)[0]
            if len(mv_): part['m'][k] = [len(mv_), push(mv_.astype('<u2')), push(np.round(q[mv_] * 30000).astype('<i2'))]
        parts.append(part)
    # cor da pele de referência: mediana das bochechas
    tx = lambda k: next((x for x in glob.glob(f'{d}/Textures/*_{k}.tga')), None); head = np.asarray(Image.open(tx('head_color')).convert('RGB')) / 255.; ck = [vg.index(n) for n in ('LCheek', 'RCheek') if n in vg]; sel = np.where(raw[:, ck].sum(1) > .4)[0]; q = np.array([uv[l].uv[:] for p in me.polygons for l in p.loop_indices if me.loops[l].vertex_index in set(sel) and me.materials[p.material_index].name.endswith('head')]); ref = np.median(head[np.clip(((1 - q[:, 1]) * 2047).astype(int), 0, 2047), np.clip((q[:, 0] * 2047).astype(int), 0, 2047)], 0)
    meta = {'nome': name, 'bones': NAMES, 'rest': {n: np.round(rest[n], 5).tolist() for n in NAMES}, 'pele': np.round(ref, 4).tolist(), 'parts': parts}; js = json.dumps(meta, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); os.makedirs(OUT, exist_ok=True)
    open(f'{OUT}/{idx}.bin', 'wb').write(gzip.compress(struct.pack('<I', len(js)) + js + blob, 9, mtime=0)); size = os.path.getsize(f'{OUT}/{idx}.bin')
    for kind in [p['k'] for p in parts]:
        c = Image.open(tx(kind + '_color')); o = f'{OUT}/{idx}-{kind}'
        if kind == 'opacity':
            c = c.convert('RGBA'); a = np.asarray(c).astype(float); m = a[..., 3:] / 255; col = a[..., :3].copy(); mean = (col * m).sum((0, 1)) / max(1, m.sum()); c = Image.fromarray(np.concatenate([col * np.minimum(1, m * 3) + mean * (1 - np.minimum(1, m * 3)), a[..., 3:]], -1).astype('u1')); c.thumbnail((1024, 1024), Image.LANCZOS); c.save(o + '.avif', quality=62, speed=4)
        else:
            c = c.convert('RGB'); c = limpa(c, name) if kind == 'body' else c; c.save(o + '.avif', quality=64 if kind == 'head' else 58, speed=4); R = 2048 if kind == 'head' else 1024; n = np.asarray(Image.open(tx(kind + '_normal')).convert('RGB').resize((R, R), Image.LANCZOS)); sp = np.asarray(Image.open(tx(kind + '_specular')).convert('L').resize((R, R), Image.LANCZOS)); Image.fromarray(np.stack([n[..., 0], n[..., 1], sp], -1)).save(o + '-n.avif', quality=62, subsampling='4:4:4', speed=4)
        size += sum(os.path.getsize(f) for f in glob.glob(o + '*.avif'))
    print(f'>> {idx} {name}: {sum(p["ni"] for p in parts) // 3} triângulos, {size // 1024} KB, pele {np.round(ref, 2)}', flush=True)

if __name__ == '__main__':
    for i, n in enumerate(GENTE, 1):
        if len(sys.argv) < 3 or n in sys.argv[2:]: convert(sys.argv[1], i, n)
