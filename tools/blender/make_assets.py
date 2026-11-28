# Kabur dari Dapur — asset generator (Blender 4.5.17, headless).
# Semua aset low-poly dibuat di sesi ini dari primitif + Principled BSDF (PBR).
# Jalankan: blender --background --python tools/blender/make_assets.py
# Output: game/assets/*.glb (1 unit = 1 meter, aset menghadap +Z).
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


def export(name):
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB",
                              export_apply=True)
    print("WROTE", path, os.path.getsize(path), "bytes")


# ---------------------------------------------------------------- turkey
def build_turkey():
    clear()
    brown = mat("feather_brown", (0.25, 0.15, 0.08), 0.9)
    dark = mat("feather_dark", (0.20, 0.12, 0.06), 0.9)
    cream = mat("feather_cream", (0.85, 0.76, 0.60), 0.9)
    orange = mat("beak", (0.95, 0.55, 0.10), 0.6)
    red = mat("wattle", (0.80, 0.10, 0.12), 0.6)
    # body: telur miring, kepala di depan (+Z)
    sphere("body", (0, 0.42, -0.05), (0.30, 0.26, 0.38), brown)
    sphere("breast", (0, 0.38, 0.22), (0.22, 0.20, 0.20), dark)
    sphere("head", (0, 0.72, 0.28), (0.11, 0.11, 0.11), cream)
    cone("beak", (0, 0.70, 0.42), 0.045, 0.12, orange, rot=(math.pi / 2, 0, 0))
    sphere("wattle", (0, 0.62, 0.36), (0.035, 0.05, 0.03), red)
    sphere("eye_l", (-0.07, 0.76, 0.35), (0.02, 0.02, 0.02), mat("eye", (0.05, 0.05, 0.05), 0.3))
    sphere("eye_r", (0.07, 0.76, 0.35), (0.02, 0.02, 0.02), bpy.data.materials["eye"])
    # ekor kipas berdiri: 5 helai, ujung krem — kipas lebar supaya terbaca dari atas
    for i, ang in enumerate((-0.75, -0.40, 0.0, 0.40, 0.75)):
        x = math.sin(ang) * 0.26
        cone("tail_%d" % i, (x, 0.62, -0.38), 0.075, 0.42, brown,
             rot=(-0.55, 0, -ang))
        cone("tail_tip_%d" % i, (x * 1.15, 0.76, -0.47), 0.05, 0.14, cream,
             rot=(-0.55, 0, -ang))
    # sayap pipih di sisi badan
    sphere("wing_l", (-0.28, 0.45, -0.02), (0.07, 0.18, 0.26), dark)
    sphere("wing_r", (0.28, 0.45, -0.02), (0.07, 0.18, 0.26), dark)
    # kaki oranye
    cyl("leg_l", (-0.10, 0.10, 0.05), 0.025, 0.20, orange)
    cyl("leg_r", (0.10, 0.10, 0.05), 0.025, 0.20, orange)
    export("turkey")


