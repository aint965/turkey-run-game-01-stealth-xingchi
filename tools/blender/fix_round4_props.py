# Kabur dari Dapur — aset ronde 4 (Blender 4.5.17, headless).
# Dua keputusan user yang mengubah aset:
#   1. JERAMI DIGANTI (bukan diperbaiki): cover kini perabot/dekorasi nyata
#      per zona — peti, lemari, gerobak, karung, tong (tong sudah ada).
#      Posisi + radius cover TIDAK berubah (level.js), hanya visualnya.
#   2. Meja/bangku terbaca ROBOH dari atas + Bram terbaca TIDUR: semua
#      yang datar terbaca rebah. Meja dibangun ulang LEBIH BESAR (sesuai
#      rect collision 1,6x0,9 — model lama cuma 0,8x0,45!), alas lebih
#      tebal, kaki kokoh, plus kendi + piring di atasnya sebagai isyarat
#      tegak. Petani dibangun ulang dengan lengan kanan TERANGKAT memegang
#      lentera di ketinggian dada (tangan (0,42, 1,30, 0,30)) — lentera
#      bukan lagi di samping badan seperti orang berbaring.
# HANYA file berikut ditulis ulang: chest, cabinet, cart, sack, table,
# farmer. haystack.glb TIDAK lagi dipakai (dihapus dari loadAssets).
# Jalankan dari repo: blender --background --python tools/blender/fix_round4_props.py
import bpy
import math
import mathutils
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


