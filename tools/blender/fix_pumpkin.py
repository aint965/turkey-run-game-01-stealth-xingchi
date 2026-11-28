# Kabur dari Dapur — perbaikan labu (Blender 4.5.17, headless).
# Labu lama terbaca krem pucat dari kamera top-down: bola halus kecil,
# highlight ACES menelan warna oranye. Perbaikan: oranye lebih dalam dan
# jenuh, 8 tonjolan vertikal (alur antar-tonjolan membayangi sehingga
# oranye terbaca dari atas), badan sedikit lebih besar.
# HANYA pumpkin.glb yang ditulis ulang — aset lain (kalkun, Bram) TIDAK
# disentuh (make_assets.py penuh akan meregresi remodel karakter).
# Jalankan dari repo: blender --background --python tools/blender/fix_pumpkin.py
import bpy
import math
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "game", "assets")
OUT = os.path.normpath(OUT)
os.makedirs(OUT, exist_ok=True)


def clear():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.materials,
                 bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            coll.remove(block)


def mat(name, rgb, rough=0.8, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    return m


def sphere(name, loc, scale, material):
    bpy.ops.mesh.primitive_uv_sphere_add(location=loc, segments=20, ring_count=14)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def cyl(name, loc, radius, depth, material, rot=(0, 0, 0), vertices=16):
    bpy.ops.mesh.primitive_cylinder_add(location=loc, rotation=rot,
                                        radius=radius, depth=depth,
                                        vertices=vertices)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    return o


def build_pumpkin():
    clear()
    # Oranye dalam + jenuh (dulu 0.85/0.32/0.04 — terlalu terang, jadi krem).
    orange = mat("pumpkin", (0.70, 0.22, 0.02), 0.75)
    brown = mat("stem", (0.35, 0.22, 0.10), 0.9)
    # 8 tonjolan vertikal: alur di antaranya membayangi, siluet bergerigi.
    for i in range(8):
        a = i * math.pi / 4
        sphere("lobe_%d" % i,
               (math.sin(a) * 0.13, 0.20, math.cos(a) * 0.13),
               (0.17, 0.21, 0.17), orange)
    sphere("core", (0, 0.22, 0), (0.16, 0.20, 0.16), orange)
    cyl("stem", (0.02, 0.44, 0), 0.05, 0.14, brown, rot=(0, 0, 0.15))
    path = os.path.join(OUT, "pumpkin.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB",
                              export_apply=True)
    print("WROTE", path, os.path.getsize(path), "bytes")


build_pumpkin()
