"""
Headless Blender 5.3 + VRM Add-on Dual Character Generator:
Builds TWO distinct VRM 1.0 characters matching the user's two JCMKEC PE uniform reference images:
  1. `public/models/jcmkec-girl.vrm` — JCMKEC 女同學 (高馬尾 + 中分八字瀏海 + JCMKEC 紅白運動服與黑長褲)
  2. `public/models/jcmkec-boy.vrm`  — JCMKEC 男同學 (清爽微旁分短髮 + 陽光少年體態 + JCMKEC 紅白運動服與黑長褲)
"""

from __future__ import annotations
import math
import os
import sys
from typing import Any
import zipfile
import bpy
import bmesh
from mathutils import Vector

TOOLS_DIR = r"C:\Users\jcmkec\.gemini\antigravity\brain\b9d3928f-ca1a-49f1-a23b-2e47fea2931c\scratch\vrm_tools"
TEX_DIR = os.path.join(TOOLS_DIR, "jcmkec_textures")
BASE_VRM = os.path.join(TOOLS_DIR, "VRM1_Constraint_Twist_Sample.vrm")
LEGACY_ZIP = os.path.join(TOOLS_DIR, "VRM_Addon_for_Blender-4_10_5.zip")

PROJECT_ROOT = r"C:\Users\jcmkec\.gemini\antigravity\scratch\vtuber-ai-motion-game"
OUT_GIRL_VRM = os.path.join(PROJECT_ROOT, "public", "models", "jcmkec-girl.vrm")
OUT_BOY_VRM = os.path.join(PROJECT_ROOT, "public", "models", "jcmkec-boy.vrm")


def ensure_vrm_addon_enabled() -> None:
    if "vrm" in dir(bpy.ops.import_scene) and "vrm" in dir(bpy.ops.export_scene):
        return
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


def clear_scene() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)


def apply_jcmkec_textures(is_boy: bool) -> None:
    replacements = {
        "Tops_01": os.path.join(TEX_DIR, "Tops_JCMKEC.png"),
        "Shoes_01": os.path.join(TEX_DIR, "Shoes_JCMKEC.png"),
        "Hair_00": os.path.join(TEX_DIR, "Hair_Black.png"),
        "HairBack_00": os.path.join(TEX_DIR, "HairBack_Black.png"),
        "EyeIris_00": os.path.join(TEX_DIR, "EyeIris_Brown.png"),
        "Body_00": os.path.join(TEX_DIR, "Body_Warm.png"),
        "Face_00": os.path.join(TEX_DIR, "Face_Boy.png" if is_boy else "Face_Girl.png"),
        "FaceBrow_00": os.path.join(TEX_DIR, "FaceBrow_Black.png"),
    }
    if is_boy:
        replacements["FaceEyeline_00"] = os.path.join(TEX_DIR, "FaceEyeline_Boy.png")

    for img in list(bpy.data.images):
        base_key = img.name.split(".")[0]
        for key, new_png in replacements.items():
            if base_key == key and os.path.exists(new_png):
                if img.packed_file:
                    img.unpack(method="REMOVE")
                img.filepath = new_png
                img.filepath_raw = new_png
                img.source = "FILE"
                img.reload()
                img.pack()
                break

    # Optimize oversized 2K/4K maps to crisp max 1024px for fast web loading
    for img in list(bpy.data.images):
        w_i, h_i = img.size[0], img.size[1]
        if max(w_i, h_i) > 1024 and w_i > 0 and h_i > 0:
            sf = 1024.0 / max(w_i, h_i)
            img.scale(max(1, int(round(w_i * sf))), max(1, int(round(h_i * sf))))
            img.pack()

    # Adjust hair MToon shade color from brown to cool charcoal-black so shadows match black hair!
    for mat in bpy.data.materials:
        if "HAIR" in mat.name.upper():
            ext = getattr(mat, "vrm_addon_extension", None)
            if ext and hasattr(ext, "mtoon1"):
                try:
                    m1 = ext.mtoon1
                    m1.pbr_metallic_roughness.base_color_factor = (1.0, 1.0, 1.0, 1.0)
                    m1.extensions.vrmc_materials_mtoon.shade_color_factor = (0.55, 0.54, 0.58)
                    m1.extensions.vrmc_materials_mtoon.outline_color_factor = (0.08, 0.07, 0.08)
                except Exception:
                    pass
        elif "TOPS" in mat.name.upper():
            ext = getattr(mat, "vrm_addon_extension", None)
            if ext and hasattr(ext, "mtoon1"):
                try:
                    m1 = ext.mtoon1
                    m1.extensions.vrmc_materials_mtoon.shade_color_factor = (0.78, 0.68, 0.70)
                    m1.extensions.vrmc_materials_mtoon.outline_color_factor = (0.28, 0.06, 0.08)
                except Exception:
                    pass


