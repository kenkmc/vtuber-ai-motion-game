"""
Compiles sculpted anime meshes, PNG textures, humanoid skeleton, morph targets,
VRMC_materials_mtoon cel-shading, and VRMC_springBone physics into a single
standards-compliant VRM 1.0 (.vrm) binary glTF 2.0 file.
"""

from __future__ import annotations
import json
import os
import struct
import sys
from typing import Any, Dict, List, Tuple
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from textures import (
    make_body_skin_texture,
    make_face_skin_texture,
    make_hair_texture,
    make_iris_texture,
    make_outfit_texture,
    make_stocking_texture,
)
from geometry import (
    MORPH_NAMES,
    BoneDef,
    PrimitiveMesh,
    build_body_and_costume,
    build_face_primitives,
    build_hair_and_headset,
    build_skeleton,
)


class BinaryBufferBuilder:
    def __init__(self) -> None:
        self.chunks: List[bytes] = []
        self.length = 0
        self.buffer_views: List[Dict[str, Any]] = []
        self.accessors: List[Dict[str, Any]] = []

    def _pad4(self) -> None:
        rem = self.length % 4
        if rem:
            pad = b"\x00" * (4 - rem)
            self.chunks.append(pad)
            self.length += len(pad)

    def add_bytes(self, raw: bytes, target: int | None = None, name: str | None = None) -> int:
        self._pad4()
        offset = self.length
        self.chunks.append(raw)
        self.length += len(raw)
        bv: Dict[str, Any] = {
            "buffer": 0,
            "byteOffset": offset,
            "byteLength": len(raw),
        }
        if target is not None:
            bv["target"] = target
        if name:
            bv["name"] = name
        idx = len(self.buffer_views)
        self.buffer_views.append(bv)
        return idx

    def add_accessor(
        self,
        arr: np.ndarray,
        acc_type: str,
        comp_type: int,
        target: int | None = None,
        with_minmax: bool = False,
        name: str | None = None,
    ) -> int:
        bv_idx = self.add_bytes(arr.tobytes(), target=target, name=name)
        acc: Dict[str, Any] = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if with_minmax:
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        if name:
            acc["name"] = name
        idx = len(self.accessors)
        self.accessors.append(acc)
        return idx

    def get_padded_bytes(self) -> bytes:
        self._pad4()
        return b"".join(self.chunks)


def _add_spring_leaf_bones(bones: List[BoneDef], bmap: Dict[str, int]) -> List[Tuple[str, List[str], float, float, float, List[int]]]:
    """
    Appends tip leaf nodes to SpringBone chains so the final skinned bone in each chain
    also receives full rotational physics in VRMC_springBone 1.0.
    Returns list of (spring_name, joint_bone_names, stiffness, gravity, drag, collider_group_indices).
    """
    chain_specs = [
        ("Ahoge", ["ahoge_0", "ahoge_1", "ahoge_2"], (-0.015, 1.655, 0.008), 1.35, 0.05, 0.25, [0]),
        ("SideHairL", ["sideHairL_0", "sideHairL_1", "sideHairL_2"], (0.080, 1.095, 0.048), 0.78, 0.16, 0.38, [0, 1]),
        ("SideHairR", ["sideHairR_0", "sideHairR_1", "sideHairR_2"], (-0.080, 1.095, 0.048), 0.78, 0.16, 0.38, [0, 1]),
        ("TwinTailL", ["tailL_0", "tailL_1", "tailL_2", "tailL_3"], (0.224, 0.885, -0.008), 0.68, 0.24, 0.34, [0, 1]),
        ("TwinTailR", ["tailR_0", "tailR_1", "tailR_2", "tailR_3"], (-0.224, 0.885, -0.008), 0.68, 0.24, 0.34, [0, 1]),
        ("WaistRibbonL", ["ribbonL_0", "ribbonL_1", "ribbonL_2"], (0.148, 0.435, -0.150), 0.55, 0.22, 0.40, [2]),
        ("WaistRibbonR", ["ribbonR_0", "ribbonR_1", "ribbonR_2"], (-0.148, 0.435, -0.150), 0.55, 0.22, 0.40, [2]),
    ]

    springs_out = []
    for sname, chain, tip_pos, stiff, grav, drag, cgroups in chain_specs:
        leaf_name = f"{sname}_leaf"
        bones.append(BoneDef(leaf_name, chain[-1], tip_pos))
        bmap[leaf_name] = len(bones) - 1
        springs_out.append((sname, chain + [leaf_name], stiff, grav, drag, cgroups))
    return springs_out


