# Builds rigged, animated, clothed pilgrims (man.glb, woman.glb) from MakeHuman's CC0 data.
# usage: python3 -I build_people.py <mh dir> <linen dir> <out dir>
#   <mh dir>/data: from github.com/makehumancommunity/makehuman, makehuman/data: 3dobjs/base.obj, rigs/default.mhskel,
#                  rigs/default_weights.mhw, animations/walks/walk1.bvh, targets/macrodetails/*-young.target
#   <mh dir>/sys:  the MakeHuman 1.x system assets zip, unpacked (skins, hair, eyes, eyebrows)
#   <linen dir>:   Poly Haven rough_linen, 1k JPGs (diff, nor_gl)
# Then, per file: gltf-transform simplify <f> <f> --ratio 0.3 --error 0.001 && gltf-transform webp <f> <f> --quality 85
import io, json, math, struct, sys
import numpy as np
from PIL import Image

MH, LINEN, OUT = sys.argv[1:4]
D, S = f'{MH}/data', f'{MH}/sys'
DM = 0.1  # MakeHuman works in decimetres; the game in metres

# ---------- reading ----------
def load_obj(path):
    v, vt, faces = [], [], []
    group = None
    for line in open(path):
        p = line.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': vt.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': group = p[1] if len(p) > 1 else None
        elif p[0] == 'f':
            idx = [q.split('/') for q in p[1:]]
            faces.append(([int(a[0]) - 1 for a in idx], [int(a[1]) - 1 if len(a) > 1 and a[1] else 0 for a in idx], group))
    return np.array(v, float), np.array(vt or [[0, 0]], float), faces

def load_target(path):
    rows = [l.split() for l in open(path) if l.strip() and not l.startswith('#')]
    if not rows: return np.zeros(0, int), np.zeros((0, 3))
    a = np.array(rows, float)
    return a[:, 0].astype(int), a[:, 1:4]

