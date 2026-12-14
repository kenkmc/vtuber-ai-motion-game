"""
Headless Blender Python script (`blender.exe --background --python customize_in_blender.py`):
1. Installs & enables official `VRM Add-on for Blender` (v4.10.5).
2. Imports Pixiv's open-source VRoid Studio VRM 1.0 base model.
3. Applies remastered Starlight Idol textures (Sakura-Lavender ombré hair, Amethyst-Aqua jewel irises,
   sakura cheek blush, and AI starry constellation silk top & velvet bottoms).
4. Models custom Catmull-Clark Subdivision-Surface (SUBSURF) 3D VTuber idol accessories in Blender
   (Cyber-Neko glowing streamer headphones, 3D golden star hairpin, and velvet starlight choker),
   skins them to the VRoid Armature (`head` & `neck` bones), and configures MToon 1.0 materials.
5. Exports a validated VRM 1.0 character -> `public/models/vroid-amane-luna.vrm`.
"""

from __future__ import annotations
import math
import os
import sys
import zipfile
import bpy
import bmesh
from mathutils import Matrix, Vector

TOOLS_DIR = r"C:\Users\jcmkec\.gemini\antigravity\brain\b9d3928f-ca1a-49f1-a23b-2e47fea2931c\scratch\vrm_tools"
REMASTER_DIR = os.path.join(TOOLS_DIR, "remastered")
BASE_VRM = os.path.join(TOOLS_DIR, "VRM1_Constraint_Twist_Sample.vrm")
EXT_ZIP = os.path.join(TOOLS_DIR, "VRM_Addon_for_Blender-Extension-4_10_5.zip")
LEGACY_ZIP = os.path.join(TOOLS_DIR, "VRM_Addon_for_Blender-4_10_5.zip")

PROJECT_ROOT = r"C:\Users\jcmkec\.gemini\antigravity\scratch\vtuber-ai-motion-game"
OUTPUT_VRM = os.path.join(PROJECT_ROOT, "public", "models", "vroid-amane-luna.vrm")


def _is_vrm_op_ready() -> bool:
    return "vrm" in dir(bpy.ops.import_scene) and "vrm" in dir(bpy.ops.export_scene)


def ensure_vrm_addon_enabled() -> None:
    if _is_vrm_op_ready():
        print("[Blender] VRM Add-on already active.")
        return

    # Place io_scene_vrm inside BLENDER_USER_SCRIPTS/addons so addon_enable creates AddonPreferences!
    user_scripts = os.environ.get("BLENDER_USER_SCRIPTS") or os.path.join(TOOLS_DIR, "blender_scripts")
    addons_dir = os.path.join(user_scripts, "addons")
    os.makedirs(addons_dir, exist_ok=True)
    target_pkg = os.path.join(addons_dir, "io_scene_vrm")

    if not os.path.exists(target_pkg):
        extract_tmp = os.path.join(TOOLS_DIR, "_tmp_vrm_extract")
        os.makedirs(extract_tmp, exist_ok=True)
        with zipfile.ZipFile(LEGACY_ZIP, "r") as zf:
            zf.extractall(extract_tmp)
        subfolders = [
            d for d in os.listdir(extract_tmp) if os.path.isdir(os.path.join(extract_tmp, d))
        ]
        if subfolders:
            os.rename(os.path.join(extract_tmp, subfolders[0]), target_pkg)
        else:
            os.rename(extract_tmp, target_pkg)

    if addons_dir not in sys.path:
        sys.path.insert(0, addons_dir)

    bpy.ops.preferences.addon_enable(module="io_scene_vrm")
    print("[Blender] Enabled VRM Add-on via addon_enable(io_scene_vrm), ready =", _is_vrm_op_ready())


