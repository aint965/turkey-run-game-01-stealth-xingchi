# Kabur dari Dapur — perbaikan tumpukan jerami ronde 3 (Blender 4.5.17, headless).
# Masalah ronde 2: 140 helai tipis meruncing ke segala arah terbaca seperti
# landak/bulu babi dari kamera top-down — siluet runcing, celah gelap antar
# helai, jambul puncak tegak seperti jarum. Perbaikan (thatch/ Jerami rebah):
#   - helai LEBIH BANYAK (220), LEBIH TEBAL (0,028-0,042), LEBIH PENDEK
#     (0,16-0,30) dan REBAH: arahnya dominan tangensial sepanjang permukaan
#     dome (seperti sirap/atap jerami), bukan radial keluar — siluet jadi
#     gundukan membulat yang lembut, bukan bola berduri;
#   - dome lebih bulat/penuh (0,60/0,46/0,60), puncak lebih kecil dan datar;
#   - jambul puncak TIDAK tegak: 10 helai pendek yang rebah ke samping;
#   - warna lebih hangat/terang (emas 1,0/0,86/0,52; tekstur gambar — glTF
#     membuang node Noise, sama seperti ronde 2).
# Batasan: titik asal dan tinggi maks tetap (~1,2 m), radius visual maks
# ~0,80 < radius cover 1,0 — collision dan jalur bot TIDAK berubah.
# HANYA haystack.glb ditulis ulang.
# Jalankan dari repo: blender --background --python tools/blender/fix_haystack2.py
import bpy
import math
import mathutils
import os
import random

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "game", "assets")
OUT = os.path.normpath(OUT)
os.makedirs(OUT, exist_ok=True)
random.seed(20261128)


def clear():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.materials,
                 bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            coll.remove(block)


def straw_texture():
    """Tekstur jerami 256x256 (gambar, bukan node prosedural — pengekspor
    glTF MEMBUANG node Noise; tanpa gambar, dome jadi putih). Lebih terang
    dan hangat dari ronde 2 supaya dome tidak terbaca gelap di sela helai."""
    size = 256
    img = bpy.data.images.new("straw_tex", size, size)

    def grid(n):
        return [[random.random() for _ in range(n + 1)] for _ in range(n + 1)]

    def noise_at(g, n, x, y):
        gx, gy = x * n / size, y * n / size
        x0, y0 = int(gx), int(gy)
        fx, fy = gx - x0, gy - y0
        sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        a = g[y0][x0] * (1 - sx) + g[y0][x0 + 1] * sx
        b = g[y0 + 1][x0] * (1 - sx) + g[y0 + 1][x0 + 1] * sx
        return a * (1 - sy) + b * sy

    g1, g2 = grid(16), grid(48)
    dark = (0.72, 0.55, 0.25)
    gold = (1.0, 0.86, 0.52)
    px = [0.0] * (size * size * 4)
    for y in range(size):
        for x in range(size):
            v = 0.65 * noise_at(g1, 16, x, y) + 0.35 * noise_at(g2, 48, x, y)
            v = max(0.0, min(1.0, v))
            streak = 0.95 + 0.18 * noise_at(g1, 16, x, 0)
            r = (dark[0] + (gold[0] - dark[0]) * v) * streak
            g = (dark[1] + (gold[1] - dark[1]) * v) * streak
            b = (dark[2] + (gold[2] - dark[2]) * v) * streak
            i = (y * size + x) * 4
            px[i], px[i + 1], px[i + 2], px[i + 3] = r, g, b, 1.0
    img.pixels = px
    img.update()
    return img