# ---------------------------------------------------------------- farmer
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
    # kaki + sepatu bot
    cyl("leg_l", (-0.14, 0.35, 0), 0.09, 0.70, blue)
    cyl("leg_r", (0.14, 0.35, 0), 0.09, 0.70, blue)
    box("boot_l", (-0.14, 0.05, 0.06), (0.11, 0.05, 0.16), dark)
    box("boot_r", (0.14, 0.05, 0.06), (0.11, 0.05, 0.16), dark)
    # badan: kemeja merah + overall biru
    box("torso", (0, 1.05, 0), (0.30, 0.32, 0.20), red)
    box("overalls", (0, 0.95, 0.02), (0.32, 0.24, 0.22), blue)
    box("strap_l", (-0.16, 1.22, 0.19), (0.05, 0.12, 0.02), blue)
    box("strap_r", (0.16, 1.22, 0.19), (0.05, 0.12, 0.02), blue)
    # lengan: kiri menggantung, kanan memegang lentera ke depan
    cyl("arm_l", (-0.36, 1.05, 0), 0.07, 0.55, red, rot=(0, 0, 0.25))
    cyl("arm_r", (0.36, 1.05, 0.12), 0.07, 0.55, red, rot=(0.9, 0, -0.25))
    sphere("hand_r", (0.38, 1.02, 0.34), (0.07, 0.07, 0.07), skin)
    # kepala + janggut + hidung + topi jerami
    sphere("head", (0, 1.55, 0), (0.16, 0.17, 0.16), skin)
    cone("nose", (0, 1.54, 0.17), 0.035, 0.10, skin, rot=(math.pi / 2, 0, 0))
    box("beard", (0, 1.44, 0.13), (0.13, 0.10, 0.06), grey)
    sphere("eye_l", (-0.06, 1.58, 0.14), (0.018, 0.018, 0.018), mat("eye", (0.05, 0.05, 0.05), 0.3))
    sphere("eye_r", (0.06, 1.58, 0.14), (0.018, 0.018, 0.018), bpy.data.materials["eye"])
    cyl("hat_brim", (0, 1.68, 0), 0.30, 0.03, straw, vertices=20)
    cyl("hat_top", (0, 1.76, 0), 0.17, 0.14, straw, vertices=20)
    # lentera di tangan kanan
    box("lantern_frame", (0.38, 0.86, 0.34), (0.09, 0.14, 0.09), iron)
    box("lantern_glass", (0.38, 0.86, 0.34), (0.07, 0.10, 0.07), glow)
    cone("lantern_cap", (0.38, 1.00, 0.34), 0.08, 0.07, iron)
    export("farmer")


# ---------------------------------------------------------------- props
def build_haystack():
    clear()
    straw = mat("straw", (0.82, 0.66, 0.28), 0.95)
    straw2 = mat("straw_dark", (0.68, 0.52, 0.20), 0.95)
    cyl("hay_base", (0, 0.30, 0), 0.55, 0.60, straw2, vertices=18)
    cone("hay_top", (0, 0.95, 0), 0.55, 0.75, straw, vertices=18)
    cone("hay_tuft", (0.15, 1.28, 0.05), 0.10, 0.22, straw2)
    export("haystack")


def build_fence():
    clear()
    wood = mat("wood", (0.45, 0.30, 0.15), 0.9)
    wood2 = mat("wood_dark", (0.35, 0.22, 0.11), 0.9)
    box("post_l", (-0.95, 0.50, 0), (0.07, 0.50, 0.07), wood2)
    box("post_r", (0.95, 0.50, 0), (0.07, 0.50, 0.07), wood2)
    box("rail_top", (0, 0.78, 0), (1.0, 0.06, 0.05), wood)
    box("rail_mid", (0, 0.45, 0), (1.0, 0.06, 0.05), wood)
    export("fence")


def build_table():
    clear()
    wood = mat("wood", (0.50, 0.34, 0.18), 0.85)
    wood2 = mat("wood_dark", (0.38, 0.25, 0.13), 0.9)
    box("top", (0, 0.74, 0), (0.80, 0.04, 0.45), wood)
    for x, z in ((-0.70, -0.36), (0.70, -0.36), (-0.70, 0.36), (0.70, 0.36)):
        box("leg_%d_%d" % (int(x * 10), int(z * 10)), (x, 0.36, z),
            (0.05, 0.36, 0.05), wood2)
    export("table")


def build_oven():
    clear()
    iron = mat("iron", (0.15, 0.15, 0.17), 0.55, 0.7)
    iron2 = mat("iron_dark", (0.08, 0.08, 0.09), 0.6, 0.6)
    fire = mat("fire", (1.0, 0.45, 0.05), 0.4,
               emit=(1.0, 0.35, 0.05), emit_strength=5.0)
    box("body", (0, 0.55, 0), (0.60, 0.55, 0.45), iron)
    box("top", (0, 1.12, 0), (0.65, 0.04, 0.50), iron2)
    box("door", (0, 0.55, 0.24), (0.45, 0.40, 0.03), iron2)
    box("fire_win", (0, 0.55, 0.26), (0.28, 0.22, 0.02), fire)
    cyl("chimney", (0.18, 1.30, -0.10), 0.06, 0.35, iron2)
    box("handle", (0, 0.82, 0.27), (0.30, 0.03, 0.03), iron)
    export("oven")