def sculpt_v_neck_and_male_torso(body_obj: bpy.types.Object, is_boy: bool) -> None:
    """
    1. Sculpts the front collar of Tops_01_CLOTH into a realistic 3D V-Neck matching the JCMKEC PE shirt!
    2. For the male student (`is_boy=True`), flattens the female bust contour and gives an athletic straight waist & broader shoulders!
    """
    mesh = body_obj.data
    top_mat_indices = {
        i for i, m in enumerate(mesh.materials) if m and "Tops_01" in m.name
    }
    top_vert_indices = set()
    for poly in mesh.polygons:
        if poly.material_index in top_mat_indices:
            top_vert_indices.update(poly.vertices)

    for v in mesh.vertices:
        co = v.co  # Blender coords: +X left, -Y front, +Z up
        # 1. V-Neck dip on front shirt collar (|x| < 0.068, y < -0.02, z in [1.22, 1.32])
        if v.index in top_vert_indices and co.y < -0.02 and 1.22 < co.z < 1.32 and abs(co.x) < 0.068:
            v_factor = max(0.0, 1.0 - abs(co.x) / 0.064) ** 1.15
            z_band = max(0.0, 1.0 - abs(co.z - 1.275) / 0.052)
            co.z -= 0.036 * v_factor * z_band

        # 2. Male athletic chest & waist resculpt
        if is_boy:
            # Flatten female bust protrusion on front chest (z in [1.03, 1.25], y < -0.03, |x| < 0.14)
            if 1.02 < co.z < 1.25 and co.y < -0.03 and abs(co.x) < 0.145:
                bust_z = math.exp(-(((co.z - 1.145) / 0.065) ** 2))
                bust_x = math.exp(-(((abs(co.x) - 0.055) / 0.065) ** 2))
                # Pull protruding chest (-Y) back toward flat male athletic chest plane
                excess = max(0.0, (-co.y) - 0.088)
                co.y += excess * 0.86 * bust_z * (0.35 + 0.65 * bust_x)

            # Straighten hourglass female waist into athletic boy T-shirt waist (z in [0.84, 1.08])
            if 0.83 < co.z < 1.10 and abs(co.x) < 0.18:
                waist_band = math.exp(-(((co.z - 0.97) / 0.08) ** 2))
                co.x *= (1.0 + 0.12 * waist_band)
                co.y *= (1.0 + 0.06 * waist_band)

            # Slightly broader boy shoulders & upper arms (z > 1.12)
            if co.z > 1.12 and abs(co.x) > 0.04:
                sh_band = min(1.0, (co.z - 1.12) / 0.12)
                co.x *= (1.0 + 0.055 * sh_band)

    mesh.update()