def load_mhclo(path):
    """Fitting of a clothing/hair/eye mesh to the base mesh: per vertex 3 base verts, weights and an offset."""
    refs, scales, obj = [], {}, None
    in_verts = False
    for line in open(path):
        p = line.split()
        if not p or p[0].startswith('#'): continue
        if p[0] == 'obj_file': obj = p[1]
        elif p[0] in ('x_scale', 'y_scale', 'z_scale'): scales[p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
        elif p[0] == 'verts': in_verts = True
        elif in_verts and len(p) == 9 and p[0].lstrip('-').isdigit(): refs.append([float(x) for x in p])
        elif in_verts and len(p) == 1 and p[0].isdigit(): refs.append([float(p[0]), 0, 0, 1, 0, 0, 0, 0, 0])
        elif in_verts and p[0] == 'delete_verts': in_verts = False
    return np.array(refs), scales, obj

base_v, base_vt, base_f = load_obj(f'{D}/3dobjs/base.obj')
skel = json.load(open(f'{D}/rigs/default.mhskel'))
mhw = json.load(open(f'{D}/rigs/default_weights.mhw'))['weights']

# ---------- one person ----------
def build(sex, mix, hair, skin_pngs, out_name):
    V = base_v.copy()
    for race, w in mix.items():
        idx, d = load_target(f'{D}/targets/macrodetails/{race}-{sex}-young.target')
        V[idx] += w * d
    # MakeHuman centres the body on the hips: stand it on the ground instead, soles at y = 0
    V[:, 1] -= min(V[i][1] for f in base_f if f[2] == 'body' for i in f[0])

    # Skeleton: every bone points straight along the world axes at rest, so a bone's rotation is its world turn
    joint = {n: V[ids].mean(0) for n, ids in skel['joints'].items()}
    names = list(skel['bones'])
    order, seen = [], set()
    def visit(n):
        if n in seen: return
        p = skel['bones'][n]['parent']
        if p: visit(p)
        seen.add(n); order.append(n)
    for n in names: visit(n)
    bi = {n: i for i, n in enumerate(order)}
    head = np.array([joint[skel['bones'][n]['head']] for n in order])
    tail = np.array([joint[skel['bones'][n]['tail']] for n in order])
    parent = [bi[skel['bones'][n]['parent']] if skel['bones'][n]['parent'] else -1 for n in order]

    # Per base vertex: bone weights
    vw = [[] for _ in range(len(V))]
    for b, lst in mhw.items():
        if b in bi:
            for vi, w in lst: vw[vi].append((w, bi[b]))
    def top4(lst):
        lst = sorted(lst, reverse=True)[:4] or [(1.0, bi['root'])]
        s = sum(w for w, _ in lst)
        j = [b for _, b in lst] + [0] * (4 - len(lst)); w = [x / s for x, _ in lst] + [0] * (4 - len(lst))
        return j, w
    dominant = [max(l)[1] if l else bi['root'] for l in vw]

    # Normals on the base mesh (smooth over uv seams)
    def vertex_normals(P, faces):
        N = np.zeros_like(P)
        for f in faces:
            ids = f[0]
            for k in range(1, len(ids) - 1):
                a, b, c = P[ids[0]], P[ids[k]], P[ids[k + 1]]
                n = np.cross(b - a, c - a)
                for i in (ids[0], ids[k], ids[k + 1]): N[i] += n
        return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)

    meshes = []  # (name, positions, normals, uvs, joints, weights, indices, material)
    def emit(name, P, N, UV, J, W, faces, material, uv_of=None):
        """faces index into P; uv_of(face, corner) gives the uv index; splits vertices at uv seams."""
        key, pos, nor, uv, jj, ww, ind = {}, [], [], [], [], [], []
        for f in faces:
            ids, tids = f[0], f[1]
            corner = []
            for k, vi in enumerate(ids):
                ti = tids[k] if UV is not None else 0
                kk = (vi, ti)
                if kk not in key:
                    key[kk] = len(pos)
                    pos.append(P[vi] * DM); nor.append(N[vi]); uv.append(UV[ti] if UV is not None else uv_of(vi)); jj.append(J[vi]); ww.append(W[vi])
                corner.append(key[kk])
            for k in range(1, len(corner) - 1): ind += [corner[0], corner[k], corner[k + 1]]
        meshes.append((name, np.array(pos, np.float32), np.array(nor, np.float32), np.array(uv, np.float32),
                       np.array(jj, np.uint16), np.array(ww, np.float32), np.array(ind, np.uint32), material))

    JW = [top4(l) for l in vw]
    BJ = [j for j, _ in JW]; BW = [w for _, w in JW]
    N = vertex_normals(V, [f for f in base_f if f[2] == 'body'])

    # Which bones the robe hides: the body under it is left out (cheaper, and nothing pokes through)
    torso = {'root', 'spine01', 'spine02', 'spine03', 'spine04', 'spine05', 'pelvis.L', 'pelvis.R', 'breast.L', 'breast.R',
             'clavicle.L', 'clavicle.R', 'shoulder01.L', 'shoulder01.R'}
    sleeves = {'upperarm01.L', 'upperarm01.R', 'upperarm02.L', 'upperarm02.R'}
    legs = {'upperleg01.L', 'upperleg01.R', 'upperleg02.L', 'upperleg02.R'}
    covered = {bi[b] for b in {'root', 'spine05', 'spine04', 'spine03', 'pelvis.L', 'pelvis.R'} | legs if b in bi}
    body = [f for f in base_f if f[2] == 'body' and not all(dominant[i] in covered for i in f[0])]
    emit('skin', V, N, base_vt, BJ, BW, body, 'skin')

    # Robe: the close-fitting helper over the torso and upper arms, let out a little; the skirt helper below the waist
    top_ok = {bi[b] for b in torso | sleeves if b in bi}
    tights = [f for f in base_f if f[2] == 'helper-tights' and all(dominant[i] in top_ok for i in f[0])]
    skirt = [f for f in base_f if f[2] == 'helper-skirt']
    cloth_faces = tights + skirt
    NC = vertex_normals(V, cloth_faces)
    VC = V.copy()
    tights_ids = {i for f in tights for i in f[0]}
    for i in tights_ids: VC[i] = V[i] + NC[i] * 0.25  # 2.5 cm looser than skin-tight
    centre = V[[i for f in cloth_faces for i in f[0]]].mean(0)
    def wrap_uv(i):  # the cloth goes round the body: wrap the weave round it
        x, y, z = VC[i] - centre
        return [math.atan2(x, z) / (2 * math.pi) * 6, y * 0.35]
    emit('robe', VC, NC, None, BJ, BW, cloth_faces, 'robe', uv_of=wrap_uv)

    # Hair, eyes and eyebrows: fitted to the shaped body through their mhclo files; weights blended from the same base verts
    def fitted(name, mhclo, material, flip_uv=False):
        refs, scales, objname = load_mhclo(mhclo)
        P, UV, faces = load_obj(mhclo.rsplit('/', 1)[0] + '/' + objname)
        sc = np.array([abs(V[scales[a][0]][k] - V[scales[a][1]][k]) / scales[a][2] if a in scales else 1 for k, a in enumerate('xyz')])
        r = refs[:, :3].astype(int); w = refs[:, 3:6]; d = refs[:, 6:9]
        Pf = (V[r] * w[:, :, None]).sum(1) + d * sc
        J, W = [], []
        for k in range(len(Pf)):
            acc = {}
            for m in range(3):
                for wt, b in vw[r[k, m]]: acc[b] = acc.get(b, 0) + wt * w[k, m]
            j, ww_ = top4([(x, b) for b, x in acc.items() if x > 0])
            J.append(j); W.append(ww_)
        Nf = vertex_normals(Pf, faces)
        emit(name, Pf, Nf, UV, J, W, faces, material)
    fitted('hair', f'{S}/hair/{hair}/{hair}.mhclo', 'hair')
    fitted('eyes', f'{S}/eyes/low-poly/low-poly.mhclo', 'eyes')
    fitted('brows', f'{S}/eyebrows/eyebrow001/eyebrow001.mhclo', 'brows')

    # ---------- animation: retarget the CC0 MakeHuman walk by bone directions ----------
    rest_dir = tail - head
    rest_dir /= np.linalg.norm(rest_dir, axis=1, keepdims=True) + 1e-9
    def swing(u, v):  # quaternion turning direction u onto v
        u = u / np.linalg.norm(u); v = v / np.linalg.norm(v)
        c = np.dot(u, v)
        if c < -0.9999: return np.array([1.0, 0, 0, 0])
        ax = np.cross(u, v); q = np.array([ax[0], ax[1], ax[2], 1 + c])
        return q / np.linalg.norm(q)
    def qmul(a, b):
        x1, y1, z1, w1 = a; x2, y2, z2, w2 = b
        return np.array([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
                         w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2])
    def qinv(q): return np.array([-q[0], -q[1], -q[2], q[3]])
    def qrot(q, v): return qmul(qmul(q, np.array([*v, 0.0])), qinv(q))[:3]
    def pose(dirs):
        """dirs: bone name -> wanted world direction. Bones not named keep their parent's turn. Returns local quaternions."""
        world = [None] * len(order); local = []
        for i, n in enumerate(order):
            pw = world[parent[i]] if parent[i] >= 0 else np.array([0, 0, 0, 1.0])
            world[i] = swing(rest_dir[i], dirs[n]) if n in dirs else pw
            local.append(qmul(qinv(pw), world[i]))
        return np.array(local)

    # The walk: parse the BVH, find each joint's place per frame (Z up there, Y up here)
    txt = open(f'{D}/animations/walks/walk1.bvh').read().split('MOTION')
    joints, stack, chans = [], [], []
    toks = txt[0].split()
    i = 0
    while i < len(toks):
        t = toks[i]
        if t in ('ROOT', 'JOINT'):
            joints.append({'name': toks[i + 1], 'parent': stack[-1] if stack else -1}); i += 2
        elif t == 'End':
            joints.append({'name': None, 'parent': stack[-1]}); i += 2
        elif t == '{': stack.append(len(joints) - 1); i += 1
        elif t == '}': stack.pop(); i += 1
        elif t == 'OFFSET': joints[-1]['off'] = np.array([float(x) for x in toks[i + 1:i + 4]]); i += 4
        elif t == 'CHANNELS':
            n = int(toks[i + 1]); joints[-1]['ch'] = toks[i + 2:i + 2 + n]; i += 2 + n
        else: i += 1
    lines = [l for l in txt[1].strip().splitlines() if l.strip()]
    frames = int(lines[0].split()[1]); ft = float(lines[1].split()[2])
    data = np.array([[float(x) for x in l.split()] for l in lines[2:2 + frames]])
    def rot(axis, deg):
        a = math.radians(deg); c, s = math.cos(a), math.sin(a)
        return {'X': np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), 'Y': np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]), 'Z': np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[axis]
    zup = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]])  # (x, y, z) Z-up -> (x, z, -y) Y-up
    def positions(frame):
        out, mats, col = {}, {}, 0
        for k, j in enumerate(joints):
            R, T = np.eye(3), j['off'].copy()
            for c in j.get('ch', []):
                val = frame[col]; col += 1
                if c.endswith('position'): T['XYZ'.index(c[0])] = val if j['parent'] < 0 else T['XYZ'.index(c[0])]
                else: R = R @ rot(c[0], val)
            if j['parent'] < 0: mats[k] = (R, T)
            else:
                PR, PT = mats[j['parent']]; mats[k] = (PR @ R, PT + PR @ T)
            out[j['name'] or f'end{k}'] = zup @ mats[k][1]
        return out
    P0 = [positions(f) for f in data]
    rest_bvh = positions(np.zeros(data.shape[1]))  # all channels zero: the walk's own resting pose
    def bvh_turn(p, a, b):  # how far this segment has turned from its resting direction, as a quaternion
        return swing(rest_bvh[b] - rest_bvh[a], p[b] - p[a])
    # Which segment of the walk turns each of our bones (each takes the segment's turn away from rest)
    take = {
        'upperleg01.L': ('UpLeg_L', 'LoLeg_L'), 'upperleg02.L': ('UpLeg_L', 'LoLeg_L'), 'lowerleg01.L': ('LoLeg_L', 'Foot_L'), 'lowerleg02.L': ('LoLeg_L', 'Foot_L'), 'foot.L': ('Foot_L', 'Toe_L'),
        'upperleg01.R': ('UpLeg_R', 'LoLeg_R'), 'upperleg02.R': ('UpLeg_R', 'LoLeg_R'), 'lowerleg01.R': ('LoLeg_R', 'Foot_R'), 'lowerleg02.R': ('LoLeg_R', 'Foot_R'), 'foot.R': ('Foot_R', 'Toe_R'),
        'upperarm01.L': ('UpArm_L', 'LoArm_L'), 'upperarm02.L': ('UpArm_L', 'LoArm_L'), 'lowerarm01.L': ('LoArm_L', 'Hand_L'), 'lowerarm02.L': ('LoArm_L', 'Hand_L'),
        'spine05': ('Spine1', 'Spine2'), 'spine04': ('Spine1', 'Spine2'), 'spine03': ('Spine2', 'Spine3'), 'spine02': ('Spine2', 'Spine3'), 'spine01': ('Spine3', 'Neck'),
        'neck01': ('Neck', 'Head'), 'neck02': ('Neck', 'Head'), 'neck03': ('Neck', 'Head'),
    }
    # Which way is forward in the walk: the toes point that way
    fwd = np.mean([P0[0]['Toe_L'] - P0[0]['Foot_L'], P0[0]['Toe_R'] - P0[0]['Foot_R']], 0); fwd[1] = 0
    turn = math.atan2(fwd[0], fwd[2])  # angle from +Z, our forward
    cs, sn = math.cos(-turn), math.sin(-turn)
    face = np.array([[cs, 0, sn], [0, 1, 0], [-sn, 0, cs]])
    # The right hand carries the lantern out in front; the left arm swings with the walk
    lantern = {'upperarm01.R': np.array([-0.15, -1, 0.2]), 'upperarm02.R': np.array([-0.15, -1, 0.2]),
               'lowerarm01.R': np.array([-0.05, -0.6, 1.0]), 'lowerarm02.R': np.array([-0.05, -0.6, 1.0]), 'wrist.R': np.array([-0.05, -0.6, 1.0])}
    walk_q, hip_y = [], []
    for p in P0:
        # Limbs copy the walk's directions; the spine and neck copy only its turn, as ours lean forward at rest
        dirs = {n: face @ (qrot(bvh_turn(p, a, b), rest_dir[bi[n]]) if n.startswith(('spine', 'neck')) else p[b] - p[a])
                for n, (a, b) in take.items() if n in bi}
        dirs.update(lantern)
        walk_q.append(pose(dirs))
    # Size the walk to this body by leg length (hip to ankle)
    leg = lambda p: np.linalg.norm(p['UpLeg_L'] - p['LoLeg_L']) + np.linalg.norm(p['LoLeg_L'] - p['Foot_L'])
    k = (np.linalg.norm(head[bi['upperleg01.L']] - head[bi['lowerleg01.L']]) + np.linalg.norm(head[bi['lowerleg01.L']] - head[bi['foot.L']])) / np.mean([leg(p) for p in P0])
    hip_y = np.array([p['Root'][1] for p in P0])
    bob = (hip_y - hip_y.mean()) * k
    # How far the walk carries the body per second, so the game can match the steps to the speed
    # The walk is in place: each foot travels back one step while it stands, so a cycle covers twice that reach
    reach = np.ptp([(face @ (p['Foot_L'] - p['Root']))[2] for p in P0])
    walk_speed = 2 * reach * k * DM / (ft * frames)
    print('  leg scale', round(k, 3), 'reach dm', round(reach * k, 2), 'bob dm', round(np.ptp(bob), 3))
    # Standing: arms hanging, the lantern held out
    idle = {'upperarm01.L': np.array([0.12, -1, 0.04]), 'upperarm02.L': np.array([0.12, -1, 0.04]),
            'lowerarm01.L': np.array([0.06, -1, 0.18]), 'lowerarm02.L': np.array([0.06, -1, 0.18])}
    for n in ('upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02'):
        for s in 'LR': idle[f'{n}.{s}'] = np.array([0.04 if s == 'L' else -0.04, -1, 0])
    idle.update(lantern)
    idle_q = pose(idle)

    # ---------- write the GLB ----------
    write_glb(f'{OUT}/{out_name}.glb', order, head, parent, meshes, skin_pngs, walk_q, bob, ft, idle_q, walk_speed, bi)
    print(out_name, 'bones', len(order), 'tris', sum(len(m[6]) // 3 for m in meshes), 'walk m/s', round(walk_speed, 2), 'height m', round((V[:, 1].max() - V[:, 1].min()) * DM, 2))


def write_glb(path, order, head, parent, meshes, skin_pngs, walk_q, bob, ft, idle_q, walk_speed, bi):
    bin_ = bytearray(); views, accs = [], []
    def add(arr, target=None, typ='VEC3', comp=5126, minmax=False):
        b = arr.tobytes()
        while len(bin_) % 4: bin_.append(0)
        views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(b), **({'target': target} if target else {})})
        bin_.extend(b)
        a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(arr), 'type': typ}
        if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a)
        return len(accs) - 1
    def add_image(img, fmt):
        buf = io.BytesIO(); img.save(buf, fmt, **({'quality': 85} if fmt == 'JPEG' else {'optimize': True}))
        b = buf.getvalue()
        while len(bin_) % 4: bin_.append(0)
        views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(b)}); bin_.extend(b)
        images.append({'bufferView': len(views) - 1, 'mimeType': 'image/jpeg' if fmt == 'JPEG' else 'image/png'})
        textures.append({'source': len(images) - 1, 'sampler': 0})
        return len(textures) - 1
    images, textures = [], []
    # Skin: the dark and light CC0 skins blended to a warm brown
    a = Image.open(skin_pngs[0]).convert('RGB').resize((1024, 1024), Image.LANCZOS)
    b = Image.open(skin_pngs[1]).convert('RGB').resize((1024, 1024), Image.LANCZOS)
    t_skin = add_image(Image.blend(a, b, 0.45), 'JPEG')
    lin = Image.open(f'{LINEN}/rough_linen_diff.jpg').convert('L').resize((512, 512), Image.LANCZOS)
    lin = lin.point(lambda v: int(150 + v * 105 / 255)).convert('RGB')  # pale weave, tinted per person in the game
    t_lin = add_image(lin, 'JPEG')
    t_linN = add_image(Image.open(f'{LINEN}/rough_linen_nor_gl.jpg').convert('RGB').resize((512, 512), Image.LANCZOS), 'JPEG')
    mats = {
        'skin': {'name': 'skin', 'pbrMetallicRoughness': {'baseColorTexture': {'index': t_skin}, 'metallicFactor': 0, 'roughnessFactor': 0.62}},
        'robe': {'name': 'robe', 'pbrMetallicRoughness': {'baseColorTexture': {'index': t_lin}, 'metallicFactor': 0, 'roughnessFactor': 0.95}, 'normalTexture': {'index': t_linN, 'scale': 0.6}, 'doubleSided': True},
    }
    for key, png, mode in (('hair', HAIR_PNG[0], 'MASK'), ('brows', f'{S}/eyebrows/eyebrow001/eyebrow001.png', 'MASK'), ('eyes', f'{S}/eyes/materials/brown_eye.png', None)):
        img = Image.open(png).convert('RGBA' if mode else 'RGB'); img.thumbnail((512, 512), Image.LANCZOS)
        t = add_image(img, 'PNG' if mode else 'JPEG')
        tint = [0.25, 0.2, 0.18, 1] if key == 'hair' else [1, 1, 1, 1]  # black hair
        mats[key] = {'name': key, 'pbrMetallicRoughness': {'baseColorTexture': {'index': t}, 'baseColorFactor': tint, 'metallicFactor': 0, 'roughnessFactor': 0.3 if key == 'eyes' else 0.8},
                     **({'alphaMode': 'MASK', 'alphaCutoff': 0.3, 'doubleSided': True} if mode else {})}
    mat_list = list(mats); materials = [mats[k] for k in mat_list]

    nodes, gl_meshes = [], []
    for i, n in enumerate(order):
        t = head[i] - (head[parent[i]] if parent[i] >= 0 else 0)
        nodes.append({'name': n, 'translation': (t * DM).tolist()})
    for i in range(len(order)):
        kids = [k for k in range(len(order)) if parent[k] == i]
        if kids: nodes[i]['children'] = kids
    ibm = np.array([np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [*(-head[i] * DM), 1]], np.float32).flatten() for i in range(len(order))], np.float32)
    skin = {'joints': list(range(len(order))), 'inverseBindMatrices': add(ibm, typ='MAT4'), 'skeleton': bi['root']}
    for name, P, N, UV, J, W, I, mat in meshes:
        prim = {'attributes': {'POSITION': add(P, 34962, minmax=True), 'NORMAL': add(N, 34962), 'TEXCOORD_0': add(UV * [1, -1] + [0, 1], 34962, 'VEC2'),
                               'JOINTS_0': add(J, 34962, 'VEC4', 5123), 'WEIGHTS_0': add(W, 34962, 'VEC4')},
                'indices': add(I, 34963, 'SCALAR', 5125), 'material': mat_list.index(mat)}
        gl_meshes.append({'name': name, 'primitives': [prim]})
        nodes.append({'name': name, 'mesh': len(gl_meshes) - 1, 'skin': 0})
    root_nodes = [bi['root']] + list(range(len(order), len(nodes)))

    anims = []
    def clip(name, qs, times, bob_y=None):
        ch, sm = [], []
        tacc = add(np.array(times, np.float32), typ='SCALAR', minmax=True)
        for i in range(len(order)):
            q = np.array([f[i] for f in qs], np.float32)
            if np.allclose(q, [0, 0, 0, 1], atol=1e-4): continue
            sm.append({'input': tacc, 'output': add(q, typ='VEC4'), 'interpolation': 'LINEAR'})
            ch.append({'sampler': len(sm) - 1, 'target': {'node': i, 'path': 'rotation'}})
        if bob_y is not None:
            base_t = np.array(nodes[bi['root']]['translation'], np.float32)
            tr = np.array([base_t + [0, y * DM, 0] for y in bob_y], np.float32)
            sm.append({'input': tacc, 'output': add(tr), 'interpolation': 'LINEAR'})
            ch.append({'sampler': len(sm) - 1, 'target': {'node': bi['root'], 'path': 'translation'}})
        anims.append({'name': name, 'channels': ch, 'samplers': sm})
    clip('walk', walk_q, [k * ft for k in range(len(walk_q))], bob)
    clip('idle', [idle_q, idle_q], [0, 1])

    gltf = {'asset': {'version': '2.0', 'generator': 'hill-trek build_people.py (MakeHuman CC0 data)'},
            'scene': 0, 'scenes': [{'nodes': root_nodes, 'extras': {'walkSpeed': walk_speed}}], 'nodes': nodes, 'meshes': gl_meshes, 'skins': [skin],
            'materials': materials, 'textures': textures, 'images': images, 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
            'animations': anims, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}]}
    js = json.dumps(gltf, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    while len(bin_) % 4: bin_.append(0)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)


SK = f'{S}/skins'
HAIR_PNG = [f'{S}/hair/short02/short02_diffuse.png']
build('male', {'caucasian': 0.45, 'african': 0.35, 'asian': 0.2}, 'short02',
      (f'{SK}/young_african_male/young_darkskinned_male_diffuse.png', f'{SK}/young_caucasian_male/young_lightskinned_male_diffuse.png'), 'man')
HAIR_PNG = [f'{S}/hair/braid01/braid01_diffuse.png']
build('female', {'caucasian': 0.45, 'african': 0.35, 'asian': 0.2}, 'braid01',
      (f'{SK}/young_african_female/young_darkskinned_female_diffuse.png', f'{SK}/young_caucasian_female/young_lightskinned_female_diffuse.png'), 'woman')
