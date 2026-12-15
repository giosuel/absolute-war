"""
Bakes Quaternius' Toon Shooter characters (CC0) into the game's vertex-animation files.

    PYTHONPATH=<a site-packages with numpy> blender -b --factory-startup --disable-autoexec \
        --python-use-system-env --python tools/bake-soldiers.py -- <kit glTF folder> public/models

(Blender's glTF importer needs numpy; distribution builds of Blender bring their own, system
packages may not, hence the PYTHONPATH. `--disable-autoexec` keeps scripts inside the files off.)

For each character it drops the spare weapons, decimates the rest to each level of detail in LODS
(before the armature, so every frame has the same topology), samples its clips and writes one
`.vat` file:

    header   'AWV1', u32 vertices V, u32 indices I, u32 clips C, u32 levels of detail L,
             f32 x 3 box min, f32 x 3 box size
    clips    C x (u32 first frame, u32 frames, f32 seconds per loop)
    lods     L x (u32 first index, u32 index count)
    indices  u16 x I (padded to 4 bytes)
    colour   u8 x 4 per vertex: sRGB colour and its kind (0 fixed, 1 armour, 2 glow, 3 cloth)
    frames   u16 x 4 per vertex per frame, frame-major: the position within the box (0-65535 on
             each axis) and the normal, octahedral, 8 bits per component (x low, y high)

The frames go straight into an RGBA16UI texture: one texel per vertex and frame.

Coordinates are the game's: y up, facing -z, feet at y = 0; the soldier is HEIGHT units tall.
"""

import math
import os
import struct
import sys

import bmesh
import bpy
import mathutils

FIXED, ARMOUR, GLOW, CLOTH = 0, 1, 2, 3
# Levels of detail as (triangles, how much more of the head to keep): near, and for big crowds,
# where soldiers are a few pixels tall and mostly seen from behind, as helmets.
LODS = ((3000, 1), (1000, 3))
HEIGHT = 1.8
SHARP = math.radians(65)
SCALE = {}
SPARE = {
    'GrenadeLauncher', 'Knife_1', 'Knife_2', 'Pistol', 'Revolver', 'Revolver_Small', 'RocketLauncher',
    'ShortCannon', 'Shotgun', 'Shovel', 'SMG', 'Sniper', 'Sniper_2', 'Icosphere',
}

# name: (source file, clips as (action, frames sampled per loop), kind per material,
#        islands to recolour as (object, material, triangle count or None for all, new kind),
#        turn in degrees, left about the vertical)
MODELS = {
    'soldier': (
        'Character_Soldier.gltf',
        [('Run_Shoot', 12)],
        {'Character_Main': ARMOUR, 'Pants': CLOTH},
        # The goggles on the helmet: the team's light, like the old visor.
        [('Head', 'Grey', None, GLOW)],
        0,
    ),
    'enemy': (
        'Character_Enemy.gltf',
        # Enemies walk towards the squad; their crowd turns them around to face it.
        [('Run_Shoot', 12)],
        {'Enemy_Red': ARMOUR, 'Grey': CLOTH},
        # The eye slit in the helmet.
        [('Character_Enemy_Head', 'Black', 52, GLOW)],
        0,
    ),
}