def _make_mtoon_material(
    name: str,
    base_color: List[float],
    shade_color: List[float],
    tex_idx: int | None = None,
    outline_width: float = 0.0017,
    outline_color: List[float] | None = None,
    double_sided: bool = False,
    alpha_mode: str = "OPAQUE",
    rim_color: List[float] | None = None,
    emissive: List[float] | None = None,
    toony: float = 0.90,
    shift: float = -0.10,
    gi_eq: float = 0.85,
) -> Dict[str, Any]:
    pbr: Dict[str, Any] = {
        "baseColorFactor": base_color,
        "metallicFactor": 0.0,
        "roughnessFactor": 0.88,
    }
    if tex_idx is not None:
        pbr["baseColorTexture"] = {"index": tex_idx}

    mtoon: Dict[str, Any] = {
        "specVersion": "1.0",
        "shadeColorFactor": shade_color,
        "shadingShiftFactor": shift,
        "shadingToonyFactor": toony,
        "giEqualizationFactor": gi_eq,
        "parametricRimColorFactor": rim_color if rim_color else [0.14, 0.08, 0.18],
        "parametricRimFresnelPowerFactor": 4.2,
        "parametricRimLiftFactor": 0.04,
        "rimLightingMixFactor": 0.55,
    }
    if tex_idx is not None:
        mtoon["shadeMultiplyTexture"] = {"index": tex_idx}

    if outline_width > 0.0 and alpha_mode == "OPAQUE":
        mtoon["outlineWidthMode"] = "worldCoordinates"
        mtoon["outlineWidthFactor"] = outline_width
        mtoon["outlineColorFactor"] = outline_color if outline_color else [0.24, 0.12, 0.20]
        mtoon["outlineLightingMixFactor"] = 0.45
    else:
        mtoon["outlineWidthMode"] = "none"

    if alpha_mode == "BLEND":
        mtoon["transparentWithZWrite"] = False
        mtoon["renderQueueOffsetNumber"] = 2

    mat: Dict[str, Any] = {
        "name": name,
        "pbrMetallicRoughness": pbr,
        "doubleSided": double_sided,
        "alphaMode": alpha_mode,
        "extensions": {"VRMC_materials_mtoon": mtoon},
    }
    if emissive:
        mat["emissiveFactor"] = emissive
    return mat