def build_full_length_track_pants(body_obj: bpy.types.Object, arm_obj: bpy.types.Object) -> bpy.types.Object:
    """
    Creates 3D Full-Length Black Athletic Track Pants (`JCMKEC_TrackPants`) directly from VRoid's
    rigged lower-body topology so hip/thigh/knee bone weights deform 100% natively,
    inflates & relaxes into loose jogger pants with gathered ankle cuffs, maps UVs to
    `TrackPants_JCMKEC.png` (double red outer side stripes + red 'JCMKEC' left-thigh logo),
    and removes the old shorts & hidden inner leg skin faces!
    """
    # 1. Create MToon material with TrackPants_JCMKEC.png
    pants_png = os.path.join(TEX_DIR, "TrackPants_JCMKEC.png")
    pants_img = bpy.data.images.load(pants_png)
    pants_img.pack()

    mat = bpy.data.materials.new(name="TrackPants_JCMKEC_CLOTH")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    tex_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex_node.image = pants_img
    if bsdf:
        mat.node_tree.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.75

    ext = getattr(mat, "vrm_addon_extension", None)
    if ext and hasattr(ext, "mtoon1"):
        m1 = ext.mtoon1
        m1.enabled = True
        try:
            m1.pbr_metallic_roughness.base_color_factor = (1.0, 1.0, 1.0, 1.0)
            m1.pbr_metallic_roughness.base_color_texture.index.source = pants_img
            m1.extensions.vrmc_materials_mtoon.shade_color_factor = (0.72, 0.72, 0.76)
            m1.extensions.vrmc_materials_mtoon.shade_multiply_texture.index.source = pants_img
            m1.extensions.vrmc_materials_mtoon.shading_toony_factor = 0.90
            m1.extensions.vrmc_materials_mtoon.shading_shift_factor = -0.10
            m1.extensions.vrmc_materials_mtoon.outline_width_mode = "worldCoordinates"
            m1.extensions.vrmc_materials_mtoon.outline_width_factor = 0.0014
            m1.extensions.vrmc_materials_mtoon.outline_color_factor = (0.06, 0.06, 0.08)
        except Exception as exc:
            print("[Blender] TrackPants mtoon1 note:", exc)

    # 2. Duplicate Body object -> JCMKEC_TrackPants (inheriting all vertex groups & Armature modifier!)
    pants_mesh = body_obj.data.copy()
    pants_mesh.name = "JCMKEC_TrackPants_Mesh"
    pants_obj = body_obj.copy()
    pants_obj.name = "JCMKEC_TrackPants"
    pants_obj.data = pants_mesh
    bpy.context.collection.objects.link(pants_obj)

    skin_mat_indices = {
        i for i, m in enumerate(pants_mesh.materials) if m and "Body_00_SKIN" in m.name
    }

    # Keep only leg & pelvis skin polygons (z in [0.092, 0.895] and |x| < 0.175)
    bm = bmesh.new()
    bm.from_mesh(pants_mesh)
    bm.faces.ensure_lookup_table()
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if (f.material_index not in skin_mat_indices) or not (0.090 <= c.z <= 0.895 and abs(c.x) < 0.175):
            to_del.append(f)
    bmesh.ops.delete(bm, geom=to_del, context="FACES")

    # Remove isolated loose verts
    loose_v = [v for v in bm.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

    # Smooth & relax anatomical knee/calf contours into loose athletic jogger pants
    for _ in range(4):
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.45, use_axis_x=True, use_axis_y=True, use_axis_z=False)

    # Compute leg centerline (cx, cy) smoothly up to z=0.855 so inner thighs inflate INWARD
    # (closing the VRoid groin gap instead of prying inner-thigh vertices outward!)
    bm.verts.ensure_lookup_table()
    for v in bm.verts:
        z = v.co.z
        is_left = v.co.x >= 0.0
        leg_sgn = 1.0 if is_left else -1.0

        # Smooth transition from leg axis (±0.075) below z=0.835 to pelvis center (0.0) above z=0.885
        pelvis_blend = max(0.0, min(1.0, (z - 0.835) / 0.050))
        cx = leg_sgn * 0.075 * (1.0 - pelvis_blend)

        t_down = max(0.0, min(1.0, (0.85 - z) / 0.74))
        cy = (0.002 + 0.032 * math.sin(min(1.0, t_down * 1.15) * math.pi * 0.72)) * (1.0 - pelvis_blend)

        rad_vec = Vector((v.co.x - cx, v.co.y - cy, 0.0))
        r_len = rad_vec.length
        if r_len > 1e-5:
            rad_dir = rad_vec / r_len
            cuff_t = max(0.0, min(1.0, (z - 0.095) / 0.055))
            waist_t = max(0.0, min(1.0, (0.895 - z) / 0.065))
            jogger_puff = 0.0050 + 0.0140 * min(cuff_t, waist_t)
            if 0.13 < z < 0.46:
                jogger_puff += 0.0055 * math.sin(((z - 0.13) / 0.33) * math.pi)

            new_x = v.co.x + rad_dir.x * jogger_puff
            new_y = v.co.y + rad_dir.y * jogger_puff

            # Relax anatomical groin cleft (z in [0.735, 0.865], inner side |x| < 0.065) into a realistic
            # loose track-pants front/back rise so there is zero diamond hole under the PE shirt hem!
            if 0.725 <= z <= 0.875 and (new_x * leg_sgn) < 0.055:
                rise_z = math.sin(max(0.0, min(1.0, (z - 0.725) / 0.150)) * math.pi)
                shirt_tuck = 1.0 - 0.55 * max(0.0, min(1.0, (z - 0.810) / 0.035))
                inner_t = max(0.0, min(1.0, (0.055 - (new_x * leg_sgn)) / 0.055))
                pull_to_seam = rise_z * inner_t
                # Pull inner rise seam flush to ±0.0012m at center & drape front/back smoothly outward
                target_seam_x = leg_sgn * (0.0012 + 0.006 * max(0.0, (0.765 - z) / 0.04))
                new_x = new_x * (1.0 - 0.88 * pull_to_seam) + target_seam_x * (0.88 * pull_to_seam)
                if abs(new_y) < 0.065:
                    y_sgn = -1.0 if new_y <= 0.0 else 1.0
                    min_drape_y = 0.052 * rise_z * inner_t * shirt_tuck
                    if abs(new_y) < min_drape_y:
                        new_y = y_sgn * (abs(new_y) * 0.35 + min_drape_y * 0.65)

            # Prevent left/right inner leg meshes from crossing past the midline x=0
            if (v.co.x * leg_sgn) > 0.0005 and (new_x * leg_sgn) < 0.0010:
                new_x = leg_sgn * 0.0010

            v.co.x = new_x
            v.co.y = new_y

    # Add an internal black athletic crotch/rise gusset block (z=0.748..0.865) inside the pants waist
    # so even under extreme hip/leg animations, zero background pixels can ever peek through!
    gusset_verts = bmesh.ops.create_cube(bm, size=1.0)["verts"]
    gusset_set = set(gusset_verts)
    for gv in gusset_verts:
        gv.co.x *= 0.044   # spans x in [-0.022, +0.022]
        gv.co.y = gv.co.y * 0.104 - 0.004  # spans y in [-0.056, +0.048] safely inside front/back pants fabric
        gv.co.z = 0.806 + gv.co.z * 0.106  # spans z in [0.753, 0.859], bottom tucked cleanly under shirt & rise!

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Assign clean cylindrical UVs per face loop matching TrackPants_JCMKEC.png!
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        f.material_index = 0
        if all(lp.vert in gusset_set for lp in f.loops):
            for lp in f.loops:
                lp[uv_layer].uv = (0.04, 0.92)
            continue
        f_center = f.calc_center_median()
        is_left_face = f_center.x >= 0.0
        cx = 0.076 if is_left_face else -0.076

        raw_phis = []
        v_coords = []
        for loop in f.loops:
            co = loop.vert.co
            t_down = max(0.0, min(1.0, (0.85 - co.z) / 0.74))
            cy = 0.002 + 0.032 * math.sin(min(1.0, t_down * 1.15) * math.pi * 0.72)
            dx = (co.x - cx) if is_left_face else -(co.x - cx)
            dy = co.y - cy
            # theta: 0 at front (-Y), +pi/2 at outer (+X for left, -X for right), pi at back (+Y), -pi/2 at inner
            theta = math.atan2(dx, -dy)
            phi = (theta + math.pi * 0.5) % (2.0 * math.pi)  # 0 inner -> pi/2 front -> pi outer -> 3pi/2 back
            raw_phis.append(phi)
            v_uv = 1.0 - max(0.0, min(1.0, (0.885 - co.z) / (0.885 - 0.092)))  # Blender PNG UV: v=1 top of image, v=0 bottom!
            v_coords.append(v_uv)

        # Prevent inner-thigh 0..2pi seam wrap streak
        if max(raw_phis) - min(raw_phis) > math.pi:
            raw_phis = [p + 2.0 * math.pi if p < math.pi else p for p in raw_phis]

        u_offset = 0.0 if is_left_face else 0.5
        for loop, phi, v_uv in zip(f.loops, raw_phis, v_coords):
            u_local = min(0.498, max(0.002, (phi / (2.0 * math.pi)) * 0.5))
            loop[uv_layer].uv = (u_offset + u_local, v_uv)

    bm.to_mesh(pants_mesh)
    bm.free()

    # Ensure gusset vertices (which have no inherited vertex groups yet) are weighted to J_Bip_C_Hips!
    hips_vg = pants_obj.vertex_groups.get("J_Bip_C_Hips")
    if hips_vg:
        for v in pants_mesh.vertices:
            if len(v.groups) == 0:
                hips_vg.add([v.index], 1.0, "REPLACE")

    pants_mesh.materials.clear()
    pants_mesh.materials.append(mat)
    for poly in pants_mesh.polygons:
        poly.use_smooth = True
    pants_mesh.update()

    # 3. Clean up Body mesh: remove old Bottoms_01_CLOTH shorts & hidden inner leg skin faces!
    bottoms_mat_indices = {
        i for i, m in enumerate(body_obj.data.materials) if m and "Bottoms_01" in m.name
    }
    body_skin_indices = {
        i for i, m in enumerate(body_obj.data.materials) if m and "Body_00_SKIN" in m.name
    }
    bm_b = bmesh.new()
    bm_b.from_mesh(body_obj.data)
    del_body_faces = []
    for f in bm_b.faces:
        c = f.calc_center_median()
        if f.material_index in bottoms_mat_indices:
            del_body_faces.append(f)
        elif f.material_index in body_skin_indices and (0.115 < c.z < 0.835) and abs(c.x) < 0.17:
            del_body_faces.append(f)
    bmesh.ops.delete(bm_b, geom=del_body_faces, context="FACES")
    loose_bv = [v for v in bm_b.verts if not v.link_faces]
    if loose_bv:
        bmesh.ops.delete(bm_b, geom=loose_bv, context="VERTS")
    bm_b.to_mesh(body_obj.data)
    bm_b.free()
    body_obj.data.update()

    return pants_obj