def islands(bm, mat):
    """Groups faces of material index `mat` into connected islands."""
    seen = set()
    for f in bm.faces:
        if f.material_index != mat or f.index in seen:
            continue
        stack, isl = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop()
            isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen and h.material_index == mat:
                        seen.add(h.index)
                        stack.append(h)
        yield isl


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def prepare(src, kinds, recolour, wanted, head):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    for o in list(bpy.data.objects):
        if o.name in SPARE or o.name.split('.')[0] in SPARE:
            bpy.data.objects.remove(o)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')

    # glTF splits vertices along every seam; join them, or decimation tears the mesh apart.
    for o in meshes:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(o.data)
        bm.free()

    # Per-island recolouring goes through a material of its own, so decimation keeps it.
    kind_of = {}
    for obj, mname, size, kind in recolour:
        o = bpy.data.objects[obj]
        slot = next(i for i, s in enumerate(o.material_slots) if s.material.name.split('.')[0] == mname)
        new = o.material_slots[slot].material.copy()
        new.name = f'{mname}_k{kind}'
        o.data.materials.append(new)
        kind_of[new.name] = kind
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.faces.ensure_lookup_table()
        for isl in list(islands(bm, slot)):
            if size is None or len(isl) == size:
                for f in isl:
                    f.material_index = len(o.data.materials) - 1
        bm.to_mesh(o.data)
        bm.free()

    # Heads get `head` times the share of the rest: from behind, a big crowd is mostly helmets.
    small = [o for o in meshes if tris(o) < 200]  # Small parts (shoulder pads) keep their shape.
    heads = [o for o in meshes if o not in small and 'Head' in o.name]
    rest = [o for o in meshes if o not in small and o not in heads]
    budget = wanted - sum(tris(o) for o in small)
    th, tr = sum(tris(o) for o in heads), sum(tris(o) for o in rest)
    r = min(1.0, budget / (head * th + tr))
    rh = min(1.0, head * r)
    r = min(1.0, (budget - rh * th) / tr)
    for o in heads + rest:
        d = o.modifiers.new('decimate', 'DECIMATE')
        d.ratio = rh if o in heads else r
        d.use_collapse_triangulate = True
        o.modifiers.move(len(o.modifiers) - 1, 0)
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_apply(modifier=d.name)
    # Decimation scrambles the imported normals: shade smooth, with hard edges over SHARP.
    for o in meshes:
        if o.data.has_custom_normals:
            with bpy.context.temp_override(object=o, active_object=o):
                bpy.ops.mesh.customdata_custom_splitnormals_clear()
        o.data.shade_smooth()
        o.data.set_sharp_from_angle(angle=SHARP)

    def kind(mat):
        if mat.name in kind_of:
            return kind_of[mat.name]
        return kinds.get(mat.name.split('.')[0], FIXED)

    return arm, meshes, kind


def game(v):
    # Blender is z up and the model faces -y; the game is y up and soldiers face -z.
    return mathutils.Vector((-v.x, v.z, v.y))


def evaluate(meshes):
    """Yields per object: (evaluated mesh, world matrix); the caller must clear each mesh."""
    dg = bpy.context.evaluated_depsgraph_get()
    for o in meshes:
        e = o.evaluated_get(dg)
        yield o, e, e.to_mesh(), e.matrix_world.copy()


def octa(n):
    n = n / (abs(n.x) + abs(n.y) + abs(n.z))
    x, y = n.x, n.y
    if n.z < 0:
        x, y = (1 - abs(n.y)) * math.copysign(1, n.x), (1 - abs(n.x)) * math.copysign(1, n.y)
    return [max(0, min(255, round((c * 0.5 + 0.5) * 255))) for c in (x, y)]


def srgb(c):
    c = max(0.0, min(1.0, c))
    s = c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    return round(s * 255)