def mat(name, rgb, rough=0.8, metal=0.0, emit=None, emit_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return m


def box(name, loc, scale, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.data.materials.append(material)
    return o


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
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def cone(name, loc, r1, depth, material, rot=(0, 0, 0), vertices=16):
    bpy.ops.mesh.primitive_cone_add(location=loc, rotation=rot,
                                    radius1=r1, radius2=0.02, depth=depth,
                                    vertices=vertices)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def torus(name, loc, major, minor, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(location=loc, rotation=rot,
                                     major_radius=major, minor_radius=minor,
                                     major_segments=20, minor_segments=8)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def cyl_dir(name, loc, direction, length, radius, material):
    """Silinder yang sumbunya (Z) diarahkan ke `direction`."""
    bpy.ops.mesh.primitive_cylinder_add(location=loc, radius=radius,
                                        depth=length, vertices=12)
    o = bpy.context.active_object
    o.name = name
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = mathutils.Vector(direction).to_track_quat("Z", "Y")
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def export(name):
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB",
                              export_apply=True)
    print("WROTE", path, os.path.getsize(path), "bytes")


# ---------------------------------------------------------------- peti kayu
def build_chest():
    clear()
    wood = mat("wood", (0.45, 0.30, 0.15), 0.85)
    wood2 = mat("wood_dark", (0.35, 0.22, 0.11), 0.9)
    iron = mat("iron", (0.15, 0.15, 0.17), 0.5, 0.8)
    brass = mat("brass", (0.80, 0.62, 0.20), 0.3, 1.0)
    # badan 0,9 x 0,56 x 0,6 + tutup melengkung (setengah silinder di atas)
    box("body", (0, 0.28, 0), (0.45, 0.28, 0.30), wood)
    cyl("lid", (0, 0.56, 0), 0.28, 0.90, wood2, rot=(0, math.pi / 2, 0), vertices=18)
    # tali besi vertikal di depan + kunci kuningan
    box("strap_l", (-0.25, 0.30, 0.305), (0.03, 0.28, 0.01), iron)
    box("strap_r", (0.25, 0.30, 0.305), (0.03, 0.28, 0.01), iron)
    box("lock", (0, 0.38, 0.31), (0.06, 0.08, 0.02), brass)
    export("chest")


# ---------------------------------------------------------------- lemari dapur
def build_cabinet():
    clear()
    wood = mat("wood", (0.42, 0.28, 0.14), 0.85)
    wood2 = mat("wood_dark", (0.32, 0.20, 0.10), 0.9)
    brass = mat("brass", (0.80, 0.62, 0.20), 0.3, 1.0)
    # badan tegak 1,0 x 1,8 x 0,45 — prop paling tinggi di dapur, jelas berdiri
    box("body", (0, 0.90, 0), (0.50, 0.90, 0.225), wood)
    box("cornice", (0, 1.82, 0), (0.53, 0.03, 0.25), wood2)
    box("base", (0, 0.05, 0), (0.52, 0.05, 0.24), wood2)
    # dua pintu di sisi depan (+Z) + kenop
    box("door_l", (-0.23, 0.95, 0.235), (0.20, 0.75, 0.01), wood2)
    box("door_r", (0.23, 0.95, 0.235), (0.20, 0.75, 0.01), wood2)
    sphere("knob_l", (-0.06, 0.95, 0.26), (0.03, 0.03, 0.03), brass)
    sphere("knob_r", (0.06, 0.95, 0.26), (0.03, 0.03, 0.03), brass)
    export("cabinet")


# ---------------------------------------------------------------- gerobak
def build_cart():
    clear()
    wood = mat("wood", (0.50, 0.34, 0.18), 0.85)
    wood2 = mat("wood_dark", (0.38, 0.25, 0.13), 0.9)
    iron = mat("iron", (0.15, 0.15, 0.17), 0.5, 0.8)
    orange = mat("pumpkin", (0.70, 0.22, 0.02), 0.75)
    # bak 1,2 x 0,7 + rel samping + 2 roda di sisi + 2 gagang miring
    box("bed", (0, 0.55, 0), (0.60, 0.06, 0.35), wood)
    box("rail_l", (0, 0.68, 0.33), (0.60, 0.06, 0.02), wood2)
    box("rail_r", (0, 0.68, -0.33), (0.60, 0.06, 0.02), wood2)
    cyl("wheel_l", (0, 0.32, 0.38), 0.32, 0.06, wood2, vertices=18)
    cyl("wheel_r", (0, 0.32, -0.38), 0.32, 0.06, wood2, vertices=18)
    cyl("hub_l", (0, 0.32, 0.42), 0.06, 0.04, iron, vertices=10)
    cyl("hub_r", (0, 0.32, -0.42), 0.06, 0.04, iron, vertices=10)
    box("handle_l", (0.72, 0.72, 0.25), (0.25, 0.02, 0.02), wood2, rot=(0, 0, 0.6))
    box("handle_r", (0.72, 0.72, -0.25), (0.25, 0.02, 0.02), wood2, rot=(0, 0, 0.6))
    # muatan: 3 labu di bak — gerobak terbaca sebagai gerobak berisi
    sphere("load_1", (-0.30, 0.68, 0.10), (0.12, 0.11, 0.12), orange)
    sphere("load_2", (0.05, 0.68, -0.12), (0.12, 0.11, 0.12), orange)
    sphere("load_3", (0.30, 0.68, 0.08), (0.11, 0.10, 0.11), orange)
    export("cart")


# ---------------------------------------------------------------- tumpukan karung
def build_sack():
    clear()
    burlap = mat("burlap", (0.72, 0.58, 0.36), 0.95)
    burlap2 = mat("burlap_dark", (0.62, 0.48, 0.30), 0.95)
    burlap3 = mat("burlap_light", (0.80, 0.66, 0.44), 0.95)
    rope = mat("rope", (0.55, 0.45, 0.28), 0.95)
    # 3 karung: 2 di bawah + 1 di atas, tiap karung gepeng + leher terikat
    sphere("sack_1", (-0.18, 0.16, 0.05), (0.28, 0.16, 0.20), burlap)
    cone("neck_1", (-0.18, 0.34, 0.05), 0.06, 0.12, rope, rot=(0.2, 0, 0.3))
    sphere("sack_2", (0.20, 0.16, -0.08), (0.28, 0.16, 0.20), burlap2)
    cone("neck_2", (0.20, 0.34, -0.08), 0.06, 0.12, rope, rot=(-0.2, 0, -0.3))
    sphere("sack_3", (0.0, 0.42, 0.0), (0.26, 0.15, 0.19), burlap3)
    cone("neck_3", (0.0, 0.58, 0.0), 0.06, 0.12, rope, rot=(0, 0, 0.2))
    export("sack")


# ---------------------------------------------------------------- meja (REBUILD)
def build_table():
    clear()
    wood = mat("wood", (0.50, 0.34, 0.18), 0.85)
    wood2 = mat("wood_dark", (0.38, 0.25, 0.13), 0.9)
    clay = mat("jug", (0.55, 0.35, 0.20), 0.8)
    cream = mat("plate", (0.88, 0.82, 0.68), 0.6)
    # DULU: alas 0,80x0,45 (setengah rect collision 1,6x0,9) + alas tipis
    # 0,04 + kaki 0,05 — dari atas terbaca papan jatuh. SEKARANG: alas
    # 1,5x0,85 (sesuai rect), tebal 0,10 (sisi samping terlihat), apron di
    # bawah alas, kaki 0,09 — plus kendi + piring di atas sebagai isyarat
    # tegak (benda berdiri DI ATAS meja = meja itu permukaan yang berdiri).
    box("top", (0, 0.75, 0), (0.75, 0.05, 0.425), wood)
    box("apron", (0, 0.66, 0), (0.65, 0.06, 0.35), wood2)
    for x, z in ((-0.65, -0.32), (0.65, -0.32), (-0.65, 0.32), (0.65, 0.32)):
        box("leg_%d_%d" % (int(x * 100), int(z * 100)), (x, 0.35, z),
            (0.045, 0.35, 0.045), wood2)
    cyl("jug", (-0.40, 0.92, 0.05), 0.09, 0.24, clay, vertices=14)
    cyl("jug_neck", (-0.40, 1.06, 0.05), 0.05, 0.08, clay, vertices=12)
    cyl("plate_1", (0.35, 0.81, 0.10), 0.14, 0.02, cream, vertices=18)
    cyl("plate_2", (0.35, 0.83, 0.10), 0.13, 0.02, cream, vertices=18)
    export("table")


# ---------------------------------------------------------------- petani (REBUILD: lentera terangkat)
def build_farmer():
    clear()
    skin = mat("skin", (0.92, 0.75, 0.58), 0.7)
    blue = mat("overalls", (0.16, 0.32, 0.62), 0.85)
    red = mat("shirt", (0.72, 0.16, 0.14), 0.85)
    straw = mat("straw", (0.85, 0.68, 0.30), 0.9)
    grey = mat("beard", (0.82, 0.80, 0.74), 0.95)
    dark = mat("boots", (0.18, 0.12, 0.08), 0.8)
    iron = mat("lantern_iron", (0.12, 0.12, 0.14), 0.5, 0.8)
    glow = mat("lantern_glow", (1.0, 0.75, 0.30), 0.4,
               emit=(1.0, 0.62, 0.15), emit_strength=4.0)
    # kaki + sepatu bot (tidak berubah)
    cyl("leg_l", (-0.14, 0.35, 0), 0.09, 0.70, blue)
    cyl("leg_r", (0.14, 0.35, 0), 0.09, 0.70, blue)
    box("boot_l", (-0.14, 0.05, 0.06), (0.11, 0.05, 0.16), dark)
    box("boot_r", (0.14, 0.05, 0.06), (0.11, 0.05, 0.16), dark)
    # badan: kemeja merah + overall biru (tidak berubah)
    box("torso", (0, 1.05, 0), (0.30, 0.32, 0.20), red)
    box("overalls", (0, 0.95, 0.02), (0.32, 0.24, 0.22), blue)
    box("strap_l", (-0.16, 1.22, 0.19), (0.05, 0.12, 0.02), blue)
    box("strap_r", (0.16, 1.22, 0.19), (0.05, 0.12, 0.02), blue)
    # lengan kiri menggantung (tidak berubah)
    cyl("arm_l", (-0.36, 1.05, 0), 0.07, 0.55, red, rot=(0, 0, 0.25))
    # lengan KANAN TERANGKAT: bahu (0,34, 1,18, 0,10) -> tangan (0,42, 1,30, 0,30)
    # — lentera dipegang setinggi dada, terangkat jelas dari badan, bukan
    # menggantung di samping seperti orang berbaring. Nama + hitungan
    # bagian lentera TIDAK berubah (render.js mencari lantern_*).
    cyl_dir("arm_r", (0.38, 1.24, 0.20), (0.08, 0.12, 0.20), 0.30, 0.07, red)
    sphere("hand_r", (0.42, 1.30, 0.30), (0.07, 0.07, 0.07), skin)
    # kepala + janggut + hidung + topi jerami (tidak berubah)
    sphere("head", (0, 1.55, 0), (0.16, 0.17, 0.16), skin)
    cone("nose", (0, 1.54, 0.17), 0.035, 0.10, skin, rot=(math.pi / 2, 0, 0))
    box("beard", (0, 1.44, 0.13), (0.13, 0.10, 0.06), grey)
    sphere("eye_l", (-0.06, 1.58, 0.14), (0.018, 0.018, 0.018), mat("eye", (0.05, 0.05, 0.05), 0.3))
    sphere("eye_r", (0.06, 1.58, 0.14), (0.018, 0.018, 0.018), bpy.data.materials["eye"])
    cyl("hat_brim", (0, 1.68, 0), 0.30, 0.03, straw, vertices=20)
    cyl("hat_top", (0, 1.76, 0), 0.17, 0.14, straw, vertices=20)
    # lentera di tangan kanan TERANGKAT (dulu y 0,86 / tangan 1,02)
    box("lantern_frame", (0.42, 1.22, 0.30), (0.09, 0.14, 0.09), iron)
    box("lantern_glass", (0.42, 1.22, 0.30), (0.07, 0.10, 0.07), glow)
    cone("lantern_cap", (0.42, 1.36, 0.30), 0.08, 0.07, iron)
    export("farmer")


build_chest()
build_cabinet()
build_cart()
build_sack()
build_table()
build_farmer()
print("ROUND4 PROPS DONE")