def _cubic_bezier(p0: Vector, p1: Vector, p2: Vector, p3: Vector, t: float) -> Vector:
    u = 1.0 - t
    return (u ** 3) * p0 + 3.0 * (u ** 2) * t * p1 + 3.0 * u * (t ** 2) * p2 + (t ** 3) * p3


def _add_bezier_hair_clump_to_bmesh(
    bm: bmesh.types.BMesh,
    uv_layer: Any,
    pts: tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]],
    width: float,
    thick: float,
    head_center: Vector,
    n_seg: int = 14,
    n_prof: int = 8,
) -> list[bmesh.types.BMVert]:
    cp0, cp1, cp2, cp3 = (Vector(p) for p in pts)
    centers = [_cubic_bezier(cp0, cp1, cp2, cp3, i / (n_seg - 1.0)) for i in range(n_seg)]
    rings: list[list[bmesh.types.BMVert]] = []
    created_verts: list[bmesh.types.BMVert] = []

    for si in range(n_seg):
        t = si / (n_seg - 1.0)
        c = centers[si]
        tang = (centers[si + 1] - c) if si < n_seg - 1 else (c - centers[si - 1])
        if tang.length < 1e-6:
            tang = Vector((0.0, 0.0, -1.0))
        tang.normalize()

        out = c - head_center
        if out.length < 1e-5:
            out = Vector((0.0, 1.0, 0.0))
        out.normalize()

        lat = tang.cross(out)
        if lat.length < 1e-5:
            lat = Vector((1.0, 0.0, 0.0))
        lat.normalize()
        nrm = lat.cross(tang).normalized()

        # Smooth hair clump taper from root to pointed tip
        env = (math.sin(min(1.0, 0.22 + t * 0.78) * math.pi) ** 0.65) * (1.0 - 0.82 * (t ** 2.3))
        if t < 0.15:
            env = max(env, 0.60 + t * 2.0)
        w_c = max(0.0012, width * env)
        th_c = max(0.0008, thick * env)

        ring: list[bmesh.types.BMVert] = []
        for pi in range(n_prof):
            ang = (pi / n_prof) * 2.0 * math.pi
            ca, sa = math.cos(ang), math.sin(ang)
            ridge = math.copysign(abs(sa) ** 0.78, sa)
            v = bm.verts.new(c + lat * (ca * w_c) + nrm * (ridge * th_c))
            ring.append(v)
            created_verts.append(v)
        rings.append(ring)

    for si in range(n_seg - 1):
        v0 = 1.0 - (si / (n_seg - 1.0))
        v1 = 1.0 - ((si + 1) / (n_seg - 1.0))
        for pi in range(n_prof):
            pn = (pi + 1) % n_prof
            u0 = pi / n_prof
            u1 = (pi + 1) / n_prof
            f = bm.faces.new((rings[si][pi], rings[si + 1][pi], rings[si + 1][pn], rings[si][pn]))
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u0, v1)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u1, v0)

    return created_verts