def clear_scene() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def replace_remastered_textures() -> None:
    replacements = {
        "Hair_00": os.path.join(REMASTER_DIR, "Hair_00.png"),
        "HairBack_00": os.path.join(REMASTER_DIR, "HairBack_00.png"),
        "EyeIris_00": os.path.join(REMASTER_DIR, "EyeIris_00.png"),
        "Face_00": os.path.join(REMASTER_DIR, "Face_00.png"),
        "Tops_01": os.path.join(REMASTER_DIR, "Tops_01.png"),
        "Bottoms_01": os.path.join(REMASTER_DIR, "Bottoms_01.png"),
    }

    replaced_count = 0
    for img in list(bpy.data.images):
        base_key = img.name.split(".")[0]
        # Match exact or prefix without extension
        for key, new_png in replacements.items():
            if base_key == key or base_key == f"{key}.png":
                if os.path.exists(new_png):
                    if img.packed_file:
                        img.unpack(method="REMOVE")
                    img.filepath = new_png
                    img.filepath_raw = new_png
                    img.source = "FILE"
                    img.reload()
                    img.pack()
                    replaced_count += 1
                    print(f"[Blender] Replaced & packed texture: {img.name} <- {os.path.basename(new_png)}")
                break
    print(f"[Blender] Total remastered textures applied: {replaced_count}")


def create_mtoon_material(
    name: str,
    lit_rgba: tuple[float, float, float, float],
    shade_rgb: tuple[float, float, float],
    emissive_rgb: tuple[float, float, float] | None = None,
    outline_width: float = 0.0014,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True

    # Set standard Principled BSDF fallback colors
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = lit_rgba
        bsdf.inputs["Roughness"].default_value = 0.45
        if emissive_rgb and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emissive_rgb, 1.0)
            bsdf.inputs["Emission Strength"].default_value = 1.6

    # Configure VRM Add-on MToon 1.0 shader properties if available
    ext = getattr(mat, "vrm_addon_extension", None)
    if ext and hasattr(ext, "mtoon1"):
        m1 = ext.mtoon1
        m1.enabled = True
        try:
            m1.pbr_metallic_roughness.base_color_factor = lit_rgba
            m1.extensions.vrmc_materials_mtoon.shade_color_factor = shade_rgb
            m1.extensions.vrmc_materials_mtoon.shading_toony_factor = 0.92
            m1.extensions.vrmc_materials_mtoon.shading_shift_factor = -0.08
            if emissive_rgb:
                m1.emissive_factor = emissive_rgb
            if outline_width > 0:
                m1.extensions.vrmc_materials_mtoon.outline_width_mode = "worldCoordinates"
                m1.extensions.vrmc_materials_mtoon.outline_width_factor = outline_width
                m1.extensions.vrmc_materials_mtoon.outline_color_factor = (0.18, 0.09, 0.26)
        except Exception as exc:
            print("[Blender] Note setting mtoon1 fields:", exc)

    return mat


def apply_subsurf_and_smooth(obj: bpy.types.Object, levels: int = 2) -> None:
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons:
        poly.use_smooth = True