def compile_starlight_aria_vrm(output_vrm_path: str, ai_fabric_jpg_path: str | None = None) -> None:
    print("1. Building humanoid rig & SpringBone chains...")
    bones, bmap = build_skeleton()
    spring_defs = _add_spring_leaf_bones(bones, bmap)

    print("2. Sculpting anime face, jewel eyes, winged lashes, Bezier twin-tails & Starlight costume...")
    face_prims = build_face_primitives(bmap)
    hair_prims = build_hair_and_headset(bmap)
    body_prims = build_body_and_costume(bmap)

    print("3. Baking high-resolution PNG anime textures...")
    tex_bytes_map = {
        "tex_iris": make_iris_texture(512),
        "tex_face_skin": make_face_skin_texture(1024),
        "tex_body_skin": make_body_skin_texture(256),
        "tex_hair": make_hair_texture(512),
        "tex_outfit": make_outfit_texture(ai_fabric_jpg_path, 512),
        "tex_stocking": make_stocking_texture(256, 512),
    }

    bb = BinaryBufferBuilder()

    # Embed PNG images -> glTF images & textures
    images_gltf: List[Dict[str, Any]] = []
    textures_gltf: List[Dict[str, Any]] = []
    tex_idx_map: Dict[str, int] = {}
    sampler_gltf = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]  # LINEAR + REPEAT

    for tkey, png_data in tex_bytes_map.items():
        bv_img = bb.add_bytes(png_data, target=None, name=f"img_{tkey}")
        img_i = len(images_gltf)
        images_gltf.append({"bufferView": bv_img, "mimeType": "image/png", "name": tkey})
        tex_i = len(textures_gltf)
        textures_gltf.append({"sampler": 0, "source": img_i, "name": tkey})
        tex_idx_map[tkey] = tex_i

    # Define MToon Anime Materials
    materials_spec = [
        (
            "mat_face_skin",
            _make_mtoon_material(
                "FaceSkin_MToon",
                base_color=[1.0, 1.0, 1.0, 1.0],
                shade_color=[0.96, 0.80, 0.79],
                tex_idx=tex_idx_map["tex_face_skin"],
                outline_width=0.0014,
                outline_color=[0.32, 0.15, 0.19],
                rim_color=[0.20, 0.11, 0.14],
                toony=0.88,
                shift=-0.16,
                gi_eq=0.90,
            ),
        ),
        (
            "mat_body_skin",
            _make_mtoon_material(
                "BodySkin_MToon",
                base_color=[1.0, 1.0, 1.0, 1.0],
                shade_color=[0.95, 0.78, 0.77],
                tex_idx=tex_idx_map["tex_body_skin"],
                outline_width=0.0016,
                outline_color=[0.32, 0.15, 0.19],
                double_sided=True,
                toony=0.88,
                shift=-0.14,
                gi_eq=0.88,
            ),
        ),
        (
            "mat_sclera",
            _make_mtoon_material(
                "EyeSclera_MToon",
                base_color=[0.99, 0.98, 1.0, 1.0],
                shade_color=[0.88, 0.86, 0.96],
                outline_width=0.0,
                rim_color=[0.0, 0.0, 0.0],
                shift=-0.35,
                gi_eq=0.95,
            ),
        ),
        (
            "mat_iris",
            _make_mtoon_material(
                "EyeIris_MToon",
                base_color=[1.0, 1.0, 1.0, 1.0],
                shade_color=[0.92, 0.90, 0.98],
                tex_idx=tex_idx_map["tex_iris"],
                outline_width=0.0,
                alpha_mode="BLEND",
                rim_color=[0.0, 0.0, 0.0],
                emissive=[0.08, 0.06, 0.12],
                shift=-0.35,
                gi_eq=0.96,
            ),
        ),
        (
            "mat_lashes",
            _make_mtoon_material(
                "Eyelashes_MToon",
                base_color=[0.16, 0.07, 0.21, 1.0],
                shade_color=[0.10, 0.04, 0.14],
                outline_width=0.0,
                double_sided=True,
                rim_color=[0.0, 0.0, 0.0],
                gi_eq=0.95,
            ),
        ),
        (
            "mat_mouth_inner",
            _make_mtoon_material(
                "MouthInner_MToon",
                base_color=[0.90, 0.30, 0.44, 1.0],
                shade_color=[0.68, 0.18, 0.30],
                outline_width=0.0,
                double_sided=True,
                rim_color=[0.0, 0.0, 0.0],
                gi_eq=0.92,
            ),
        ),
        (
            "mat_hair",
            _make_mtoon_material(
                "SakuraHair_MToon",
                base_color=[1.0, 1.0, 1.0, 1.0],
                shade_color=[0.76, 0.60, 0.90],
                tex_idx=tex_idx_map["tex_hair"],
                outline_width=0.0016,
                outline_color=[0.24, 0.10, 0.32],
                double_sided=True,
                rim_color=[0.32, 0.18, 0.38],
                toony=0.90,
                shift=-0.08,
            ),
        ),
        (
            "mat_starlight_outfit",
            _make_mtoon_material(
                "StarlightSilk_MToon",
                base_color=[1.0, 1.0, 1.0, 1.0],
                shade_color=[0.68, 0.58, 0.86],
                tex_idx=tex_idx_map["tex_outfit"],
                outline_width=0.0018,
                outline_color=[0.14, 0.08, 0.26],
                double_sided=True,
                rim_color=[0.26, 0.18, 0.40],
                toony=0.90,
            ),
        ),
        (
            "mat_pearl_cloth",
            _make_mtoon_material(
                "PearlSatin_MToon",
                base_color=[0.98, 0.96, 1.0, 1.0],
                shade_color=[0.80, 0.76, 0.92],
                outline_width=0.0016,
                outline_color=[0.26, 0.20, 0.38],
                double_sided=True,
                rim_color=[0.20, 0.18, 0.30],
            ),
        ),
        (
            "mat_gold_accent",
            _make_mtoon_material(
                "StarGold_MToon",
                base_color=[1.0, 0.85, 0.44, 1.0],
                shade_color=[0.78, 0.54, 0.18],
                outline_width=0.0012,
                outline_color=[0.32, 0.18, 0.06],
                double_sided=True,
                emissive=[0.20, 0.14, 0.03],
                rim_color=[0.40, 0.30, 0.10],
            ),
        ),
        (
            "mat_stocking",
            _make_mtoon_material(
                "Stockings_MToon",
                base_color=[1.0, 1.0, 1.0, 1.0],
                shade_color=[0.66, 0.54, 0.80],
                tex_idx=tex_idx_map["tex_stocking"],
                outline_width=0.0015,
                outline_color=[0.12, 0.07, 0.22],
            ),
        ),
        (
            "mat_neon_pink",
            _make_mtoon_material(
                "NeonPink_MToon",
                base_color=[1.0, 0.46, 0.78, 1.0],
                shade_color=[0.85, 0.30, 0.65],
                outline_width=0.0,
                emissive=[0.85, 0.24, 0.58],
            ),
        ),
        (
            "mat_neon_cyan",
            _make_mtoon_material(
                "NeonCyan_MToon",
                base_color=[0.35, 0.88, 1.0, 1.0],
                shade_color=[0.20, 0.68, 0.90],
                outline_width=0.0,
                emissive=[0.18, 0.72, 0.95],
            ),
        ),
    ]

    materials_gltf = [m for _, m in materials_spec]
    mat_idx_map = {k: i for i, (k, _) in enumerate(materials_spec)}

    def serialize_mesh_group(group_name: str, prims: List[PrimitiveMesh], has_morphs: bool) -> Dict[str, Any]:
        gltf_prims: List[Dict[str, Any]] = []
        for p in prims:
            acc_pos = bb.add_accessor(p.positions, "VEC3", 5126, target=34962, with_minmax=True, name=f"{p.name}_pos")
            acc_nrm = bb.add_accessor(p.normals, "VEC3", 5126, target=34962, name=f"{p.name}_nrm")
            acc_uv = bb.add_accessor(p.uvs, "VEC2", 5126, target=34962, name=f"{p.name}_uv")
            acc_jnt = bb.add_accessor(p.joints, "VEC4", 5123, target=34962, name=f"{p.name}_jnt")
            acc_wgt = bb.add_accessor(p.weights, "VEC4", 5126, target=34962, name=f"{p.name}_wgt")
            acc_idx = bb.add_accessor(p.indices.reshape(-1, 1), "SCALAR", 5125, target=34963, name=f"{p.name}_idx")
            # Ensure SCALAR accessor count is total indices
            bb.accessors[acc_idx]["count"] = int(p.indices.size)

            prim_dict: Dict[str, Any] = {
                "attributes": {
                    "POSITION": acc_pos,
                    "NORMAL": acc_nrm,
                    "TEXCOORD_0": acc_uv,
                    "JOINTS_0": acc_jnt,
                    "WEIGHTS_0": acc_wgt,
                },
                "indices": acc_idx,
                "material": mat_idx_map[p.material_key],
                "mode": 4,
            }
            if has_morphs:
                targets = []
                for mi, mname in enumerate(MORPH_NAMES):
                    delta = p.morph_deltas[mi]
                    acc_m = bb.add_accessor(
                        delta, "VEC3", 5126, target=34962, with_minmax=True, name=f"{p.name}_morph_{mname}"
                    )
                    targets.append({"POSITION": acc_m})
                prim_dict["targets"] = targets

            gltf_prims.append(prim_dict)

        mesh_dict: Dict[str, Any] = {"name": group_name, "primitives": gltf_prims}
        if has_morphs:
            mesh_dict["weights"] = [0.0] * len(MORPH_NAMES)
            mesh_dict["extras"] = {"targetNames": list(MORPH_NAMES)}
        return mesh_dict

    meshes_gltf = [
        serialize_mesh_group("FaceExpressionsMesh", face_prims, has_morphs=True),
        serialize_mesh_group("HairAndHeadsetMesh", hair_prims, has_morphs=False),
        serialize_mesh_group("BodyAndCostumeMesh", body_prims, has_morphs=False),
    ]

    # Build glTF Node Hierarchy:
    # Nodes 0 .. len(bones)-1 are skeleton joints!
    nodes_gltf: List[Dict[str, Any]] = []
    children_map: Dict[int, List[int]] = {i: [] for i in range(len(bones))}
    for i, b in enumerate(bones):
        if b.parent is not None:
            p_idx = bmap[b.parent]
            children_map[p_idx].append(i)

    for i, b in enumerate(bones):
        if b.parent is None:
            local_t = list(b.pos)
        else:
            p_pos = bones[bmap[b.parent]].pos
            local_t = [b.pos[0] - p_pos[0], b.pos[1] - p_pos[1], b.pos[2] - p_pos[2]]
        nd: Dict[str, Any] = {"name": b.name, "translation": [round(float(v), 6) for v in local_t]}
        if children_map[i]:
            nd["children"] = children_map[i]
        nodes_gltf.append(nd)

    # Inverse Bind Matrices for Skin 0 (one 4x4 column-major matrix per bone in `bones`)
    ibm_arr = np.zeros((len(bones), 16), dtype=np.float32)
    for i, b in enumerate(bones):
        wx, wy, wz = b.pos
        # Column-major translation by (-wx, -wy, -wz)
        ibm_arr[i] = [
            1.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0,
            0.0, 0.0, 1.0, 0.0,
            -wx, -wy, -wz, 1.0,
        ]
    acc_ibm = bb.add_accessor(ibm_arr, "MAT4", 5126, target=None, name="SkinIBM")
    skins_gltf = [
        {
            "name": "AvatarArmature",
            "inverseBindMatrices": acc_ibm,
            "skeleton": 0,
            "joints": list(range(len(bones))),
        }
    ]

    # Mesh Nodes (using Skin 0)
    face_node_idx = len(nodes_gltf)
    nodes_gltf.append({"name": "FaceNode", "mesh": 0, "skin": 0})
    hair_node_idx = len(nodes_gltf)
    nodes_gltf.append({"name": "HairNode", "mesh": 1, "skin": 0})
    body_node_idx = len(nodes_gltf)
    nodes_gltf.append({"name": "BodyNode", "mesh": 2, "skin": 0})

    scene_root_nodes = [0, face_node_idx, hair_node_idx, body_node_idx]

    # Build VRMC_vrm 1.0 Extension
    human_bones_vrm: Dict[str, Dict[str, int]] = {}
    for i, b in enumerate(bones):
        if b.humanoid_name:
            human_bones_vrm[b.humanoid_name] = {"node": i}

    preset_expressions: Dict[str, Any] = {}
    for mi, mname in enumerate(MORPH_NAMES):
        preset_expressions[mname] = {
            "isBinary": False,
            "overrideBlink": "none",
            "overrideLookAt": "none",
            "overrideMouth": "none",
            "morphTargetBinds": [{"node": face_node_idx, "index": mi, "weight": 1.0}],
        }
    # Combined 'blink' preset binds both blinkLeft (0) and blinkRight (1)
    preset_expressions["blink"] = {
        "isBinary": False,
        "overrideBlink": "none",
        "overrideLookAt": "none",
        "overrideMouth": "none",
        "morphTargetBinds": [
            {"node": face_node_idx, "index": 0, "weight": 1.0},
            {"node": face_node_idx, "index": 1, "weight": 1.0},
        ],
    }

    vrmc_vrm = {
        "specVersion": "1.0",
        "meta": {
            "name": "星宮亞莉亞 (Hoshimiya Aria)",
            "version": "1.0.0",
            "authors": ["VTuber Live AI Studio"],
            "copyrightInformation": "CC0 / Free for VTuber Live Interactive Game & VRM Apps",
            "licenseUrl": "https://vrm.dev/licenses/1.0/",
            "avatarPermission": "everyone",
            "allowExcessivelyViolentUsage": False,
            "allowExcessivelySexualUsage": False,
            "commercialUsage": "personalProfit",
            "allowPoliticalOrReligiousUsage": False,
            "allowAntisocialOrHateUsage": False,
            "creditNotation": "unnecessary",
            "allowRedistribution": True,
            "modification": "allowModificationRedistribution",
            "thumbnailImage": 0,  # iris jewel icon thumbnail
        },
        "humanoid": {"humanBones": human_bones_vrm},
        "lookAt": {
            "type": "bone",
            "offsetFromHeadBone": [0.0, 0.08, 0.065],
            "rangeMapHorizontalInner": {"inputMaxValue": 90.0, "outputScale": 10.0},
            "rangeMapHorizontalOuter": {"inputMaxValue": 90.0, "outputScale": 10.0},
            "rangeMapVerticalDown": {"inputMaxValue": 90.0, "outputScale": 10.0},
            "rangeMapVerticalUp": {"inputMaxValue": 90.0, "outputScale": 10.0},
        },
        "expressions": {"preset": preset_expressions},
    }

    # Build VRMC_springBone 1.0 Extension (Real hair & ribbon physics!)
    colliders = [
        {"node": bmap["head"], "shape": {"sphere": {"offset": [0.0, 0.09, 0.0], "radius": 0.096}}},
        {"node": bmap["upperChest"], "shape": {"sphere": {"offset": [0.0, -0.02, 0.01], "radius": 0.105}}},
        {"node": bmap["hips"], "shape": {"sphere": {"offset": [0.0, -0.05, 0.0], "radius": 0.145}}},
    ]
    collider_groups = [
        {"name": "HeadCollider", "colliders": [0]},
        {"name": "ChestCollider", "colliders": [1]},
        {"name": "HipsCollider", "colliders": [2]},
    ]
    springs = []
    for sname, chain_names, stiff, grav, drag, cgroups in spring_defs:
        springs.append(
            {
                "name": sname,
                "colliderGroups": cgroups,
                "joints": [
                    {
                        "node": bmap[jn],
                        "hitRadius": 0.018,
                        "stiffness": stiff,
                        "gravityPower": grav,
                        "gravityDir": [0.0, -1.0, 0.0],
                        "dragForce": drag,
                    }
                    for jn in chain_names
                ],
            }
        )

    vrmc_springbone = {
        "specVersion": "1.0",
        "colliders": colliders,
        "colliderGroups": collider_groups,
        "springs": springs,
    }

    bin_bytes = bb.get_padded_bytes()

    gltf_root: Dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "VTuber Live VRM 1.0 Character Studio"},
        "extensionsUsed": ["VRMC_vrm", "VRMC_materials_mtoon", "VRMC_springBone"],
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": scene_root_nodes}],
        "nodes": nodes_gltf,
        "skins": skins_gltf,
        "meshes": meshes_gltf,
        "materials": materials_gltf,
        "textures": textures_gltf,
        "images": images_gltf,
        "samplers": sampler_gltf,
        "accessors": bb.accessors,
        "bufferViews": bb.buffer_views,
        "buffers": [{"byteLength": len(bin_bytes)}],
        "extensions": {
            "VRMC_vrm": vrmc_vrm,
            "VRMC_springBone": vrmc_springbone,
        },
    }

    json_raw = json.dumps(gltf_root, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_pad_len = (4 - (len(json_raw) % 4)) % 4
    json_bytes = json_raw + (b" " * json_pad_len)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    os.makedirs(os.path.dirname(os.path.abspath(output_vrm_path)), exist_ok=True)
    with open(output_vrm_path, "wb") as f:
        # GLB Header
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        # Chunk 0: JSON
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        # Chunk 1: BIN
        f.write(struct.pack("<II", len(bin_bytes), 0x004E4942))
        f.write(bin_bytes)

    size_kb = os.path.getsize(output_vrm_path) / 1024.0
    total_verts = sum(len(p.positions) for grp in (face_prims, hair_prims, body_prims) for p in grp)
    total_tris = sum(len(p.indices) // 3 for grp in (face_prims, hair_prims, body_prims) for p in grp)
    print(f"SUCCESS! Compiled VRM 1.0 -> {output_vrm_path}")
    print(f"  File size : {size_kb:.1f} KB")
    print(f"  Skeleton  : {len(bones)} joints ({len(human_bones_vrm)} humanoid bones, {len(springs)} SpringBone chains)")
    print(f"  Geometry  : {total_verts:,} vertices, {total_tris:,} triangles")
    print(f"  Expressions: {list(preset_expressions.keys())}")


if __name__ == "__main__":
    out_path = os.path.abspath(
        os.path.join(SCRIPT_DIR, "..", "..", "public", "models", "starlight-aria.vrm")
    )
    ai_tex = r"C:\Users\jcmkec\.gemini\antigravity\brain\b9d3928f-ca1a-49f1-a23b-2e47fea2931c\idol_starlight_textile_texture_v3_1797214999314.jpg"
    compile_starlight_aria_vrm(out_path, ai_tex)