def straw_mat(name, rgb, rough=0.95):
    """Principled BSDF + tekstur jerami (gambar) + Bump dari gambar yang sama."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    img = bpy.data.images["straw_tex"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bump_tex = nt.nodes.new("ShaderNodeTexImage")
    bump_tex.image = img
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.06
    nt.links.new(bump_tex.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def flat_mat(name, rgb, rough=0.95):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    return m


def dome():
    bpy.ops.mesh.primitive_uv_sphere_add(location=(0, 0.30, 0),
                                         segments=24, ring_count=16)
    o = bpy.context.active_object
    o.name = "hay_dome"
    o.scale = (0.60, 0.46, 0.60)
    o.data.materials.append(bpy.data.materials["straw_base"])
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def peak():
    bpy.ops.mesh.primitive_cone_add(location=(0, 0.88, 0), radius1=0.30,
                                    radius2=0.02, depth=0.40, vertices=18)
    o = bpy.context.active_object
    o.name = "hay_peak"
    o.data.materials.append(bpy.data.materials["straw_base"])
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def strand(idx, pos, direction, length, radius, material):
    """Helai jerami: kerucut tipis meruncing, sumbu +Z searah direction."""
    bpy.ops.mesh.primitive_cone_add(location=(0, 0, 0), radius1=radius,
                                    radius2=0.002, depth=length, vertices=5)
    o = bpy.context.active_object
    o.name = "strand_%03d" % idx
    o.rotation_mode = "QUATERNION"
    d = direction
    o.rotation_quaternion = d.to_track_quat("Z", "Y")
    # Ujung pangkal tertanam sedikit ke dalam gundukan, ujung runcing keluar.
    o.location = (pos[0] + d.x * (length / 2 - 0.06),
                  pos[1] + d.y * (length / 2 - 0.06),
                  pos[2] + d.z * (length / 2 - 0.06))
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def ellipsoid_point(center, radii, phi, theta):
    """Titik di permukaan ellipsoid + normalnya.
    Sumbu tegak game = +Z Blender (glTF +Y sesudah ekspor); phi diukur
    dari kutub +Z, theta mengelilingi sumbu Z."""
    sp, cp = math.sin(phi), math.cos(phi)
    st, ct = math.sin(theta), math.cos(theta)
    p = (center[0] + radii[0] * sp * ct,
         center[1] + radii[1] * sp * st,
         center[2] + radii[2] * cp)
    n = mathutils.Vector((sp * ct / radii[0],
                          sp * st / radii[1],
                          cp / radii[2]))
    n.normalize()
    return p, n


def build_haystack():
    clear()
    straw_texture()
    base = straw_mat("straw_base", (0.85, 0.68, 0.30))
    gold = flat_mat("straw_gold", (1.0, 0.86, 0.52))
    pale = flat_mat("straw_pale", (1.0, 0.93, 0.70))
    brown = flat_mat("straw_brown", (0.88, 0.68, 0.34))
    variants = [gold, gold, pale, brown]

    dome()
    peak()

    # Helai REBAH seperti sirap: arah dominan TANGENSIAL sepanjang permukaan
    # (mengelilingi dome), sedikit radial keluar, hampir tidak ke atas —
    # dari kamera top-down terbaca sebagai bilah jerami yang tumpang-tindih,
    # bukan duri yang menusuk ke arah kamera. 75% di dome, 25% di puncak.
    up = mathutils.Vector((0.0, 0.0, 1.0))
    n = 0
    for i in range(220):
        if random.random() < 0.75:
            center, radii = (0, 0.30, 0), (0.60, 0.46, 0.60)
            phi = random.random() * 2.2  # kutub atas sampai bawah ekuator (rok menutup)
        else:
            center, radii = (0, 0.88, 0), (0.30, 0.30, 0.20)
            phi = random.random() * 1.8
        theta = random.random() * math.tau
        pos, normal = ellipsoid_point(center, radii, phi, theta)
        # Tangensial = arah theta di permukaan (tegak lurus normal & radial).
        tangent = mathutils.Vector((-math.sin(theta), math.cos(theta), 0.0))
        radial = mathutils.Vector((math.cos(theta), math.sin(theta), 0.0))
        d = (tangent * (0.60 + random.random() * 0.35)
             + radial * (0.30 + random.random() * 0.30)
             + up * (0.05 + random.random() * 0.15))
        d.x += (random.random() - 0.5) * 0.2
        d.y += (random.random() - 0.5) * 0.2
        d.normalize()
        length = 0.16 + random.random() * 0.14
        strand(n, pos, d, length, 0.028 + random.random() * 0.014,
               random.choice(variants))
        n += 1

    # Jambul puncak REBAH: helai pendek yang miring ke samping (~60 derajat
    # dari tegak), bukan jarum tegak — puncak gundukan tetap membulat.
    for i in range(10):
        theta = random.random() * math.tau
        pos, normal = ellipsoid_point((0, 0.88, 0), (0.30, 0.30, 0.20),
                                      random.random() * 0.5, theta)
        radial = mathutils.Vector((math.cos(theta), math.sin(theta), 0.0))
        d = up * (0.45 + random.random() * 0.2) + radial * (0.75 + random.random() * 0.3)
        d.normalize()
        strand(n, pos, d, 0.18 + random.random() * 0.08,
               0.030, random.choice(variants))
        n += 1

    print("STRANDS", n)
    # Gabung semua jadi SATU mesh (1 draw call per instans).
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = bpy.data.objects["hay_dome"]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = "haystack"
    print("JOINED verts", len(joined.data.vertices),
          "polys", len(joined.data.polygons),
          "mats", len(joined.data.materials))
    path = os.path.join(OUT, "haystack.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB",
                              export_apply=True)
    print("WROTE", path, os.path.getsize(path), "bytes")


build_haystack()