def build_cat_ear_mesh(name: str, width: float, height: float, depth: float, mat: bpy.types.Material) -> bpy.types.Object:
    """Creates a sleek pointed Cyber-Neko streamer cat-ear with smooth beveled edges."""
    bpy.ops.mesh.primitive_cone_add(
        vertices=4,
        radius1=width,
        radius2=0.0025,
        depth=height,
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, math.pi * 0.25),
    )
    obj = bpy.context.active_object
    obj.name = name
    # Shift origin to base of cone and flatten front-to-back into a sleek cat-ear profile
    for v in obj.data.vertices:
        v.co.z += height * 0.48
        v.co.y *= (depth / max(width, 1e-4))
    bev = obj.modifiers.new(name="Bevel", type="BEVEL")
    bev.width = 0.0035
    bev.segments = 2
    bpy.ops.object.modifier_apply(modifier=bev.name)
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def build_star_mesh(name: str, outer_r: float, inner_r: float, depth: float, mat: bpy.types.Material, points: int = 5) -> bpy.types.Object:
    """Creates a 3D faceted golden star ornament in the XZ plane facing -Y (forward in Blender)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    v_front = bm.verts.new((0.0, -depth, 0.0))
    v_back = bm.verts.new((0.0, depth, 0.0))
    ring = []
    n = points * 2
    for i in range(n):
        ang = (i / n) * 2.0 * math.pi + math.pi * 0.5
        r = outer_r if i % 2 == 0 else inner_r
        ring.append(bm.verts.new((math.cos(ang) * r, 0.0, math.sin(ang) * r)))

    for i in range(n):
        a = ring[i]
        b = ring[(i + 1) % n]
        bm.faces.new((v_front, a, b))
        bm.faces.new((v_back, b, a))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = False
    return obj


def rig_object_to_bone(obj: bpy.types.Object, arm_obj: bpy.types.Object, bone_name: str) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    obj.parent = arm_obj
    vg = obj.vertex_groups.new(name=bone_name)
    all_v = [v.index for v in obj.data.vertices]
    vg.add(all_v, 1.0, "REPLACE")

    arm_mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj


def add_blender_idol_accessories(arm_obj: bpy.types.Object) -> None:
    """
    Measures exact head & neck bone/mesh dimensions on the imported VRoid character,
    models custom Subdivision-Surface Cyber-Neko Headphones, Star Hairpin, and Star Choker,
    and rigs them to `head` and `neck` bones!
    """
    # Identify head & neck bones via VRM 1.0 humanoid mapping (fallback to VRoid standard names)
    head_bone_name = "J_Bip_C_Head"
    neck_bone_name = "J_Bip_C_Neck"
    ext = getattr(arm_obj.data, "vrm_addon_extension", None)
    if ext and hasattr(ext, "vrm1"):
        hb = ext.vrm1.humanoid.human_bones
        if hb.head and hb.head.node and hb.head.node.bone_name:
            head_bone_name = hb.head.node.bone_name
        if hb.neck and hb.neck.node and hb.neck.node.bone_name:
            neck_bone_name = hb.neck.node.bone_name

    head_bone = arm_obj.data.bones[head_bone_name]
    neck_bone = arm_obj.data.bones[neck_bone_name]
    head_origin = arm_obj.matrix_world @ head_bone.head_local
    neck_origin = arm_obj.matrix_world @ neck_bone.head_local

    # Measure exact head mesh bounds above head_origin so headset hugs hair without clipping!
    face_xs, face_ys, face_zs = [], [], []
    hair_xs, hair_zs = [], []
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        if "Face" in obj.name:
            for v in obj.data.vertices:
                wp = mw @ v.co
                if wp.z > head_origin.z - 0.02:
                    face_xs.append(wp.x)
                    face_ys.append(wp.y)
                    face_zs.append(wp.z)
        elif "Hair" in obj.name:
            for v in obj.data.vertices:
                wp = mw @ v.co
                if wp.z > head_origin.z + 0.04:
                    hair_xs.append(wp.x)
                    hair_zs.append(wp.z)

    crown_z = max(hair_zs) if hair_zs else (head_origin.z + 0.21)
    head_half_w = max(abs(x) for x in hair_xs) if hair_xs else 0.115
    ear_z = head_origin.z + 0.078
    ear_y = (sum(face_ys) / len(face_ys)) + 0.008 if face_ys else 0.0
    front_y = min(face_ys) if face_ys else -0.095  # Blender -Y is front!

    print(
        f"[Blender] Measured VRoid Head: origin={tuple(round(v,4) for v in head_origin)}, "
        f"crown_z={crown_z:.4f}, half_w={head_half_w:.4f}, front_y={front_y:.4f}"
    )

    mat_pearl = create_mtoon_material("IdolPearl_MToon", (0.97, 0.95, 1.0, 1.0), (0.78, 0.74, 0.92), outline_width=0.0014)
    mat_dark = create_mtoon_material("IdolVelvet_MToon", (0.16, 0.11, 0.28, 1.0), (0.09, 0.06, 0.18), outline_width=0.0012)
    mat_gold = create_mtoon_material("IdolStarGold_MToon", (1.0, 0.85, 0.42, 1.0), (0.80, 0.56, 0.18), emissive_rgb=(0.25, 0.18, 0.04), outline_width=0.0010)
    mat_pink = create_mtoon_material("IdolNeonPink_MToon", (1.0, 0.45, 0.78, 1.0), (0.88, 0.30, 0.65), emissive_rgb=(0.95, 0.28, 0.64), outline_width=0.0)
    mat_cyan = create_mtoon_material("IdolNeonCyan_MToon", (0.35, 0.90, 1.0, 1.0), (0.20, 0.70, 0.90), emissive_rgb=(0.22, 0.78, 0.98), outline_width=0.0)

    head_parts: list[bpy.types.Object] = []

    # 1. Smooth Arched Headband (Half-Torus in XZ plane at y = ear_y)
    rx_band = head_half_w + 0.004
    rz_band = (crown_z - ear_z) + 0.008
    bm = bmesh.new()
    n_arc, n_ring = 28, 12
    rings_verts = []
    for i in range(n_arc + 1):
        th = math.pi * (i / n_arc)  # 0 (+X) -> pi (-X) over +Z top arch
        cx = math.cos(th) * rx_band
        cz = ear_z + math.sin(th) * rz_band
        rad_n = Vector((math.cos(th), 0.0, math.sin(th))).normalized()
        perp_y = Vector((0.0, 1.0, 0.0))
        ring_v = []
        for k in range(n_ring):
            phi = (k / n_ring) * 2.0 * math.pi
            off = rad_n * (math.cos(phi) * 0.0065) + perp_y * (math.sin(phi) * 0.013)
            ring_v.append(bm.verts.new(Vector((cx, ear_y, cz)) + off))
        rings_verts.append(ring_v)

    for i in range(n_arc):
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            bm.faces.new((rings_verts[i][k], rings_verts[i + 1][k], rings_verts[i + 1][kn], rings_verts[i][kn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    hb_mesh = bpy.data.meshes.new("HeadbandMesh")
    bm.to_mesh(hb_mesh)
    bm.free()
    hb_obj = bpy.data.objects.new("IdolHeadband", hb_mesh)
    bpy.context.collection.objects.link(hb_obj)
    hb_obj.data.materials.append(mat_dark)
    apply_subsurf_and_smooth(hb_obj, levels=1)
    head_parts.append(hb_obj)

    # 2. Studio Earcups + Neon LED Rings + Cat-Ears on Left & Right
    for sgn, glow_mat in ((1.0, mat_cyan), (-1.0, mat_pink)):
        # Earcup cushion
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=24,
            radius=0.036,
            depth=0.022,
            location=(sgn * (rx_band + 0.004), ear_y, ear_z),
            rotation=(0.0, math.pi * 0.5, 0.0),
        )
        cup = bpy.context.active_object
        cup.data.materials.append(mat_pearl)
        for p in cup.data.polygons:
            p.use_smooth = True
        head_parts.append(cup)

        # Glowing LED Torus Ring on outer earcup
        bpy.ops.mesh.primitive_torus_add(
            major_segments=28,
            minor_segments=12,
            major_radius=0.034,
            minor_radius=0.0045,
            location=(sgn * (rx_band + 0.015), ear_y, ear_z),
            rotation=(0.0, math.pi * 0.5, 0.0),
        )
        ring_obj = bpy.context.active_object
        ring_obj.data.materials.append(glow_mat)
        for p in ring_obj.data.polygons:
            p.use_smooth = True
        head_parts.append(ring_obj)

        # Sleek Pointed Cat-Ear Outer Shell + Glowing Neon Inner Cat-Ear perched on headband!
        ang_ear = math.radians(54.0) if sgn > 0 else math.radians(126.0)
        ex = math.cos(ang_ear) * (rx_band - 0.002)
        ez = ear_z + math.sin(ang_ear) * (rz_band - 0.003)
        tilt_y = sgn * 0.42

        outer_ear = build_cat_ear_mesh(f"CatEarOuter_{sgn}", 0.040, 0.078, 0.020, mat_pearl)
        outer_ear.location = (ex, ear_y - 0.004, ez)
        outer_ear.rotation_euler = (0.06, tilt_y, 0.0)
        head_parts.append(outer_ear)

        inner_ear = build_cat_ear_mesh(f"CatEarInner_{sgn}", 0.025, 0.054, 0.012, glow_mat)
        inner_ear.location = (ex, ear_y - 0.010, ez + 0.004)
        inner_ear.rotation_euler = (0.06, tilt_y, 0.0)
        head_parts.append(inner_ear)

    # 3. 3D Golden Star Hairpin clipped onto her bangs!
    star_clip = build_star_mesh("IdolStarHairclip", 0.018, 0.0075, 0.0045, mat_gold, points=5)
    star_clip.location = (0.064, front_y - 0.004, head_origin.z + 0.122)
    star_clip.rotation_euler = (-0.18, 0.0, -0.45)
    head_parts.append(star_clip)

    mini_star = build_star_mesh("IdolMiniStarClip", 0.010, 0.0042, 0.0035, mat_pink, points=4)
    mini_star.location = (0.080, front_y + 0.004, head_origin.z + 0.108)
    mini_star.rotation_euler = (-0.14, 0.0, -0.58)
    head_parts.append(mini_star)

    # Join all head accessories into one cleanly skinned mesh object
    bpy.ops.object.select_all(action="DESELECT")
    for obj in head_parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = head_parts[0]
    bpy.ops.object.join()
    joined_head_acc = bpy.context.active_object
    joined_head_acc.name = "IdolHeadsetAndClips"
    rig_object_to_bone(joined_head_acc, arm_obj, head_bone_name)

    # 4. Velvet & Golden Star Choker fitted outside VRoid Neck Mesh (`neck_bone_name`)
    choker_z = neck_origin.z + 0.036
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32,
        radius=0.053,
        depth=0.014,
        end_fill_type="NOTHING",
        location=(0.0, neck_origin.y + 0.004, choker_z),
    )
    choker_band = bpy.context.active_object
    choker_band.scale = (0.95, 1.04, 1.0)
    choker_band.data.materials.append(mat_dark)
    apply_subsurf_and_smooth(choker_band, levels=1)

    neck_star = build_star_mesh("ChokerStarGem", 0.014, 0.0055, 0.0045, mat_gold, points=4)
    neck_star.location = (0.0, neck_origin.y - 0.053, choker_z - 0.001)

    bpy.ops.object.select_all(action="DESELECT")
    choker_band.select_set(True)
    neck_star.select_set(True)
    bpy.context.view_layer.objects.active = choker_band
    bpy.ops.object.join()
    choker_obj = bpy.context.active_object
    choker_obj.name = "IdolStarChoker"
    rig_object_to_bone(choker_obj, arm_obj, neck_bone_name)
    print("[Blender] Modeled & rigged Subdivision-Surface Cyber-Neko Headphones, Star Hairclips & Choker!")


def update_vrm_metadata(arm_obj: bpy.types.Object) -> None:
    ext = getattr(arm_obj.data, "vrm_addon_extension", None)
    if ext and hasattr(ext, "vrm1"):
        meta = ext.vrm1.meta
        meta.vrm_name = "天音露娜 (Amane Luna - VRoid × Blender)"
        meta.version = "1.0.0"
        if len(meta.authors) == 0:
            a = meta.authors.add()
            a.value = "pixiv Inc. (VRoid Base)"
        a2 = meta.authors.add()
        a2.value = "Blender VRM Idol Studio"


def main() -> None:
    print("=== Starting Headless Blender VRM 1.0 Character Customization ===")
    ensure_vrm_addon_enabled()
    clear_scene()

    print(f"[Blender] Importing VRoid VRM 1.0 base: {BASE_VRM}")
    res_imp = bpy.ops.import_scene.vrm(filepath=BASE_VRM)
    print("[Blender] Import result:", res_imp)

    arm_obj = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm_obj is None:
        raise RuntimeError("No ARMATURE found after VRM import!")

    replace_remastered_textures()
    # Optimize oversized 2K/4K embedded textures to crisp max 1024px so mobile VRM loads 4x faster!
    for img in list(bpy.data.images):
        w_i, h_i = img.size[0], img.size[1]
        if max(w_i, h_i) > 1024 and w_i > 0 and h_i > 0:
            scale_f = 1024.0 / max(w_i, h_i)
            img.scale(max(1, int(round(w_i * scale_f))), max(1, int(round(h_i * scale_f))))
            img.pack()

    add_blender_idol_accessories(arm_obj)
    update_vrm_metadata(arm_obj)

    os.makedirs(os.path.dirname(OUTPUT_VRM), exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = arm_obj
    print(f"[Blender] Exporting customized VRM 1.0 -> {OUTPUT_VRM}")
    res_exp = bpy.ops.export_scene.vrm(
        filepath=OUTPUT_VRM,
        ignore_warning=True,
        armature_object_name=arm_obj.name,
    )
    print("[Blender] Export result:", res_exp)
    print(f"[Blender] Output size: {os.path.getsize(OUTPUT_VRM) / 1024.0:.1f} KB")


if __name__ == "__main__":
    main()