def build_knife():
    clear()
    steel = mat("steel", (0.85, 0.88, 0.92), 0.25, 1.0)
    wood = mat("handle_wood", (0.25, 0.14, 0.07), 0.8)
    # bilah menghadap +Z, gagang di belakang
    box("blade", (0, 0.015, 0.14), (0.05, 0.008, 0.16), steel)
    cone("tip", (0, 0.015, 0.32), 0.05, 0.08, steel, rot=(math.pi / 2, 0, 0))
    box("handle", (0, 0.02, -0.08), (0.035, 0.02, 0.12), wood)
    export("knife")


def build_corn():
    clear()
    yellow = mat("corn_yellow", (0.95, 0.80, 0.15), 0.6)
    green = mat("husk", (0.25, 0.55, 0.15), 0.9)
    cyl("cob", (0, 0.16, 0), 0.045, 0.28, yellow, vertices=12)
    cone("husk_l", (-0.05, 0.10, 0), 0.035, 0.20, green, rot=(0, 0, 0.35))
    cone("husk_r", (0.05, 0.10, 0), 0.035, 0.20, green, rot=(0, 0, -0.35))
    cyl("stem", (0, 0.32, 0), 0.015, 0.06, green)
    export("corn")


def build_pumpkin():
    clear()
    # Oranye dalam + jenuh (dulu 0.85/0.32/0.04 — terlalu terang, dari atas
    # terbaca krem pucat). 8 tonjolan vertikal: alur di antaranya membayangi
    # sehingga oranye terbaca dari kamera top-down.
    orange = mat("pumpkin", (0.70, 0.22, 0.02), 0.75)
    brown = mat("stem", (0.35, 0.22, 0.10), 0.9)
    for i in range(8):
        a = i * math.pi / 4
        sphere("lobe_%d" % i,
               (math.sin(a) * 0.13, 0.20, math.cos(a) * 0.13),
               (0.17, 0.21, 0.17), orange)
    sphere("core", (0, 0.22, 0), (0.16, 0.20, 0.16), orange)
    cyl("stem", (0.02, 0.44, 0), 0.05, 0.14, brown, rot=(0, 0, 0.15))
    export("pumpkin")


def build_barrel():
    clear()
    wood = mat("wood", (0.45, 0.30, 0.15), 0.9)
    iron = mat("iron", (0.15, 0.15, 0.17), 0.5, 0.8)
    cyl("body", (0, 0.45, 0), 0.32, 0.90, wood, vertices=18)
    torus("band_top", (0, 0.72, 0), 0.33, 0.02, iron, rot=(math.pi / 2, 0, 0))
    torus("band_bot", (0, 0.18, 0), 0.33, 0.02, iron, rot=(math.pi / 2, 0, 0))
    export("barrel")


def build_door():
    clear()
    wood = mat("wood_dark", (0.30, 0.19, 0.10), 0.9)
    brass = mat("brass", (0.80, 0.62, 0.20), 0.3, 1.0)
    box("panel", (0, 1.05, 0), (0.50, 1.05, 0.06), wood)
    box("frame_l", (-0.52, 1.05, 0), (0.05, 1.05, 0.08), wood)
    box("frame_r", (0.52, 1.05, 0), (0.05, 1.05, 0.08), wood)
    box("frame_top", (0, 2.08, 0), (0.55, 0.05, 0.08), wood)
    sphere("knob", (0.38, 1.05, 0.06), (0.045, 0.045, 0.045), brass)
    export("door")


build_turkey()
build_farmer()
build_haystack()
build_fence()
build_table()
build_oven()
build_knife()
build_corn()
build_pumpkin()
build_barrel()
build_door()
print("ALL ASSETS DONE")