def sample(src, clips, kinds, recolour, turn, lod):
    """Decimates the character to a level of detail from LODS and samples its clips.

    Returns (indices, colours, frames as [(positions, normals)], clip table)."""
    arm, meshes, kind = prepare(src, kinds, recolour, *lod)
    sc = bpy.context.scene
    fps = sc.render.fps / sc.render.fps_base

    # Topology from the first sample: one output vertex per (object, vertex, material, normal).
    first = clips[0][0]
    arm.animation_data.action = bpy.data.actions[first]
    sc.frame_set(int(bpy.data.actions[first].frame_range[0]))
    verts, corner, index, colours = {}, [], [], []
    for oi, (o, e, m, mw) in enumerate(evaluate(meshes)):
        m.calc_loop_triangles()
        normals = m.corner_normals
        for t in m.loop_triangles:
            mat = e.material_slots[t.material_index].material if e.material_slots else None
            for li in t.loops:
                vi = m.loops[li].vertex_index
                n = normals[li].vector
                key = (oi, vi, t.material_index, round(n.x, 2), round(n.y, 2), round(n.z, 2))
                if key not in verts:
                    verts[key] = len(corner)
                    corner.append((oi, vi, li))
                    col = mat.diffuse_color if mat else (0.5, 0.5, 0.5, 1)
                    for node in (mat.node_tree.nodes if mat and mat.node_tree else []):
                        if node.type == 'BSDF_PRINCIPLED':
                            col = node.inputs['Base Color'].default_value
                    colours += [srgb(col[0]), srgb(col[1]), srgb(col[2]), kind(mat) if mat else FIXED]
                index.append(verts[key])
        e.to_mesh_clear()

    frames, table, start = [], [], 0
    for action, n in clips:
        act = bpy.data.actions[action]
        arm.animation_data.action = act
        f0, f1 = act.frame_range
        for k in range(n):
            f = f0 + (f1 - f0) * k / n
            sc.frame_set(int(f), subframe=f - int(f))
            now = list(evaluate(meshes))
            pos, nor = [], []
            for oi, vi, li in corner:
                o, e, m, mw = now[oi]
                pos.append(turn @ game(mw @ m.vertices[vi].co))
                nor.append(turn @ game((mw.to_3x3() @ m.corner_normals[li].vector).normalized()))
            for o, e, m, mw in now:
                e.to_mesh_clear()
            frames.append((pos, nor))
        table.append((start, n, (f1 - f0) / fps))
        start += n
    return index, colours, frames, table


def bake(name, src, clips, kinds, recolour, yaw, out):
    turn = mathutils.Matrix.Rotation(math.radians(yaw), 3, 'Y')
    # Every level of detail's vertices go into the same frames, one after another, so one texture
    # and one material serve them all; each level only has its own range of indices.
    index, colours, frames, lods, table = [], [], None, [], None
    for lod in LODS:
        i, c, f, table = sample(src, clips, kinds, recolour, turn, lod)
        base = len(colours) // 4
        lods.append((len(index), len(i)))
        index += [v + base for v in i]
        colours += c
        frames = f if frames is None else [(p0 + p1, n0 + n1) for (p0, n0), (p1, n1) in zip(frames, f)]
    V = len(colours) // 4
    assert V < 65536

    # Feet at 0. The first model's first frame is HEIGHT tall; the others share its scale.
    lo = min(p.y for pos, _ in frames for p in pos)
    if 'k' not in SCALE:
        SCALE['k'] = HEIGHT / (max(p.y for p in frames[0][0]) - lo)
    k = SCALE['k']
    shift = mathutils.Vector((0, lo, 0))

    pts = [(p - shift) * k for pos, _ in frames for p in pos]
    lo3 = [min(p[a] for p in pts) for a in range(3)]
    size = [max(p[a] for p in pts) - lo3[a] for a in range(3)]
    head = struct.pack('<4sIIII6f', b'AWV1', V, len(index), len(table), len(lods), *lo3, *size)
    head += b''.join(struct.pack('<IIf', *c) for c in table)
    head += b''.join(struct.pack('<II', *l) for l in lods)
    body = struct.pack(f'<{len(index)}H', *index)
    if len(body) % 4:
        body += b'\0' * (4 - len(body) % 4)
    body += bytes(colours)
    q = lambda v, a: max(0, min(65535, round((v - lo3[a]) / size[a] * 65535)))
    texels = []
    for (ps, ns), i in zip(frames, range(0, len(pts), V)):
        for p, n in zip(pts[i:i + V], ns):
            x, y = octa(n)
            texels += [q(p.x, 0), q(p.y, 1), q(p.z, 2), x | (y << 8)]
    body += struct.pack(f'<{len(texels)}H', *texels)
    with open(os.path.join(out, f'{name}.vat'), 'wb') as fh:
        fh.write(head + body)
    print(f'{name}: {" + ".join(str(n // 3) for _, n in lods)} triangles, {V} vertices, '
          f'{len(frames)} frames, {len(head) + len(body)} bytes, scale {k:.3f}')


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    kit, out = args[0], args[1]
    os.makedirs(out, exist_ok=True)
    for name, (src, clips, kinds, recolour, yaw) in MODELS.items():
        bake(name, os.path.join(kit, src), clips, kinds, recolour, yaw, out)


main()