def customize_girl_high_ponytail(hair_obj: bpy.types.Object, arm_obj: bpy.types.Object) -> None:
    """
    Transforms the VRoid Hair into Reference Image 1's High Ponytail + Center-Parted Curtain Bangs:
    1. Trims away long loose down-hanging back/shoulder strands (`min_z < 1.34`), keeping VRoid's
       front bangs, crown volume, and slender jawline side-locks!
    2. Sculpts a natural center-parted curtain bangs silhouette (`中分八字瀏海`).
    3. Adds a lush 11-clump 3D High Ponytail (`高馬尾`) with elastic hair tie, angled slightly so its
       silky cascade peeks visibly behind her neck/ear from the front view just like Reference Image 1,
       skinned to a real 3-bone `VRMC_springBone` ponytail chain!
    """
    head_bone_name = "J_Bip_C_Head"
    # Add 3-bone Ponytail SpringBone chain to Armature in Edit Mode!
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_obj.data.edit_bones
    head_eb = eb[head_bone_name]

    pt_coords = [
        ("J_Sec_Ponytail_01", Vector((0.010, 0.102, 1.548)), Vector((0.032, 0.165, 1.515))),
        ("J_Sec_Ponytail_02", Vector((0.032, 0.165, 1.515)), Vector((0.056, 0.182, 1.385))),
        ("J_Sec_Ponytail_03", Vector((0.056, 0.182, 1.385)), Vector((0.068, 0.168, 1.235))),
    ]
    prev_b = head_eb
    for bname, h_co, t_co in pt_coords:
        nb = eb.new(bname)
        nb.head = h_co
        nb.tail = t_co
        nb.parent = prev_b
        nb.use_connect = (prev_b != head_eb)
        prev_b = nb
    bpy.ops.object.mode_set(mode="OBJECT")

    # Register Ponytail SpringBone chain in VRM 1.0 SpringBone extension!
    ext = getattr(arm_obj.data, "vrm_addon_extension", None)
    if ext and hasattr(ext, "spring_bone1"):
        try:
            sb = ext.spring_bone1
            sp = sb.springs.add()
            sp.vrm_name = "HighPonytail"
            for bname in ("J_Sec_Ponytail_01", "J_Sec_Ponytail_02", "J_Sec_Ponytail_03"):
                j = sp.joints.add()
                j.node.bone_name = bname
                j.hit_radius = 0.025
                j.stiffness = 0.85
                j.gravity_power = 0.20
                j.drag_force = 0.35
        except Exception as exc:
            print("[Blender] Ponytail spring registration note:", exc)

    # Trim long hanging VRoid hair islands (min_z < 1.335), keep bangs & cute jawline side-locks!
    bm = bmesh.new()
    bm.from_mesh(hair_obj.data)
    bm.verts.ensure_lookup_table()

    # Connected components of Hair
    visited = set()
    del_verts = []
    for v in bm.verts:
        if v.index in visited:
            continue
        stack = [v]
        comp = []
        visited.add(v.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.link_edges:
                nxt = e.other_vert(cur)
                if nxt.index not in visited:
                    visited.add(nxt.index)
                    stack.append(nxt)
        min_z = min(cv.co.z for cv in comp)
        min_y = min(cv.co.y for cv in comp)  # -Y is front
        # Delete long down-hanging back/shoulder strands (min_z < 1.335)
        if min_z < 1.335:
            del_verts.extend(comp)
        else:
            # Gently part front center bangs (`中分八字瀏海`) around x=0, y < -0.045
            for cv in comp:
                if cv.co.y < -0.045 and cv.co.z < 1.54:
                    part_push = 0.011 * math.exp(-((cv.co.x / 0.032) ** 2)) * max(0.0, (1.54 - cv.co.z) / 0.10)
                    cv.co.x += math.copysign(part_push, cv.co.x if abs(cv.co.x) > 1e-4 else 1.0)
                    # Lift center forehead slightly to reveal dark arched eyebrows like Ref Image 1
                    center_lift = 0.014 * math.exp(-((cv.co.x / 0.028) ** 2))
                    cv.co.z += center_lift

    if del_verts:
        bmesh.ops.delete(bm, geom=del_verts, context="VERTS")

    # Add sculpted 11-strand High Ponytail + Hair Tie directly into a dedicated Ponytail mesh using Hair_00_HAIR material!
    bm.to_mesh(hair_obj.data)
    bm.free()
    hair_obj.data.update()

    hair_mat = hair_obj.data.materials[0]
    pt_mesh = bpy.data.meshes.new("HighPonytail_Mesh")
    bm_pt = bmesh.new()
    uv_pt = bm_pt.loops.layers.uv.verify()
    head_center = Vector((0.0, 0.01, 1.48))

    # 11 lush layered ponytail strands arching HIGH above crown (z~1.63) & draping visibly past +X ear/neck like Ref Image 1!
    for k in range(11):
        ang = (k / 11.0) * 2.0 * math.pi
        ox = math.cos(ang) * 0.024
        oz = math.sin(ang) * 0.020
        side_peek = 0.072 + ox * 1.55
        y_end = 0.125 + math.sin(ang) * 0.035
        z_end = 1.235 + (k % 3) * 0.024
        _add_bezier_hair_clump_to_bmesh(
            bm_pt,
            uv_pt,
            pts=(
                (0.012 + ox * 0.35, 0.085, 1.560 + oz * 0.35),
                (0.042 + ox * 0.90, 0.155, 1.632 + oz * 0.65),
                (side_peek * 0.95, 0.168 + math.sin(ang) * 0.025, 1.425),
                (side_peek + math.cos(ang) * 0.018, y_end, z_end),
            ),
            width=0.032,
            thick=0.017,
            head_center=head_center,
            n_seg=18,
            n_prof=8,
        )

    # Add sculpted center-parted curtain bang swoops + two slender jawline side-locks (weighted to head bone)
    curtain_strands = [
        # Center-parted left & right curtain bang swoops
        ((0.004, -0.045, 1.592), (0.048, -0.098, 1.575), (0.088, -0.086, 1.525), (0.102, -0.048, 1.462), 0.024, 0.010),
        ((-0.004, -0.045, 1.592), (-0.048, -0.098, 1.575), (-0.088, -0.086, 1.525), (-0.102, -0.048, 1.462), 0.024, 0.010),
        # Slender face-framing jawline side-locks in front of ears (matching Ref Image 1!)
        ((0.092, -0.022, 1.510), (0.104, -0.035, 1.465), (0.098, -0.038, 1.410), (0.086, -0.034, 1.362), 0.011, 0.006),
        ((-0.092, -0.022, 1.510), (-0.104, -0.035, 1.465), (-0.098, -0.038, 1.410), (-0.086, -0.034, 1.362), 0.011, 0.006),
    ]
    curtain_v_indices = set()
    for p0, p1, p2, p3, wb, tb in curtain_strands:
        cvs = _add_bezier_hair_clump_to_bmesh(bm_pt, uv_pt, (p0, p1, p2, p3), wb, tb, head_center, n_seg=14, n_prof=8)
        for cv in cvs:
            curtain_v_indices.add(cv)

    # Sleek dark ponytail tie ring at root (0.010, 0.100, 1.546)
    _add_bezier_hair_clump_to_bmesh(
        bm_pt,
        uv_pt,
        pts=(
            (-0.022, 0.098, 1.546),
            (-0.012, 0.122, 1.564),
            (0.032, 0.122, 1.564),
            (0.036, 0.096, 1.542),
        ),
        width=0.012,
        thick=0.010,
        head_center=head_center,
        n_seg=10,
        n_prof=6,
    )

    bmesh.ops.recalc_face_normals(bm_pt, faces=bm_pt.faces)
    bm_pt.to_mesh(pt_mesh)
    bm_pt.free()

    pt_obj = bpy.data.objects.new("JCMKEC_HighPonytail", pt_mesh)
    bpy.context.collection.objects.link(pt_obj)
    pt_obj.data.materials.append(hair_mat)
    for p in pt_obj.data.polygons:
        p.use_smooth = True

    # Parent to Armature and blend weights smoothly along J_Bip_C_Head -> J_Sec_Ponytail_01..03!
    pt_obj.parent = arm_obj
    vg_head = pt_obj.vertex_groups.new(name=head_bone_name)
    vg_p1 = pt_obj.vertex_groups.new(name="J_Sec_Ponytail_01")
    vg_p2 = pt_obj.vertex_groups.new(name="J_Sec_Ponytail_02")
    vg_p3 = pt_obj.vertex_groups.new(name="J_Sec_Ponytail_03")

    for v in pt_obj.data.vertices:
        # Curtain bangs & side-locks (front y < 0.05) stay 100% locked to head bone; ponytail back (y >= 0.05) sways with SpringBones!
        if v.co.y < 0.05:
            vg_head.add([v.index], 1.0, "REPLACE")
        elif v.co.y < 0.125 and v.co.z > 1.52:
            vg_head.add([v.index], 0.65, "REPLACE")
            vg_p1.add([v.index], 0.35, "REPLACE")
        elif v.co.z > 1.46:
            vg_p1.add([v.index], 0.75, "REPLACE")
            vg_p2.add([v.index], 0.25, "REPLACE")
        elif v.co.z > 1.34:
            vg_p2.add([v.index], 0.75, "REPLACE")
            vg_p3.add([v.index], 0.25, "REPLACE")
        else:
            vg_p3.add([v.index], 1.0, "REPLACE")

    arm_mod = pt_obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj


def customize_boy_short_hair_and_face(
    face_obj: bpy.types.Object, hair_obj: bpy.types.Object, arm_obj: bpy.types.Object
) -> None:
    """
    Transforms the head & hair into Reference Image 2's JCMKEC Male Student:
    1. Strengthens masculine eyebrows & subtle boyish jawline on Face Basis shape key (preserving all 18 expressions!).
    2. Replaces female long Hair with a sculpted 22-clump Stylized 60/40 Parted Short Black Male Hairstyle
       (`清爽微旁分逗號瀏海黑色短髮`) matching Reference Image 2!
    """
    head_bone_name = "J_Bip_C_Head"

    # 1. Thicker dark masculine eyebrows & subtle squarer boyish jawline on Face
    f_mesh = face_obj.data
    brow_mat_indices = {i for i, m in enumerate(f_mesh.materials) if m and "FaceBrow" in m.name}
    brow_verts = set()
    for poly in f_mesh.polygons:
        if poly.material_index in brow_mat_indices:
            brow_verts.update(poly.vertices)

    target_verts = f_mesh.shape_keys.key_blocks["Basis"].data if f_mesh.shape_keys else f_mesh.vertices
    for idx_v, v_item in enumerate(target_verts):
        co = v_item.co
        if idx_v in brow_verts:
            # Thicker masculine eyebrows (expand vertically around z ~ 1.480)
            dz = co.z - 1.480
            co.z = 1.480 + dz * 2.15
        # Subtle boyish jaw corner broadening (z in [1.355, 1.415])
        if 1.352 < co.z < 1.418 and co.y < 0.0:
            jaw_w = math.exp(-(((co.z - 1.378) / 0.026) ** 2))
            co.x *= (1.0 + 0.065 * jaw_w)
    f_mesh.update()

    # 2. Save Hair_00_HAIR material, remove female long Hair object, and sculpt 3D Short Male Hair!
    hair_mat = hair_obj.data.materials[0]
    bpy.data.objects.remove(hair_obj, do_unlink=True)

    boy_hair_mesh = bpy.data.meshes.new("BoyShortHair_Mesh")
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.verify()
    head_center = Vector((0.0, 0.012, 1.485))

    # A0) Solid dark charcoal inner scalp cap dome (eliminates any tiny white scalp gap between parted clumps!)
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=1.0)
    cap_del = []
    for v in list(bm.verts):
        # Upper hemisphere dome hugging top/sides of cranium (z in [1.48, 1.605])
        if v.co.z < -0.08 or (v.co.y < -0.55 and v.co.z < 0.28):
            cap_del.append(v)
        else:
            v.co = Vector((v.co.x * 0.104, 0.014 + v.co.y * 0.112, 1.488 + v.co.z * 0.116))
    if cap_del:
        bmesh.ops.delete(bm, geom=cap_del, context="VERTS")
    for f in bm.faces:
        for lp in f.loops:
            lp[uv_l].uv = (0.5, 0.5)

    # A) Fuller, Fluffier 60/40 Parted Front Comma/Curtain Forelocks (matching Ref Image 2!)
    front_clumps = [
        # Right-sweeping layered fluffy comma bangs (+X side, viewer's right)
        ((-0.022, -0.020, 1.616), (0.016, -0.096, 1.622), (0.045, -0.108, 1.562), (0.034, -0.095, 1.504), 0.032, 0.016),
        ((-0.008, -0.012, 1.622), (0.046, -0.092, 1.624), (0.076, -0.100, 1.560), (0.068, -0.086, 1.498), 0.034, 0.016),
        ((0.010, -0.004, 1.618), (0.074, -0.078, 1.608), (0.102, -0.080, 1.550), (0.096, -0.064, 1.484), 0.032, 0.015),
        ((0.026, 0.008, 1.610), (0.096, -0.052, 1.592), (0.116, -0.048, 1.532), (0.110, -0.036, 1.465), 0.028, 0.014),
        # Left-sweeping shorter side-curtain forelocks (-X side, viewer's left)
        ((-0.026, -0.018, 1.614), (-0.058, -0.090, 1.612), (-0.078, -0.096, 1.556), (-0.070, -0.084, 1.502), 0.030, 0.015),
        ((-0.034, -0.006, 1.612), (-0.084, -0.074, 1.598), (-0.104, -0.074, 1.544), (-0.098, -0.060, 1.482), 0.030, 0.015),
        ((-0.042, 0.008, 1.605), (-0.102, -0.046, 1.584), (-0.116, -0.042, 1.528), (-0.110, -0.032, 1.462), 0.027, 0.014),
    ]
    for p0, p1, p2, p3, wb, tb in front_clumps:
        _add_bezier_hair_clump_to_bmesh(bm, uv_l, (p0, p1, p2, p3), wb, tb, head_center, n_seg=14, n_prof=8)

    # B) Neat Short Sideburns in front of both ears (matching Ref Image 2!)
    for sgn in (-1.0, 1.0):
        _add_bezier_hair_clump_to_bmesh(
            bm,
            uv_l,
            (
                (sgn * 0.088, -0.010, 1.535),
                (sgn * 0.108, -0.016, 1.495),
                (sgn * 0.108, -0.018, 1.455),
                (sgn * 0.102, -0.016, 1.422),
            ),
            width=0.014,
            thick=0.008,
            head_center=head_center,
            n_seg=10,
            n_prof=6,
        )

    # C) Layered Fluffy Crown, Side & Tapered Back Short Hair Clumps (16 clumps around crown!)
    for k in range(16):
        # Span around sides & back (ang from -0.32*pi to +1.32*pi around +Y back & ±X sides)
        th = -0.28 * math.pi + (k / 15.0) * (1.56 * math.pi)
        cx_dir = math.cos(th)
        cy_dir = math.sin(th)  # +Y is back
        is_back = cy_dir > 0.25
        z_tip = 1.385 if is_back else 1.448
        r_mid = 0.118 if not is_back else 0.126
        r_tip = 0.106 if not is_back else 0.108
        _add_bezier_hair_clump_to_bmesh(
            bm,
            uv_l,
            (
                (-0.012 + cx_dir * 0.022, 0.010 + cy_dir * 0.022, 1.608),
                (cx_dir * (r_mid * 0.85), 0.012 + cy_dir * (r_mid * 0.90), 1.592),
                (cx_dir * r_mid, 0.015 + cy_dir * (r_mid * 1.04), (1.58 + z_tip) * 0.5),
                (cx_dir * r_tip, 0.014 + cy_dir * r_tip, z_tip),
            ),
            width=0.032,
            thick=0.014,
            head_center=head_center,
            n_seg=14,
            n_prof=8,
        )

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(boy_hair_mesh)
    bm.free()

    bh_obj = bpy.data.objects.new("JCMKEC_BoyShortHair", boy_hair_mesh)
    bpy.context.collection.objects.link(bh_obj)
    bh_obj.data.materials.append(hair_mat)
    for p in bh_obj.data.polygons:
        p.use_smooth = True

    bh_obj.parent = arm_obj
    vg = bh_obj.vertex_groups.new(name=head_bone_name)
    vg.add([v.index for v in bh_obj.data.vertices], 1.0, "REPLACE")
    arm_mod = bh_obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj


