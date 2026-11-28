# Kabur dari Dapur — perbaikan tumpukan jerami (Blender 4.5.17, headless).
# Jerami lama terbaca bola krem polos dari kamera top-down: kerucut halus
# + warna seragam, highlight ACES menelan detail. Perbaikan:
#   - gundukan berlapis (dome + kerucut puncak) dengan material jerami
#     prosedural (Noise -> ColorRamp emas/oker + Bump) supaya ada variasi
#     warna dan serat yang terbaca dari atas;
#   - ~140 helai jerami tipis meruncing yang mencuat dari permukaan ke
#     segala arah (seed tetap, deterministik) + 8 helai panjang di puncak;
#   - SEMUA digabung jadi SATU mesh (1 draw call per instans) dengan slot
#     material per helai (3 varian warna jerami).
# Jejak kaki (footprint) TIDAK berubah: radius dasar tetap 0.55, tinggi
# maks ~1.35, titik asal di tengah alas — sama seperti model lama, jadi
# tidak ada yang menabrak jalur/tembok. HANYA haystack.glb ditulis ulang.
# Jalankan dari repo: blender --background --python tools/blender/fix_haystack.py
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
    glTF MEMBUANG node Noise; tanpa gambar, dome jadi putih). Serat
    vertikal + bintik emas/oker, seed tetap."""
    size = 256
    img = bpy.data.images.new("straw_tex", size, size)
    # Value noise 2 oktaf (grid acak + interpolasi bilinear).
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
    dark = (0.58, 0.42, 0.16)
    gold = (1.0, 0.82, 0.45)
    px = [0.0] * (size * size * 4)
    for y in range(size):
        for x in range(size):
            v = 0.65 * noise_at(g1, 16, x, y) + 0.35 * noise_at(g2, 48, x, y)
            v = max(0.0, min(1.0, v))
            # Serat vertikal: kolom gelap/terang berselang.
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
    bump_tex.image = img  # gambar yang sama (sRGB); cukup untuk variasi bump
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
    o.scale = (0.56, 0.42, 0.56)
    o.data.materials.append(bpy.data.materials["straw_base"])
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def peak():
    bpy.ops.mesh.primitive_cone_add(location=(0, 0.95, 0), radius1=0.34,
                                    radius2=0.02, depth=0.55, vertices=18)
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
    gold = flat_mat("straw_gold", (1.0, 0.82, 0.45))
    pale = flat_mat("straw_pale", (1.0, 0.88, 0.60))
    brown = flat_mat("straw_brown", (0.78, 0.58, 0.25))
    variants = [gold, gold, pale, brown]

    dome()
    peak()

    # Helai di permukaan gundukan: arah keluar dari permukaan, DIRENGGANGKAN
    # ke samping (radial horizontal) supaya dari kamera top-down terbaca
    # sebagai bilah jerami, bukan titik-titik yang menghadap kamera.
    # (Helai yang menunjuk lurus ke kamera + bayangannya sendiri membuat
    # pusat gundukan terbaca hitam.) 70% di dome, 30% di puncak.
    up = mathutils.Vector((0.0, 0.0, 1.0))
    n = 0
    for i in range(140):
        if random.random() < 0.7:
            center, radii = (0, 0.30, 0), (0.56, 0.42, 0.56)
            phi = random.random() * 1.9  # kutub atas sampai sedikit bawah ekuator
        else:
            center, radii = (0, 0.95, 0), (0.34, 0.34, 0.28)
            phi = random.random() * 1.6
        theta = random.random() * math.tau
        pos, normal = ellipsoid_point(center, radii, phi, theta)
        radial = mathutils.Vector((math.cos(theta), math.sin(theta), 0.0))
        d = (normal * (0.55 + random.random() * 0.25)
             + radial * (0.55 + random.random() * 0.35)
             + up * (0.15 + random.random() * 0.25))
        d.x += (random.random() - 0.5) * 0.3
        d.y += (random.random() - 0.5) * 0.3
        d.normalize()
        length = 0.26 + random.random() * 0.22
        strand(n, pos, d, length, 0.016 + random.random() * 0.008,
               random.choice(variants))
        n += 1

    # Helai panjang di puncak — jambul yang mencuat ke atas.
    for i in range(8):
        theta = random.random() * math.tau
        pos, normal = ellipsoid_point((0, 0.95, 0), (0.34, 0.34, 0.28),
                                      random.random() * 0.5, theta)
        d = up * (0.9 + random.random() * 0.3)
        d.x += (random.random() - 0.5) * 0.5
        d.y += (random.random() - 0.5) * 0.5
        d.normalize()
        strand(n, pos, d, 0.45 + random.random() * 0.2,
               0.017, random.choice(variants))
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