def build_character(is_boy: bool, vrm_title: str, out_vrm_path: str) -> None:
    role = "BOY" if is_boy else "GIRL"
    print(f"\n================ Building JCMKEC {role} -> {out_vrm_path} ================")
    clear_scene()
    bpy.ops.import_scene.vrm(filepath=BASE_VRM)

    arm_obj = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body_obj = next(o for o in bpy.data.objects if o.type == "MESH" and "Body" in o.name)
    face_obj = next(o for o in bpy.data.objects if o.type == "MESH" and "Face" in o.name)
    hair_obj = next(o for o in bpy.data.objects if o.type == "MESH" and "Hair" in o.name)

    apply_jcmkec_textures(is_boy=is_boy)
    sculpt_v_neck_and_male_torso(body_obj, is_boy=is_boy)
    build_full_length_track_pants(body_obj, arm_obj)

    if is_boy:
        customize_boy_short_hair_and_face(face_obj, hair_obj, arm_obj)
    else:
        customize_girl_high_ponytail(hair_obj, arm_obj)

    # Update VRM 1.0 Metadata
    ext = getattr(arm_obj.data, "vrm_addon_extension", None)
    if ext and hasattr(ext, "vrm1"):
        meta = ext.vrm1.meta
        meta.vrm_name = vrm_title
        meta.version = "1.0.0"
        a = meta.authors.add()
        a.value = "JCMKEC Blender x VRoid Studio"

    os.makedirs(os.path.dirname(out_vrm_path), exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = arm_obj
    res = bpy.ops.export_scene.vrm(
        filepath=out_vrm_path,
        ignore_warning=True,
        armature_object_name=arm_obj.name,
    )
    print(f"[Blender] Exported {role}: {res}, size = {os.path.getsize(out_vrm_path) / 1024.0:.1f} KB")


def main() -> None:
    ensure_vrm_addon_enabled()
    build_character(
        is_boy=False,
        vrm_title="JCMKEC 女同學 (運動服 VRM)",
        out_vrm_path=OUT_GIRL_VRM,
    )
    build_character(
        is_boy=True,
        vrm_title="JCMKEC 男同學 (運動服 VRM)",
        out_vrm_path=OUT_BOY_VRM,
    )


if __name__ == "__main__":
    main()
