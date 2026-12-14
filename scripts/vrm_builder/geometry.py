"""
Parametric 3D Anime Character Sculptor, Bezier Hair Modeler, Outfit Tailor,
Skinning Weight Solver & Facial Morph-Target Generator for VRM 1.0 ('Hoshimiya Aria').
"""

from __future__ import annotations
from dataclasses import dataclass, field
import math
from typing import Dict, List, Tuple
import numpy as np

MORPH_NAMES = [
    "blinkLeft",   # 0: Character's left eye (+X)
    "blinkRight",  # 1: Character's right eye (-X)
    "happy",       # 2: Joyful smiling eyes + idol smile
    "aa",          # 3: Wide open 'A' mouth + jaw drop
    "ih",          # 4: Wide 'I' grin
    "ou",          # 5: Rounded 'U' pucker kissy mouth
    "ee",          # 6: Cheerful 'E' mouth
    "oh",          # 7: Surprised 'O' mouth
    "surprised",   # 8: High arched eyebrows + wide eyes
    "relaxed",     # 9: Gentle serene smile
]


@dataclass
class BoneDef:
    name: str
    parent: str | None
    pos: Tuple[float, float, float]
    humanoid_name: str | None = None


@dataclass
class PrimitiveMesh:
    name: str
    material_key: str
    positions: np.ndarray        # (N, 3) float32
    normals: np.ndarray          # (N, 3) float32
    uvs: np.ndarray              # (N, 2) float32
    indices: np.ndarray          # (M*3,) uint32
    joints: np.ndarray           # (N, 4) uint16
    weights: np.ndarray          # (N, 4) float32
    morph_deltas: List[np.ndarray] = field(default_factory=list)  # len 0 or len 10 of (N, 3) float32


def build_skeleton() -> Tuple[List[BoneDef], Dict[str, int]]:
    """Builds full VRM 1.0 Humanoid T-pose skeleton + SpringBone physics chains."""
    bones: List[BoneDef] = [
        BoneDef("root", None, (0.0, 0.0, 0.0)),
        BoneDef("hips", "root", (0.0, 0.84, 0.0), "hips"),
        BoneDef("spine", "hips", (0.0, 0.96, 0.0), "spine"),
        BoneDef("chest", "spine", (0.0, 1.08, 0.0), "chest"),
        BoneDef("upperChest", "chest", (0.0, 1.18, 0.0), "upperChest"),
        BoneDef("neck", "upperChest", (0.0, 1.27, 0.0), "neck"),
        BoneDef("head", "neck", (0.0, 1.335, 0.0), "head"),
        # Eyes (Character faces +Z: Left is +X, Right is -X)
        BoneDef("leftEye", "head", (0.041, 1.414, 0.065), "leftEye"),
        BoneDef("rightEye", "head", (-0.041, 1.414, 0.065), "rightEye"),
    ]

    # SpringBone chains attached to head: Ahoge, Left/Right Side Locks, Left/Right Twin-Tails
    bones.extend([
        BoneDef("ahoge_0", "head", (0.012, 1.532, 0.018)),
        BoneDef("ahoge_1", "ahoge_0", (0.032, 1.592, 0.026)),
        BoneDef("ahoge_2", "ahoge_1", (0.008, 1.630, 0.014)),

        BoneDef("sideHairL_0", "head", (0.088, 1.455, 0.032)),
        BoneDef("sideHairL_1", "sideHairL_0", (0.093, 1.320, 0.042)),
        BoneDef("sideHairL_2", "sideHairL_1", (0.085, 1.165, 0.046)),

        BoneDef("sideHairR_0", "head", (-0.088, 1.455, 0.032)),
        BoneDef("sideHairR_1", "sideHairR_0", (-0.093, 1.320, 0.042)),
        BoneDef("sideHairR_2", "sideHairR_1", (-0.085, 1.165, 0.046)),

        BoneDef("tailL_0", "head", (0.106, 1.482, -0.022)),
        BoneDef("tailL_1", "tailL_0", (0.168, 1.355, -0.035)),
        BoneDef("tailL_2", "tailL_1", (0.202, 1.175, -0.028)),
        BoneDef("tailL_3", "tailL_2", (0.218, 0.975, -0.012)),

        BoneDef("tailR_0", "head", (-0.106, 1.482, -0.022)),
        BoneDef("tailR_1", "tailR_0", (-0.168, 1.355, -0.035)),
        BoneDef("tailR_2", "tailR_1", (-0.202, 1.175, -0.028)),
        BoneDef("tailR_3", "tailR_2", (-0.218, 0.975, -0.012)),
    ])

    # SpringBone chains attached to hips: Flowing Back Waist Starlight Ribbons
    bones.extend([
        BoneDef("ribbonL_0", "hips", (0.042, 0.895, -0.098)),
        BoneDef("ribbonL_1", "ribbonL_0", (0.092, 0.710, -0.135)),
        BoneDef("ribbonL_2", "ribbonL_1", (0.128, 0.515, -0.148)),

        BoneDef("ribbonR_0", "hips", (-0.042, 0.895, -0.098)),
        BoneDef("ribbonR_1", "ribbonR_0", (-0.092, 0.710, -0.135)),
        BoneDef("ribbonR_2", "ribbonR_1", (-0.128, 0.515, -0.148)),
    ])

    # Arms & 5-finger hands in T-Pose (Left = +X, Right = -X)
    for side, sgn in (("left", 1.0), ("right", -1.0)):
        bones.extend([
            BoneDef(f"{side}Shoulder", "upperChest", (sgn * 0.052, 1.235, 0.0), f"{side}Shoulder"),
            BoneDef(f"{side}UpperArm", f"{side}Shoulder", (sgn * 0.118, 1.225, 0.0), f"{side}UpperArm"),
            BoneDef(f"{side}LowerArm", f"{side}UpperArm", (sgn * 0.325, 1.225, 0.0), f"{side}LowerArm"),
            BoneDef(f"{side}Hand", f"{side}LowerArm", (sgn * 0.525, 1.225, 0.0), f"{side}Hand"),
        ])
        # Thumb
        bones.extend([
            BoneDef(f"{side}ThumbMetacarpal", f"{side}Hand", (sgn * 0.545, 1.218, 0.020), f"{side}ThumbMetacarpal"),
            BoneDef(f"{side}ThumbProximal", f"{side}ThumbMetacarpal", (sgn * 0.566, 1.214, 0.034), f"{side}ThumbProximal"),
            BoneDef(f"{side}ThumbDistal", f"{side}ThumbProximal", (sgn * 0.585, 1.212, 0.044), f"{side}ThumbDistal"),
        ])
        # 4 Fingers
        finger_specs = [
            ("Index", 0.022, 0.072),
            ("Middle", 0.007, 0.078),
            ("Ring", -0.008, 0.073),
            ("Little", -0.022, 0.062),
        ]
        for fname, z_off, flen in finger_specs:
            x0 = 0.580
            bones.extend([
                BoneDef(f"{side}{fname}Proximal", f"{side}Hand", (sgn * x0, 1.225, z_off), f"{side}{fname}Proximal"),
                BoneDef(
                    f"{side}{fname}Intermediate",
                    f"{side}{fname}Proximal",
                    (sgn * (x0 + flen * 0.45), 1.225, z_off),
                    f"{side}{fname}Intermediate",
                ),
                BoneDef(
                    f"{side}{fname}Distal",
                    f"{side}{fname}Intermediate",
                    (sgn * (x0 + flen * 0.78), 1.225, z_off),
                    f"{side}{fname}Distal",
                ),
            ])

    # Legs (Left = +X, Right = -X)
    for side, sgn in (("left", 1.0), ("right", -1.0)):
        bones.extend([
            BoneDef(f"{side}UpperLeg", "hips", (sgn * 0.080, 0.820, 0.0), f"{side}UpperLeg"),
            BoneDef(f"{side}LowerLeg", f"{side}UpperLeg", (sgn * 0.080, 0.445, 0.005), f"{side}LowerLeg"),
            BoneDef(f"{side}Foot", f"{side}LowerLeg", (sgn * 0.080, 0.080, -0.005), f"{side}Foot"),
            BoneDef(f"{side}Toes", f"{side}Foot", (sgn * 0.080, 0.022, 0.095), f"{side}Toes"),
        ])

    idx_map = {b.name: i for i, b in enumerate(bones)}
    return bones, idx_map


def _compute_normals(positions: np.ndarray, indices: np.ndarray) -> np.ndarray:
    normals = np.zeros_like(positions, dtype=np.float32)
    tris = indices.reshape(-1, 3)
    p0 = positions[tris[:, 0]]
    p1 = positions[tris[:, 1]]
    p2 = positions[tris[:, 2]]
    fn = np.cross(p1 - p0, p2 - p0)
    np.add.at(normals, tris[:, 0], fn)
    np.add.at(normals, tris[:, 1], fn)
    np.add.at(normals, tris[:, 2], fn)
    lens = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = np.where(lens > 1e-8, normals / np.maximum(lens, 1e-8), np.array([0.0, 0.0, 1.0], dtype=np.float32))
    return normals.astype(np.float32)


def _grid_indices(rows: int, cols: int, pos_grid: np.ndarray, center_ref: np.ndarray) -> np.ndarray:
    """
    Generates triangle indices for a (rows, cols, 3) vertex grid and automatically ensures
    outward Counter-Clockwise (CCW) winding relative to `center_ref` (shape (3,) or (rows, cols, 3)).
    """
    idx_list: List[int] = []
    # Check winding on a mid-grid quad
    r_mid = rows // 2
    c_mid = cols // 2
    p00 = pos_grid[r_mid, c_mid]
    p10 = pos_grid[min(rows - 1, r_mid + 1), c_mid]
    p01 = pos_grid[r_mid, min(cols - 1, c_mid + 1)]
    ref = center_ref[r_mid, c_mid] if center_ref.ndim == 3 else center_ref
    n_test = np.cross(p10 - p00, p01 - p00)
    flip = float(np.dot(n_test, p00 - ref)) < 0.0

    for r in range(rows - 1):
        for c in range(cols - 1):
            i00 = r * cols + c
            i10 = (r + 1) * cols + c
            i01 = r * cols + (c + 1)
            i11 = (r + 1) * cols + (c + 1)
            if not flip:
                idx_list.extend([i00, i10, i11, i00, i11, i01])
            else:
                idx_list.extend([i00, i11, i10, i00, i01, i11])
    return np.array(idx_list, dtype=np.uint32)


def _single_bone_skin(n_verts: int, bone_idx: int) -> Tuple[np.ndarray, np.ndarray]:
    joints = np.zeros((n_verts, 4), dtype=np.uint16)
    weights = np.zeros((n_verts, 4), dtype=np.float32)
    joints[:, 0] = bone_idx
    weights[:, 0] = 1.0
    return joints, weights


def _chain_skin(t_vals: np.ndarray, bone_chain: List[int]) -> Tuple[np.ndarray, np.ndarray]:
    """Smoothly blends skin weights along parameter t in [0, 1] across a chain of bones."""
    n = len(t_vals)
    joints = np.zeros((n, 4), dtype=np.uint16)
    weights = np.zeros((n, 4), dtype=np.float32)
    m = len(bone_chain)
    if m == 1:
        joints[:, 0] = bone_chain[0]
        weights[:, 0] = 1.0
        return joints, weights

    scaled = np.clip(t_vals, 0.0, 1.0) * (m - 1)
    idx0 = np.minimum(np.floor(scaled).astype(int), m - 2)
    frac = (scaled - idx0).astype(np.float32)
    for i in range(n):
        b0 = bone_chain[idx0[i]]
        b1 = bone_chain[idx0[i] + 1]
        joints[i, 0] = b0
        joints[i, 1] = b1
        weights[i, 0] = 1.0 - frac[i]
        weights[i, 1] = frac[i]
    return joints, weights


def _merge_primitives(name: str, mat_key: str, parts: List[PrimitiveMesh]) -> PrimitiveMesh:
    pos_list, norm_list, uv_list, idx_list, j_list, w_list = [], [], [], [], [], []
    has_morphs = any(len(p.morph_deltas) == len(MORPH_NAMES) for p in parts)
    morph_acc: List[List[np.ndarray]] = [[] for _ in MORPH_NAMES] if has_morphs else []

    offset = 0
    for p in parts:
        n = len(p.positions)
        pos_list.append(p.positions)
        norm_list.append(p.normals)
        uv_list.append(p.uvs)
        idx_list.append(p.indices + offset)
        j_list.append(p.joints)
        w_list.append(p.weights)
        if has_morphs:
            if len(p.morph_deltas) == len(MORPH_NAMES):
                for mi in range(len(MORPH_NAMES)):
                    morph_acc[mi].append(p.morph_deltas[mi])
            else:
                z = np.zeros((n, 3), dtype=np.float32)
                for mi in range(len(MORPH_NAMES)):
                    morph_acc[mi].append(z)
        offset += n

    merged_morphs = [np.vstack(m_list).astype(np.float32) for m_list in morph_acc] if has_morphs else []
    return PrimitiveMesh(
        name=name,
        material_key=mat_key,
        positions=np.vstack(pos_list).astype(np.float32),
        normals=np.vstack(norm_list).astype(np.float32),
        uvs=np.vstack(uv_list).astype(np.float32),
        indices=np.concatenate(idx_list).astype(np.uint32),
        joints=np.vstack(j_list).astype(np.uint16),
        weights=np.vstack(w_list).astype(np.float32),
        morph_deltas=merged_morphs,
    )


def face_surface_z(x: float, y: float) -> float:
    """
    Exact front facial surface Z of the sculpted Head Mesh at world (x, y).
    Guarantees Sclera, Jewel Irises, Winged Eyelashes, and Eyebrows sit cleanly in front of FaceSkin!
    """
    cy = 1.425
    rx_base, ry_base, rz_base = 0.095, 0.106, 0.092
    cp = float(np.clip((y - cy) / ry_base, -0.999, 0.999))
    phi = math.acos(cp)
    sp = max(1e-4, math.sin(phi))
    jaw_t = max(0.0, (phi - math.pi * 0.50) / (math.pi * 0.46))

    # Solve approximate theta from x (front hemisphere ct > 0)
    taper_x_est = 1.0 - (0.36 * (jaw_t ** 1.42))
    st = float(np.clip(x / max(1e-4, rx_base * taper_x_est * sp), -0.98, 0.98))
    ct = math.sqrt(max(0.0, 1.0 - st * st))

    taper_z = 1.0 - (0.18 * (jaw_t ** 1.60)) * ct
    z = rz_base * taper_z * sp * ct

    # Apply the exact same cheek & nose sculpt offsets as FaceSkin
    cheek = math.exp(-(((abs(x) - 0.049) / 0.024) ** 2 + ((y - 1.384) / 0.020) ** 2))
    z += 0.0042 * cheek
    nose_tip = math.exp(-(((x / 0.0085) ** 2) + (((y - 1.385) / 0.011) ** 2)))
    nose_bridge = math.exp(-(((x / 0.0075) ** 2) + (((y - 1.398) / 0.016) ** 2)))
    z += 0.0095 * nose_tip + 0.0035 * nose_bridge
    return float(z)


def build_face_primitives(bmap: Dict[str, int]) -> List[PrimitiveMesh]:
    """
    Builds the 5 morph-enabled facial primitives attached to FaceNode:
      1. FaceSkin (sculpted anime head + V-chin + dainty nose + spherically smoothed normals)
      2. Sclera (bright curved anime eye whites)
      3. Iris (jewel amethyst-aqua starry irises weighted to leftEye/rightEye + blink folding)
      4. LashesBrows (winged 3D upper eyelashes, double eyelids, lower lash accents, arched brows)
      5. MouthCavity (animated anime mouth hidden cleanly inside lips at rest, opening on aa/ou/happy/oh)
    Every primitive carries all 10 MORPH_NAMES deltas!
    """
    head_idx = bmap["head"]
    neck_idx = bmap["neck"]

    # --- 1. Sculpted Anime Head Mesh ---
    rows, cols = 60, 76
    phis = np.linspace(0.03, math.pi * 0.96, rows)
    thetas = np.linspace(-math.pi, math.pi, cols)  # theta=0 is +Z front
    pos_grid = np.zeros((rows, cols, 3), dtype=np.float32)
    uv_grid = np.zeros((rows, cols, 2), dtype=np.float32)

    cy = 1.425
    rx_base, ry_base, rz_base = 0.095, 0.106, 0.092

    for r_i, phi in enumerate(phis):
        sp = math.sin(phi)
        cp = math.cos(phi)
        y = cy + ry_base * cp

        # Feminine anime V-line jaw taper in lower half of face
        jaw_t = max(0.0, (phi - math.pi * 0.50) / (math.pi * 0.46))
        for c_i, th in enumerate(thetas):
            st = math.sin(th)
            ct = math.cos(th)
            frontness = max(0.0, ct)

            taper_x = 1.0 - (0.36 * (jaw_t ** 1.42)) * (0.35 + 0.65 * frontness)
            taper_z = 1.0 - (0.18 * (jaw_t ** 1.60)) * frontness

            x = rx_base * taper_x * sp * st
            z = rz_base * taper_z * sp * ct

            vy = y
            if ct > 0.0:
                # Soft anime cheek fullness ('puni' cheek curve)
                cheek = math.exp(-(((abs(x) - 0.049) / 0.024) ** 2 + ((y - 1.384) / 0.020) ** 2))
                z += 0.0042 * cheek

                # Dainty upturned 3D anime nose peak at (0, 1.386)
                nose_tip = math.exp(-(((x / 0.0085) ** 2) + (((y - 1.385) / 0.011) ** 2)))
                nose_bridge = math.exp(-(((x / 0.0075) ** 2) + (((y - 1.398) / 0.016) ** 2)))
                z += 0.0095 * nose_tip + 0.0035 * nose_bridge

                # Pointed soft anime chin definition at (0, 1.326) — do NOT mutate outer `y`!
                chin_pt = math.exp(-(((x / 0.018) ** 2) + (((y - 1.326) / 0.014) ** 2)))
                z += 0.0038 * chin_pt
                vy = y - 0.0022 * chin_pt

            pos_grid[r_i, c_i] = (x, vy, z)
            uv_grid[r_i, c_i] = (0.5 + th / (2.0 * math.pi), phi / math.pi)

    head_pos = pos_grid.reshape(-1, 3)
    head_uv = uv_grid.reshape(-1, 2)
    head_idx_arr = _grid_indices(rows, cols, pos_grid, np.array([0.0, cy, 0.0], dtype=np.float32))
    raw_normals = _compute_normals(head_pos, head_idx_arr)

    # Spherical anime face normal transfer (eliminates harsh polygon shadows on nose & cheeks!)
    smooth_center = np.array([0.0, 1.415, -0.025], dtype=np.float32)
    proj_n = head_pos - smooth_center
    proj_n /= np.maximum(np.linalg.norm(proj_n, axis=1, keepdims=True), 1e-6)
    front_mask = np.clip((head_pos[:, 2] - 0.01) / 0.05, 0.0, 1.0)[..., None] * 0.78
    head_normals = raw_normals * (1.0 - front_mask) + proj_n * front_mask
    head_normals /= np.maximum(np.linalg.norm(head_normals, axis=1, keepdims=True), 1e-6)

    # Weight entire sculpted head 100% to head bone so V-jawline never pinches on head tilt!
    head_joints, head_weights = _single_bone_skin(len(head_pos), head_idx)

    # Morph targets on Head Skin (subtle jaw drop on 'aa'/'oh', cheek lift on 'happy')
    head_morphs = [np.zeros_like(head_pos) for _ in MORPH_NAMES]
    for i, p in enumerate(head_pos):
        if p[2] > 0.02 and p[1] < 1.375:
            jaw_influence = float(np.clip((1.372 - p[1]) / 0.048, 0.0, 1.0)) * float(
                np.clip(p[2] / 0.07, 0.0, 1.0)
            )
            # aa (3) & oh (7): natural anime lower jaw drop
            head_morphs[3][i, 1] = -0.0085 * jaw_influence
            head_morphs[7][i, 1] = -0.0065 * jaw_influence
        if p[2] > 0.03:
            cheek_inf = math.exp(-(((abs(p[0]) - 0.048) / 0.025) ** 2 + ((p[1] - 1.385) / 0.022) ** 2))
            head_morphs[2][i, 1] += 0.0025 * cheek_inf
            head_morphs[2][i, 2] += 0.0018 * cheek_inf

    face_skin_prim = PrimitiveMesh(
        name="FaceSkin",
        material_key="mat_face_skin",
        positions=head_pos,
        normals=head_normals.astype(np.float32),
        uvs=head_uv,
        indices=head_idx_arr,
        joints=head_joints,
        weights=head_weights,
        morph_deltas=head_morphs,
    )

    # --- 2, 3, 4. Sclera, Jewel Iris, Winged 3D Eyelashes & Arched Eyebrows (Left=+X, Right=-X) ---
    sclera_parts: List[PrimitiveMesh] = []
    iris_parts: List[PrimitiveMesh] = []
    lash_parts: List[PrimitiveMesh] = []

    for side_idx, (side_name, sgn, eye_bone_name) in enumerate(
        [("Left", 1.0, "leftEye"), ("Right", -1.0, "rightEye")]
    ):
        blink_morph_i = 0 if sgn > 0 else 1  # blinkLeft = +X, blinkRight = -X
        cx_e = sgn * 0.0395
        cy_e = 1.410
        rx_s, ry_s = 0.0215, 0.0170

        # A) Sclera Almond Patch (14 x 18 grid)
        sr, sc = 13, 17
        s_grid = np.zeros((sr, sc, 3), dtype=np.float32)
        s_uv = np.zeros((sr, sc, 2), dtype=np.float32)
        for ri in range(sr):
            v_f = ri / (sr - 1.0)  # 0 top -> 1 bottom
            ang_v = (v_f - 0.5) * math.pi
            for ci in range(sc):
                u_f = ci / (sc - 1.0)  # 0 inner -> 1 outer
                dx_local = (u_f - 0.5) * 2.0 * rx_s
                # Almond taper at inner & outer canthus
                almond = math.cos((u_f - 0.5) * math.pi * 0.92)
                dy_local = -math.sin(ang_v) * ry_s * almond
                px = cx_e + sgn * dx_local
                py = cy_e + dy_local
                pz = face_surface_z(px, py) + 0.0024
                s_grid[ri, ci] = (px, py, pz)
                s_uv[ri, ci] = (u_f, v_f)

        s_pos = s_grid.reshape(-1, 3)
        s_idx = _grid_indices(sr, sc, s_grid, np.array([0.0, cy_e, 0.0], dtype=np.float32))
        s_norm = np.tile(np.array([[sgn * 0.12, 0.04, 0.99]], dtype=np.float32), (len(s_pos), 1))
        s_j, s_w = _single_bone_skin(len(s_pos), head_idx)
        s_morphs = [np.zeros_like(s_pos) for _ in MORPH_NAMES]

        # On blink: collapse sclera vertically & tuck cleanly behind skin
        y_closed = cy_e - 0.0045
        for vi, p in enumerate(s_pos):
            s_morphs[blink_morph_i][vi] = (0.0, y_closed - p[1], -0.0065)
            # On happy (2): happy curved '^' eye (tuck sclera behind happy lash arch)
            s_morphs[2][vi] = (0.0, (cy_e + 0.002 - p[1]) * 0.78, -0.0055)
            # On surprised (8): slightly wider eyes
            s_morphs[8][vi] = (0.0, (p[1] - cy_e) * 0.12, 0.0)

        sclera_parts.append(
            PrimitiveMesh(
                f"Sclera_{side_name}", "mat_sclera", s_pos, s_norm, s_uv.reshape(-1, 2), s_idx, s_j, s_w, s_morphs
            )
        )

        # B) Jewel Iris Disc (15 x 19 grid mapped 0..1 to tex_iris, weighted to leftEye/rightEye!)
        ir, ic = 15, 19
        i_grid = np.zeros((ir, ic, 3), dtype=np.float32)
        i_uv = np.zeros((ir, ic, 2), dtype=np.float32)
        rx_i, ry_i = 0.0156, 0.0166
        for ri in range(ir):
            v_f = ri / (ir - 1.0)
            for ci in range(ic):
                u_f = ci / (ic - 1.0)
                px = cx_e + (u_f - 0.5) * 2.0 * rx_i
                py = cy_e + (0.5 - v_f) * 2.0 * ry_i
                # Crisp jewel iris clearly in front of sclera
                pz = face_surface_z(px, py) + 0.0036
                i_grid[ri, ci] = (px, py, pz)
                i_uv[ri, ci] = (u_f, v_f)

        i_pos = i_grid.reshape(-1, 3)
        i_idx = _grid_indices(ir, ic, i_grid, np.array([0.0, cy_e, 0.0], dtype=np.float32))
        i_norm = np.tile(np.array([[0.0, 0.05, 0.998]], dtype=np.float32), (len(i_pos), 1))
        i_j, i_w = _single_bone_skin(len(i_pos), bmap[eye_bone_name])
        i_morphs = [np.zeros_like(i_pos) for _ in MORPH_NAMES]
        for vi, p in enumerate(i_pos):
            i_morphs[blink_morph_i][vi] = (0.0, y_closed - p[1], -0.0082)
            i_morphs[2][vi] = (0.0, (cy_e + 0.002 - p[1]) * 0.88, -0.0075)
            # Surprised: slightly smaller iris ratio = excited anime sparkle!
            i_morphs[8][vi] = ((cx_e - p[0]) * 0.08, (cy_e - p[1]) * 0.08, 0.0)

        iris_parts.append(
            PrimitiveMesh(
                f"Iris_{side_name}", "mat_iris", i_pos, i_norm, i_uv.reshape(-1, 2), i_idx, i_j, i_w, i_morphs
            )
        )

        # C) Thick Winged 3D Anime Upper Eyelash + Double Eyelid + Arched Eyebrow
        # Upper lash ribbon: 5 rows (thickness) x 24 cols (inner canthus -> outer winged tip)
        lr, lc = 5, 24
        l_grid = np.zeros((lr, lc, 3), dtype=np.float32)
        l_uv = np.zeros((lr, lc, 2), dtype=np.float32)
        l_morphs_grid = [np.zeros((lr, lc, 3), dtype=np.float32) for _ in MORPH_NAMES]

        for ci in range(lc):
            u_f = ci / (lc - 1.0)  # 0 = inner corner, 1 = outer winged lash tip
            dx_local = -0.020 + u_f * 0.0445  # inner -20mm to outer +24.5mm glamorous idol wing!
            arch = math.sin(min(1.0, u_f * 1.08) * math.pi)
            # Outer upturned idol wing kick
            wing_kick = max(0.0, (u_f - 0.78) / 0.22) ** 1.5 * 0.0042
            y_center_open = cy_e + 0.0032 + 0.0142 * arch + wing_kick
            # Closed eye lash line curves gently downward in a sweet sleeping/winking arc
            y_center_closed = cy_e - 0.0020 - 0.0042 * math.sin(u_f * math.pi) + wing_kick * 0.4
            # Happy '^' smiling eye arch!
            y_center_happy = cy_e - 0.0010 + 0.0085 * math.sin(u_f * math.pi)

            # Thickness profile: delicate inner corner -> plush thick outer-upper lash -> sharp winged tip
            thick = 0.0012 + 0.0028 * (math.sin(u_f * math.pi * 0.92) ** 0.8) * (0.55 + 0.65 * u_f)
            if u_f > 0.90:
                thick *= max(0.18, (1.0 - u_f) / 0.10)

            for ri in range(lr):
                v_f = ri / (lr - 1.0)  # 0 lower edge -> 1 upper lash crest
                px = cx_e + sgn * dx_local
                py = y_center_open + (v_f - 0.25) * thick
                pz = face_surface_z(px, py) + 0.0050 + math.sin(v_f * math.pi) * 0.0008
                l_grid[ri, ci] = (px, py, pz)
                l_uv[ri, ci] = (u_f, v_f)

                py_closed = y_center_closed + (v_f - 0.35) * (thick * 0.85)
                pz_closed = face_surface_z(px, py_closed) + 0.0050
                l_morphs_grid[blink_morph_i][ri, ci] = (0.0, py_closed - py, pz_closed - pz)

                py_happy = y_center_happy + (v_f - 0.30) * (thick * 0.92)
                pz_happy = face_surface_z(px, py_happy) + 0.0050
                l_morphs_grid[2][ri, ci] = (0.0, py_happy - py, pz_happy - pz)

                l_morphs_grid[8][ri, ci] = (0.0, 0.0022 * arch, 0.0)

        l_pos = l_grid.reshape(-1, 3)
        l_idx = _grid_indices(lr, lc, l_grid, np.array([0.0, cy_e, 0.0], dtype=np.float32))
        l_norm = _compute_normals(l_pos, l_idx)
        l_j, l_w = _single_bone_skin(len(l_pos), head_idx)
        lash_parts.append(
            PrimitiveMesh(
                f"UpperLash_{side_name}",
                "mat_lashes",
                l_pos,
                l_norm,
                l_uv.reshape(-1, 2),
                l_idx,
                l_j,
                l_w,
                [m.reshape(-1, 3) for m in l_morphs_grid],
            )
        )

        # D) Expressive Arched Anime Eyebrow (4 x 16 ribbon)
        br, bc = 4, 16
        b_grid = np.zeros((br, bc, 3), dtype=np.float32)
        b_uv = np.zeros((br, bc, 2), dtype=np.float32)
        b_morphs_grid = [np.zeros((br, bc, 3), dtype=np.float32) for _ in MORPH_NAMES]
        cy_b = 1.442

        for ci in range(bc):
            u_f = ci / (bc - 1.0)  # 0 inner -> 1 outer
            dx_local = -0.017 + u_f * 0.036
            arch = math.sin(u_f * math.pi * 0.88)
            y_b = cy_b + 0.0048 * arch - 0.0012 * u_f
            b_thick = 0.0024 * math.sin(max(0.08, min(0.95, 0.12 + u_f * 0.84)) * math.pi)
            for ri in range(br):
                v_f = ri / (br - 1.0)
                px = cx_e + sgn * dx_local
                py = y_b + (v_f - 0.5) * b_thick
                pz = face_surface_z(px, py) + 0.0062
                b_grid[ri, ci] = (px, py, pz)
                b_uv[ri, ci] = (u_f, v_f)

                # Surprised (8): raise eyebrows high!
                b_morphs_grid[8][ri, ci] = (0.0, 0.0095 + 0.0025 * arch, -0.0012)
                # Happy (2) & Relaxed (9): gentle warm arch lift
                b_morphs_grid[2][ri, ci] = (0.0, 0.0032 * (1.0 - u_f * 0.4), 0.0)
                b_morphs_grid[9][ri, ci] = (0.0, 0.0018, 0.0)
                # Blink subtle natural brow follow
                b_morphs_grid[blink_morph_i][ri, ci] = (0.0, -0.0015, 0.0)

        b_pos = b_grid.reshape(-1, 3)
        b_idx = _grid_indices(br, bc, b_grid, np.array([0.0, cy_b, 0.0], dtype=np.float32))
        b_norm = _compute_normals(b_pos, b_idx)
        b_j, b_w = _single_bone_skin(len(b_pos), head_idx)
        lash_parts.append(
            PrimitiveMesh(
                f"Eyebrow_{side_name}",
                "mat_lashes",
                b_pos,
                b_norm,
                b_uv.reshape(-1, 2),
                b_idx,
                b_j,
                b_w,
                [m.reshape(-1, 3) for m in b_morphs_grid],
            )
        )

    # --- 5. Animated 3D Anime Mouth Cavity (recessed cleanly at rest, pops forward & opens on morphs!) ---
    mr, mc = 11, 17
    m_grid = np.zeros((mr, mc, 3), dtype=np.float32)
    m_uv = np.zeros((mr, mc, 2), dtype=np.float32)
    m_morphs = [np.zeros((mr, mc, 3), dtype=np.float32) for _ in MORPH_NAMES]
    cy_m = 1.358
    z_skin_m = 0.0835  # skin z around mouth

    for ri in range(mr):
        v_f = ri / (mr - 1.0)  # 0 top lip -> 1 bottom lip
        ny = (0.5 - v_f) * 2.0  # +1 top -> -1 bottom
        for ci in range(mc):
            u_f = ci / (mc - 1.0)
            nx = (u_f - 0.5) * 2.0  # -1 right -> +1 left
            r_clamp = min(1.0, math.sqrt(nx * nx + ny * ny))
            theta_m = math.atan2(ny, nx)
            # Rest pose: tiny disc tucked 3.5mm behind closed lip skin!
            px0 = nx * 0.004
            py0 = cy_m + ny * 0.0012
            pz0 = z_skin_m - 0.0042
            m_grid[ri, ci] = (px0, py0, pz0)
            m_uv[ri, ci] = (u_f, v_f)

            # Helper to target an open anime mouth shape (rx_open, ry_open, corner_lift, y_shift)
            def set_mouth_shape(m_idx: int, rx_o: float, ry_o: float, lift: float, y_off: float, z_bulge: float = 0.0016):
                ex = math.cos(theta_m) * r_clamp * rx_o
                ey = math.sin(theta_m) * r_clamp * ry_o + lift * (nx * nx) + y_off
                ez = z_skin_m + z_bulge - 0.0012 * (1.0 - r_clamp)
                m_morphs[m_idx][ri, ci] = (ex - px0, (cy_m + ey) - py0, ez - pz0)

            # 2: happy (cheerful idol D-shape smile!)
            set_mouth_shape(2, 0.0175, 0.0085, 0.0042, -0.0015)
            # 3: aa (wide open 'A' mouth!)
            set_mouth_shape(3, 0.0155, 0.0135, 0.0012, -0.0038)
            # 4: ih (wide horizontal 'I' grin)
            set_mouth_shape(4, 0.0170, 0.0052, 0.0022, -0.0005)
            # 5: ou (cute kissy 'U' pucker!)
            set_mouth_shape(5, 0.0072, 0.0078, 0.0, -0.0010, z_bulge=0.0032)
            # 6: ee ('E' open smile)
            set_mouth_shape(6, 0.0165, 0.0082, 0.0025, -0.0018)
            # 7: oh (surprised oval 'O')
            set_mouth_shape(7, 0.0112, 0.0125, 0.0, -0.0030, z_bulge=0.0022)

    m_pos = m_grid.reshape(-1, 3)
    m_idx = _grid_indices(mr, mc, m_grid, np.array([0.0, cy_m, 0.0], dtype=np.float32))
    m_norm = np.tile(np.array([[0.0, 0.0, 1.0]], dtype=np.float32), (len(m_pos), 1))
    m_j, m_w = _single_bone_skin(len(m_pos), head_idx)
    mouth_prim = PrimitiveMesh(
        "MouthCavity",
        "mat_mouth_inner",
        m_pos,
        m_norm,
        m_uv.reshape(-1, 2),
        m_idx,
        m_j,
        m_w,
        [m.reshape(-1, 3) for m in m_morphs],
    )

    return [
        face_skin_prim,
        _merge_primitives("Sclera", "mat_sclera", sclera_parts),
        _merge_primitives("Iris", "mat_iris", iris_parts),
        _merge_primitives("LashesBrows", "mat_lashes", lash_parts),
        mouth_prim,
    ]


def _cubic_bezier(p0: np.ndarray, p1: np.ndarray, p2: np.ndarray, p3: np.ndarray, t: float) -> np.ndarray:
    u = 1.0 - t
    return (u ** 3) * p0 + 3 * (u ** 2) * t * p1 + 3 * u * (t ** 2) * p2 + (t ** 3) * p3


def _bezier_hair_strand(
    p0: Tuple[float, float, float],
    p1: Tuple[float, float, float],
    p2: Tuple[float, float, float],
    p3: Tuple[float, float, float],
    width_base: float,
    thick_base: float,
    bone_chain: List[int],
    n_seg: int = 16,
    n_prof: int = 7,
    twist_rad: float = 0.0,
) -> PrimitiveMesh:
    """
    Constructs a sculpted VRoid-style anime hair strand along a 3D cubic Bezier curve:
    - Lenticular / diamond-ridge cross-section for crisp cel-shaded anime highlights
    - Smooth root taper & fine pointed anime strand tip
    - UV mapped (u = around strand 0..1, v = root 0 -> tip 1) for angel-ring hair texture
    - Automatically skinned along `bone_chain` (1 bone for static bangs, 3-4 bones for SpringBone tails!)
    """
    cp0, cp1, cp2, cp3 = map(lambda x: np.array(x, dtype=np.float32), (p0, p1, p2, p3))
    ts = np.linspace(0.0, 1.0, n_seg)
    centers = np.array([_cubic_bezier(cp0, cp1, cp2, cp3, float(t)) for t in ts], dtype=np.float32)

    grid = np.zeros((n_seg, n_prof, 3), dtype=np.float32)
    uv = np.zeros((n_seg, n_prof, 2), dtype=np.float32)
    center_grid = np.zeros((n_seg, n_prof, 3), dtype=np.float32)
    t_per_vert = np.zeros((n_seg, n_prof), dtype=np.float32)

    head_center = np.array([0.0, 1.425, 0.0], dtype=np.float32)

    for si, t in enumerate(ts):
        c = centers[si]
        if si < n_seg - 1:
            tang = centers[si + 1] - c
        else:
            tang = c - centers[si - 1]
        tang /= max(float(np.linalg.norm(tang)), 1e-6)

        # Outward radial hint away from head/spine axis
        out_hint = c - np.array([0.0, c[1], 0.0], dtype=np.float32)
        if np.linalg.norm(out_hint) < 1e-4:
            out_hint = c - head_center
        out_hint /= max(float(np.linalg.norm(out_hint)), 1e-6)

        lat = np.cross(tang, out_hint)
        if np.linalg.norm(lat) < 1e-4:
            lat = np.array([1.0, 0.0, 0.0], dtype=np.float32)
        lat /= float(np.linalg.norm(lat))
        nrm = np.cross(lat, tang)
        nrm /= max(float(np.linalg.norm(nrm)), 1e-6)

        if abs(twist_rad) > 1e-5:
            ang_tw = twist_rad * t
            ca, sa = math.cos(ang_tw), math.sin(ang_tw)
            lat, nrm = ca * lat + sa * nrm, -sa * lat + ca * nrm

        # Anime strand width envelope: slight swell at 25%, tapering to a sharp point at t=1.0
        taper = math.sin(min(1.0, 0.18 + t * 0.82) * math.pi) ** 0.68
        if t < 0.12:
            taper = max(taper, 0.55 + t * 2.5)
        w_cur = max(0.0008, width_base * taper * (1.0 - 0.75 * (t ** 2.4)))
        th_cur = max(0.0005, thick_base * taper * (1.0 - 0.80 * (t ** 2.2)))

        for pi in range(n_prof):
            u_f = pi / (n_prof - 1.0)
            ang = u_f * 2.0 * math.pi
            # Lenticular anime hair cross section (wider along lat, ridged along nrm)
            ca, sa = math.cos(ang), math.sin(ang)
            ridge = math.copysign(abs(sa) ** 0.75, sa)
            pt = c + lat * (ca * w_cur) + nrm * (ridge * th_cur)
            grid[si, pi] = pt
            uv[si, pi] = (u_f, float(t))
            center_grid[si, pi] = c
            t_per_vert[si, pi] = float(t)

    pos = grid.reshape(-1, 3)
    idx = _grid_indices(n_seg, n_prof, grid, center_grid)
    norms = _compute_normals(pos, idx)
    joints, weights = _chain_skin(t_per_vert.reshape(-1), bone_chain)
    return PrimitiveMesh("HairStrand", "mat_hair", pos, norms, uv.reshape(-1, 2), idx, joints, weights)


def build_hair_and_headset(bmap: Dict[str, int]) -> List[PrimitiveMesh]:
    """
    Builds lush multi-layered anime hairstyle + star hair ornaments + cyber cat-ear headset:
    - Cranium hair cap
    - 11 airy side-swept idol bangs
    - Left & Right SpringBone Hime side-locks
    - 13 layered back hair strands
    - Left & Right 7-strand spiraled SpringBone Twin-Tails
    - Bouncy SpringBone Heart/Curl Ahoge
    - Golden Star Hairclips & Glowing Cat-Ear Idol Headset
    """
    head_idx = bmap["head"]
    hair_parts: List[PrimitiveMesh] = []
    gold_parts: List[PrimitiveMesh] = []
    pearl_parts: List[PrimitiveMesh] = []
    pink_glow_parts: List[PrimitiveMesh] = []
    cyan_glow_parts: List[PrimitiveMesh] = []

    # 1. Cranium Hair Cap (covers top & back of skull cleanly, stopping above forehead bangs line)
    cr, cc = 26, 44
    c_grid = np.zeros((cr, cc, 3), dtype=np.float32)
    c_uv = np.zeros((cr, cc, 2), dtype=np.float32)
    for ri in range(cr):
        v_f = ri / (cr - 1.0)
        phi = 0.02 + v_f * (math.pi * 0.66)
        for ci in range(cc):
            u_f = ci / (cc - 1.0)
            # Span back & sides + upper crown, curving up over front face so forehead skin stays clean!
            th = -math.pi + u_f * 2.0 * math.pi
            front = max(0.0, math.cos(th))
            phi_eff = phi * (1.0 - 0.50 * (front ** 1.6))
            sp, cp = math.sin(phi_eff), math.cos(phi_eff)
            px = 0.101 * sp * math.sin(th)
            py = 1.430 + 0.111 * cp
            pz = 0.098 * sp * math.cos(th) - 0.004
            c_grid[ri, ci] = (px, py, pz)
            c_uv[ri, ci] = (u_f, v_f * 0.62)

    cap_pos = c_grid.reshape(-1, 3)
    cap_idx = _grid_indices(cr, cc, c_grid, np.array([0.0, 1.43, 0.0], dtype=np.float32))
    cap_j, cap_w = _single_bone_skin(len(cap_pos), head_idx)
    hair_parts.append(
        PrimitiveMesh("HairCap", "mat_hair", cap_pos, _compute_normals(cap_pos, cap_idx), c_uv.reshape(-1, 2), cap_idx, cap_j, cap_w)
    )

    # 2. Airy Asymmetric Idol Front Bangs (11 strands, parted slightly at x=+0.026)
    bang_angles = np.linspace(-0.74, 0.74, 11)
    for bi, ang in enumerate(bang_angles):
        sx = math.sin(ang)
        # Shorter center airy bangs so jewel eyes & arched brows shine cleanly; longer outer temple framing
        is_outer = abs(ang) > 0.56
        y_tip = 1.396 if is_outer else (1.448 + 0.009 * math.cos(bi * 1.4))
        sweep_x = -0.008 * (1.0 - abs(ang)) + sx * (0.094 if is_outer else 0.078)
        z_mid = 0.098 * math.cos(ang * 0.72) + 0.007
        z_tip = 0.088 * math.cos(ang * 0.78) + 0.005
        w_b = 0.0155 if not is_outer else 0.0185
        hair_parts.append(
            _bezier_hair_strand(
                p0=(0.022 + sx * 0.032, 1.525, 0.042),
                p1=(sx * 0.068, 1.505, z_mid),
                p2=(sweep_x * 0.96, (1.50 + y_tip) * 0.5, z_mid + 0.003),
                p3=(sweep_x, y_tip, z_tip),
                width_base=w_b,
                thick_base=0.0065,
                bone_chain=[head_idx],
                n_seg=14,
            )
        )

    # 3. Face-Framing Hime Side-Locks (SpringBone physics: sideHairL_0..2 & sideHairR_0..2)
    for side_key, sgn in (("L", 1.0), ("R", -1.0)):
        chain = [bmap[f"sideHair{side_key}_0"], bmap[f"sideHair{side_key}_1"], bmap[f"sideHair{side_key}_2"]]
        for sub_off, w_s, y_end in [(-0.006, 0.019, 1.165), (0.010, 0.015, 1.210)]:
            hair_parts.append(
                _bezier_hair_strand(
                    p0=(sgn * 0.076, 1.495, 0.036 + sub_off),
                    p1=(sgn * 0.098, 1.410, 0.052 + sub_off),
                    p2=(sgn * 0.096, 1.285, 0.050 + sub_off),
                    p3=(sgn * 0.080, y_end, 0.055 + sub_off),
                    width_base=w_s,
                    thick_base=0.0075,
                    bone_chain=chain,
                    n_seg=18,
                    twist_rad=sgn * 0.35,
                )
            )

    # 4. Layered Back Hair Strands (13 strands cascading down neck & upper back)
    for ang in np.linspace(-1.05, 1.05, 13):
        th = math.pi + ang * 0.85  # around -Z back
        sx, cz = math.sin(th), math.cos(th)
        hair_parts.append(
            _bezier_hair_strand(
                p0=(sx * 0.070, 1.505, cz * 0.068),
                p1=(sx * 0.106, 1.425, cz * 0.104),
                p2=(sx * 0.114, 1.285, cz * 0.112 - 0.012),
                p3=(sx * 0.125, 1.135 + 0.02 * math.cos(ang * 3.0), cz * 0.105 - 0.025),
                width_base=0.024,
                thick_base=0.0085,
                bone_chain=[head_idx, bmap["neck"]],
                n_seg=16,
            )
        )

    # 5. Lush Spiraled High Twin-Tails (SpringBone physics: tailL_0..3 & tailR_0..3)
    for side_key, sgn in (("L", 1.0), ("R", -1.0)):
        t_chain = [bmap[f"tail{side_key}_{k}"] for k in range(4)]
        for k in range(7):
            ang_k = (k / 7.0) * 2.0 * math.pi
            ox = math.cos(ang_k) * 0.018
            oz = math.sin(ang_k) * 0.018
            ox_end = math.cos(ang_k + sgn * 1.1) * 0.036
            oz_end = math.sin(ang_k + sgn * 1.1) * 0.034
            hair_parts.append(
                _bezier_hair_strand(
                    p0=(sgn * 0.102 + ox * 0.4, 1.484, -0.022 + oz * 0.4),
                    p1=(sgn * 0.172 + ox, 1.415, -0.035 + oz),
                    p2=(sgn * 0.215 + ox_end * 0.8, 1.205, -0.032 + oz_end * 0.8),
                    p3=(sgn * (0.222 + (k % 2) * 0.015) + ox_end, 0.965 + (k % 3) * 0.025, -0.010 + oz_end),
                    width_base=0.023,
                    thick_base=0.010,
                    bone_chain=t_chain,
                    n_seg=22,
                    twist_rad=sgn * 1.15,
                )
            )

        # Golden 5-Point Star Hairclip Ornament at Twin-Tail Anchor
        gold_parts.append(
            _make_star_emblem(
                center=(sgn * 0.108, 1.488, 0.012),
                outer_r=0.024,
                inner_r=0.010,
                thick=0.007,
                tilt_y=sgn * 0.55,
                bone_idx=head_idx,
                mat_key="mat_gold_accent",
            )
        )

    # 6. Bouncy SpringBone Ahoge Curl on Crown
    ahoge_chain = [bmap["ahoge_0"], bmap["ahoge_1"], bmap["ahoge_2"]]
    hair_parts.append(
        _bezier_hair_strand(
            p0=(0.010, 1.528, 0.016),
            p1=(0.048, 1.585, 0.034),
            p2=(0.032, 1.635, 0.024),
            p3=(-0.014, 1.615, 0.010),
            width_base=0.013,
            thick_base=0.005,
            bone_chain=ahoge_chain,
            n_seg=16,
        )
    )

    # 7. Sleek Pearl & Luminous Cyber-Neko Idol Headset
    # Headband arc
    pearl_parts.append(
        _bezier_hair_strand(
            p0=(-0.104, 1.430, 0.002),
            p1=(-0.095, 1.568, 0.004),
            p2=(0.095, 1.568, 0.004),
            p3=(0.104, 1.430, 0.002),
            width_base=0.011,
            thick_base=0.006,
            bone_chain=[head_idx],
            n_seg=22,
        )
    )
    # Cat-ear outer shells + glowing neon inner ears
    for sgn, glow_list, glow_mat in [(1.0, cyan_glow_parts, "mat_neon_cyan"), (-1.0, pink_glow_parts, "mat_neon_pink")]:
        pearl_parts.append(
            _make_cat_ear(
                base_center=(sgn * 0.072, 1.526, 0.006),
                tip=(sgn * 0.112, 1.596, 0.012),
                width=0.034,
                depth=0.020,
                bone_idx=head_idx,
                mat_key="mat_pearl_cloth",
            )
        )
        glow_list.append(
            _make_cat_ear(
                base_center=(sgn * 0.073, 1.529, 0.011),
                tip=(sgn * 0.105, 1.584, 0.016),
                width=0.021,
                depth=0.011,
                bone_idx=head_idx,
                mat_key=glow_mat,
            )
        )

    out = [_merge_primitives("HairAll", "mat_hair", hair_parts)]
    if gold_parts:
        out.append(_merge_primitives("HeadGold", "mat_gold_accent", gold_parts))
    if pearl_parts:
        out.append(_merge_primitives("HeadsetPearl", "mat_pearl_cloth", pearl_parts))
    if pink_glow_parts:
        out.append(_merge_primitives("HeadsetGlowPink", "mat_neon_pink", pink_glow_parts))
    if cyan_glow_parts:
        out.append(_merge_primitives("HeadsetGlowCyan", "mat_neon_cyan", cyan_glow_parts))
    return out


def _make_star_emblem(
    center: Tuple[float, float, float],
    outer_r: float,
    inner_r: float,
    thick: float,
    tilt_y: float,
    bone_idx: int,
    mat_key: str,
    n_points: int = 5,
) -> PrimitiveMesh:
    cx, cy, cz = center
    cy_rot, sy_rot = math.cos(tilt_y), math.sin(tilt_y)

    def rot(lx: float, ly: float, lz: float) -> Tuple[float, float, float]:
        rx = lx * cy_rot + lz * sy_rot
        rz = -lx * sy_rot + lz * cy_rot
        return (cx + rx, cy + ly, cz + rz)

    verts: List[Tuple[float, float, float]] = [rot(0.0, 0.0, thick), rot(0.0, 0.0, -thick)]
    uvs: List[Tuple[float, float]] = [(0.5, 0.5), (0.5, 0.5)]
    ring_n = n_points * 2
    for i in range(ring_n):
        ang = (i / ring_n) * 2.0 * math.pi - math.pi * 0.5
        rad = outer_r if i % 2 == 0 else inner_r
        verts.append(rot(math.cos(ang) * rad, -math.sin(ang) * rad, 0.0))
        uvs.append((0.5 + 0.45 * math.cos(ang), 0.5 + 0.45 * math.sin(ang)))

    tris: List[int] = []
    for i in range(ring_n):
        a = 2 + i
        b = 2 + ((i + 1) % ring_n)
        tris.extend([0, b, a])  # front +Z CCW
        tris.extend([1, a, b])  # back -Z CCW

    pos = np.array(verts, dtype=np.float32)
    idx = np.array(tris, dtype=np.uint32)
    norms = _compute_normals(pos, idx)
    j, w = _single_bone_skin(len(pos), bone_idx)
    return PrimitiveMesh("StarEmblem", mat_key, pos, norms, np.array(uvs, dtype=np.float32), idx, j, w)


def _make_cat_ear(
    base_center: Tuple[float, float, float],
    tip: Tuple[float, float, float],
    width: float,
    depth: float,
    bone_idx: int,
    mat_key: str,
) -> PrimitiveMesh:
    bx, by, bz = base_center
    tx, ty, tz = tip
    n_seg, n_prof = 8, 12
    grid = np.zeros((n_seg, n_prof, 3), dtype=np.float32)
    uv = np.zeros((n_seg, n_prof, 2), dtype=np.float32)
    c_grid = np.zeros((n_seg, n_prof, 3), dtype=np.float32)

    for si in range(n_seg):
        t = si / (n_seg - 1.0)
        cx = bx + (tx - bx) * t
        cy = by + (ty - by) * t
        cz = bz + (tz - bz) * t
        scale = max(0.04, (1.0 - t) ** 0.85)
        for pi in range(n_prof):
            u_f = pi / (n_prof - 1.0)
            ang = u_f * 2.0 * math.pi
            # Triangular rounded cat-ear profile
            px = cx + math.cos(ang) * width * scale
            pz = cz + math.sin(ang) * depth * scale * (1.2 if math.sin(ang) < 0 else 0.75)
            py = cy - abs(math.cos(ang)) * 0.008 * scale
            grid[si, pi] = (px, py, pz)
            uv[si, pi] = (u_f, t)
            c_grid[si, pi] = (cx, cy, cz)

    pos = grid.reshape(-1, 3)
    idx = _grid_indices(n_seg, n_prof, grid, c_grid)
    j, w = _single_bone_skin(len(pos), bone_idx)
    return PrimitiveMesh("CatEar", mat_key, pos, _compute_normals(pos, idx), uv.reshape(-1, 2), idx, j, w)


def _loft_tube(
    ring_centers: List[Tuple[float, float, float]],
    radii_xz: List[Tuple[float, float]],
    bone_chain: List[int],
    mat_key: str,
    n_circ: int = 24,
    pleat_amp: float = 0.0,
    pleat_freq: int = 28,
    pleat_start_t: float = 0.0,
    bust_sculpt: bool = False,
    axis: str = "y",
    uv_tile_u: float = 1.0,
    uv_tile_v: float = 1.0,
) -> PrimitiveMesh:
    """Lofts a smooth anatomical or garment tube along Y or X axis with harmonic pleats / bust sculpting."""
    n_rings = len(ring_centers)
    grid = np.zeros((n_rings, n_circ, 3), dtype=np.float32)
    uv = np.zeros((n_rings, n_circ, 2), dtype=np.float32)
    c_grid = np.zeros((n_rings, n_circ, 3), dtype=np.float32)
    t_vals = np.zeros((n_rings, n_circ), dtype=np.float32)

    for ri in range(n_rings):
        t = ri / max(1.0, n_rings - 1.0)
        cx, cy, cz = ring_centers[ri]
        rx, rz = radii_xz[ri]
        p_factor = max(0.0, (t - pleat_start_t) / max(0.01, 1.0 - pleat_start_t)) if pleat_amp > 0 else 0.0

        for ci in range(n_circ):
            u_f = ci / (n_circ - 1.0)
            ang = u_f * 2.0 * math.pi
            pleat = 1.0 + pleat_amp * p_factor * math.cos(ang * pleat_freq)

            if axis == "y":
                lx = math.sin(ang) * rx * pleat
                lz = math.cos(ang) * rz * pleat
                if bust_sculpt and lz > 0:
                    # Feminine sweetheart anime bust contour around y in [1.05, 1.18]
                    bust_y = math.exp(-(((cy - 1.115) / 0.048) ** 2))
                    bust_pair = math.exp(-(((abs(lx) - 0.045) / 0.036) ** 2))
                    lz += 0.032 * bust_y * (0.35 + 0.65 * bust_pair) * (math.cos(ang) ** 0.7)
                px, py, pz = cx + lx, cy, cz + lz
            else:
                # Along X axis (T-pose arms & sleeves: rx = Y radius, rz = Z radius)
                ly = math.cos(ang) * rx * pleat
                lz = math.sin(ang) * rz * pleat
                px, py, pz = cx, cy + ly, cz + lz

            grid[ri, ci] = (px, py, pz)
            uv[ri, ci] = (u_f * uv_tile_u, t * uv_tile_v)
            c_grid[ri, ci] = (cx, cy, cz)
            t_vals[ri, ci] = t

    pos = grid.reshape(-1, 3)
    idx = _grid_indices(n_rings, n_circ, grid, c_grid)
    norms = _compute_normals(pos, idx)
    joints, weights = _chain_skin(t_vals.reshape(-1), bone_chain)
    return PrimitiveMesh("LoftPart", mat_key, pos, norms, uv.reshape(-1, 2), idx, joints, weights)


def build_body_and_costume(bmap: Dict[str, int]) -> List[PrimitiveMesh]:
    """
    Builds the attractive anime idol body & Starlight Aria costume in T-Pose:
    - Slender neck, bare shoulders & collarbones, velvet starlight choker
    - Sweetheart pearl-satin idol bodice + 3D starry silk chest bow + flowing SpringBone back waist ribbons
    - 28-pleat AI-textured Starlight Constellation Idol Skirt + white ruffled petticoat
    - Bare upper arms + flared starry detached idol sleeves + sculpted 5-finger anime hands
    - Zettai-ryouiki bare upper thighs + thigh-high plum stockings with golden garter + pearl idol boots
    """
    skin_parts: List[PrimitiveMesh] = []
    pearl_parts: List[PrimitiveMesh] = []
    star_parts: List[PrimitiveMesh] = []
    gold_parts: List[PrimitiveMesh] = []
    stocking_parts: List[PrimitiveMesh] = []

    # 1. Neck, Bare Collarbones & Upper Shoulders (Skin: y = 1.185 .. 1.355)
    skin_parts.append(
        _loft_tube(
            ring_centers=[(0.0, y, 0.0) for y in (1.355, 1.315, 1.275, 1.245, 1.215, 1.185)],
            radii_xz=[
                (0.035, 0.035),
                (0.036, 0.036),
                (0.039, 0.038),
                (0.072, 0.052),
                (0.112, 0.068),
                (0.106, 0.074),
            ],
            bone_chain=[bmap["head"], bmap["neck"], bmap["upperChest"]],
            mat_key="mat_body_skin",
            n_circ=28,
        )
    )

    # Velvet Starlight Choker + Golden Star Pendant at Neck (y = 1.288)
    star_parts.append(
        _loft_tube(
            ring_centers=[(0.0, 1.296, 0.0), (0.0, 1.282, 0.0)],
            radii_xz=[(0.0385, 0.0385), (0.0395, 0.0395)],
            bone_chain=[bmap["neck"]],
            mat_key="mat_starlight_outfit",
            n_circ=24,
        )
    )
    gold_parts.append(
        _make_star_emblem(
            center=(0.0, 1.282, 0.043),
            outer_r=0.014,
            inner_r=0.006,
            thick=0.004,
            tilt_y=0.0,
            bone_idx=bmap["neck"],
            mat_key="mat_gold_accent",
        )
    )

    # 2. Sweetheart Pearl-Satin Idol Bodice (y = 0.93 .. 1.195, with feminine bust sculpting!)
    bodice_ys = np.linspace(1.195, 0.935, 12)
    bodice_radii = []
    for y in bodice_ys:
        # Slim anime waist at y=0.95 (rx=0.088, rz=0.068), graceful ribcage up to y=1.19
        t_up = (y - 0.935) / (1.195 - 0.935)
        rx = 0.088 + 0.022 * (math.sin(t_up * math.pi * 0.72) ** 0.9)
        rz = 0.067 + 0.015 * math.sin(t_up * math.pi * 0.85)
        bodice_radii.append((rx, rz))

    pearl_parts.append(
        _loft_tube(
            ring_centers=[(0.0, float(y), 0.0) for y in bodice_ys],
            radii_xz=bodice_radii,
            bone_chain=[bmap["upperChest"], bmap["chest"], bmap["spine"]],
            mat_key="mat_pearl_cloth",
            n_circ=32,
            bust_sculpt=True,
        )
    )

    # Golden Corset Waist Belt (y = 0.93 .. 0.955)
    gold_parts.append(
        _loft_tube(
            ring_centers=[(0.0, 0.956, 0.0), (0.0, 0.932, 0.0)],
            radii_xz=[(0.091, 0.071), (0.096, 0.075)],
            bone_chain=[bmap["spine"], bmap["hips"]],
            mat_key="mat_gold_accent",
            n_circ=28,
        )
    )

    # 3. 3D Starlight Silk Chest Bow + Golden Star Brooch at (0, 1.155, 0.112)
    for sgn in (-1.0, 1.0):
        star_parts.append(
            _bezier_hair_strand(
                p0=(0.0, 1.158, 0.112),
                p1=(sgn * 0.042, 1.186, 0.124),
                p2=(sgn * 0.072, 1.148, 0.118),
                p3=(sgn * 0.012, 1.142, 0.110),
                width_base=0.026,
                thick_base=0.008,
                bone_chain=[bmap["chest"]],
                n_seg=14,
            )
        )
        # Hanging front bow tails
        star_parts.append(
            _bezier_hair_strand(
                p0=(sgn * 0.008, 1.150, 0.112),
                p1=(sgn * 0.024, 1.105, 0.118),
                p2=(sgn * 0.036, 1.055, 0.112),
                p3=(sgn * 0.044, 1.015, 0.104),
                width_base=0.016,
                thick_base=0.004,
                bone_chain=[bmap["chest"], bmap["spine"]],
                n_seg=12,
            )
        )
    gold_parts.append(
        _make_star_emblem(
            center=(0.0, 1.156, 0.118),
            outer_r=0.018,
            inner_r=0.008,
            thick=0.005,
            tilt_y=0.0,
            bone_idx=bmap["chest"],
            mat_key="mat_gold_accent",
        )
    )

    # 4. 28-Pleat Starlight Constellation Idol Skirt (y = 0.935 -> 0.705) + Ruffled White Petticoat
    skirt_ys = np.linspace(0.935, 0.705, 14)
    skirt_centers = [(0.0, float(y), -0.004) for y in skirt_ys]
    skirt_radii = []
    for i, y in enumerate(skirt_ys):
        t = i / (len(skirt_ys) - 1.0)
        flare = t ** 0.85
        skirt_radii.append((0.094 + 0.148 * flare, 0.075 + 0.138 * flare))

    star_parts.append(
        PrimitiveMesh(
            **_loft_tube(
                ring_centers=skirt_centers,
                radii_xz=skirt_radii,
                bone_chain=[bmap["spine"], bmap["hips"]],
                mat_key="mat_starlight_outfit",
                n_circ=84,
                pleat_amp=0.055,
                pleat_freq=26,
                pleat_start_t=0.12,
                uv_tile_u=2.0,
                uv_tile_v=1.0,
            ).__dict__
        )
    )

    # Ruffled Snow-White Petticoat Frill Peeking Under Skirt Hem (y = 0.73 -> 0.682)
    pearl_parts.append(
        _loft_tube(
            ring_centers=[(0.0, 0.735, -0.004), (0.0, 0.705, -0.004), (0.0, 0.684, -0.004)],
            radii_xz=[(0.205, 0.185), (0.232, 0.212), (0.246, 0.226)],
            bone_chain=[bmap["hips"]],
            mat_key="mat_pearl_cloth",
            n_circ=72,
            pleat_amp=0.045,
            pleat_freq=32,
        )
    )
    # Pelvis under-shorts (prevents any upward gap under skirt)
    pearl_parts.append(
        _loft_tube(
            ring_centers=[(0.0, 0.88, 0.0), (0.0, 0.82, 0.0), (0.0, 0.77, 0.0)],
            radii_xz=[(0.092, 0.072), (0.105, 0.082), (0.095, 0.074)],
            bone_chain=[bmap["hips"]],
            mat_key="mat_pearl_cloth",
            n_circ=24,
        )
    )

    # Flowing Back-Waist Starlight Streamer Ribbons (SpringBone physics: ribbonL_0..2 & ribbonR_0..2)
    for side_key, sgn in (("L", 1.0), ("R", -1.0)):
        r_chain = [bmap[f"ribbon{side_key}_0"], bmap[f"ribbon{side_key}_1"], bmap[f"ribbon{side_key}_2"]]
        star_parts.append(
            _bezier_hair_strand(
                p0=(sgn * 0.032, 0.915, -0.088),
                p1=(sgn * 0.078, 0.800, -0.132),
                p2=(sgn * 0.115, 0.640, -0.150),
                p3=(sgn * 0.142, 0.495, -0.145),
                width_base=0.032,
                thick_base=0.004,
                bone_chain=r_chain,
                n_seg=16,
            )
        )

    # 5. T-Pose Arms, Flared Detached Idol Sleeves & Articulated 5-Finger Anime Hands
    for side, sgn in (("left", 1.0), ("right", -1.0)):
        b_sh = bmap[f"{side}Shoulder"]
        b_ua = bmap[f"{side}UpperArm"]
        b_la = bmap[f"{side}LowerArm"]
        b_ha = bmap[f"{side}Hand"]

        # Bare upper arm skin (|x| = 0.078 .. 0.255) with smooth shoulder cap
        xs_arm = [sgn * x for x in (0.078, 0.105, 0.145, 0.198, 0.255)]
        skin_parts.append(
            _loft_tube(
                ring_centers=[(x, 1.225, 0.0) for x in xs_arm],
                radii_xz=[(0.022, 0.022), (0.039, 0.038), (0.034, 0.034), (0.030, 0.030), (0.028, 0.028)],
                bone_chain=[b_sh, b_ua, b_ua],
                mat_key="mat_body_skin",
                n_circ=22,
                axis="x",
            )
        )
        # Cute Off-Shoulder Ruffled Pearl Puff Frill around Shoulder Joint (hides seam at any angle!)
        pearl_parts.append(
            _loft_tube(
                ring_centers=[(sgn * 0.108, 1.224, 0.0), (sgn * 0.132, 1.224, 0.0), (sgn * 0.150, 1.224, 0.0)],
                radii_xz=[(0.041, 0.041), (0.048, 0.048), (0.038, 0.038)],
                bone_chain=[b_sh, b_ua],
                mat_key="mat_pearl_cloth",
                n_circ=28,
                pleat_amp=0.07,
                pleat_freq=12,
                axis="x",
            )
        )
        # Golden upper-arm band at |x| = 0.248
        gold_parts.append(
            _loft_tube(
                ring_centers=[(sgn * 0.242, 1.225, 0.0), (sgn * 0.256, 1.225, 0.0)],
                radii_xz=[(0.031, 0.031), (0.032, 0.032)],
                bone_chain=[b_ua],
                mat_key="mat_gold_accent",
                n_circ=20,
                axis="x",
            )
        )
        # Detached Flared Starlight Idol Sleeve (|x| = 0.252 .. 0.518)
        xs_slv = [sgn * x for x in np.linspace(0.252, 0.518, 10)]
        slv_r = []
        for idx_s in range(10):
            ts = idx_s / 9.0
            r_cur = 0.031 + 0.042 * (ts ** 1.45)
            slv_r.append((r_cur * 1.12, r_cur))
        star_parts.append(
            _loft_tube(
                ring_centers=[(float(x), 1.225 - 0.008 * (i / 9.0), 0.0) for i, x in enumerate(xs_slv)],
                radii_xz=slv_r,
                bone_chain=[b_ua, b_la],
                mat_key="mat_starlight_outfit",
                n_circ=28,
                pleat_amp=0.05,
                pleat_freq=14,
                pleat_start_t=0.25,
                axis="x",
            )
        )
        # Pearl Wrist Cuff (|x| = 0.512 .. 0.534)
        pearl_parts.append(
            _loft_tube(
                ring_centers=[(sgn * 0.512, 1.225, 0.0), (sgn * 0.534, 1.225, 0.0)],
                radii_xz=[(0.027, 0.025), (0.024, 0.022)],
                bone_chain=[b_la, b_ha],
                mat_key="mat_pearl_cloth",
                n_circ=18,
                axis="x",
            )
        )
        # Delicate Anime Palm (|x| = 0.528 .. 0.584)
        skin_parts.append(
            _loft_tube(
                ring_centers=[(sgn * x, 1.225, 0.0) for x in (0.528, 0.556, 0.582)],
                radii_xz=[(0.013, 0.023), (0.012, 0.030), (0.010, 0.028)],
                bone_chain=[b_ha],
                mat_key="mat_body_skin",
                n_circ=18,
                axis="x",
            )
        )
        # 5 Individual Tapered Anime Fingers!
        finger_geoms = [
            ("Index", 0.022, 0.068, 0.0056),
            ("Middle", 0.007, 0.074, 0.0058),
            ("Ring", -0.008, 0.069, 0.0055),
            ("Little", -0.022, 0.056, 0.0048),
        ]
        for fname, z_off, flen, frad in finger_geoms:
            f_chain = [
                bmap[f"{side}{fname}Proximal"],
                bmap[f"{side}{fname}Intermediate"],
                bmap[f"{side}{fname}Distal"],
            ]
            f_xs = [sgn * (0.578 + flen * f) for f in (0.0, 0.36, 0.72, 1.0)]
            skin_parts.append(
                _loft_tube(
                    ring_centers=[(x, 1.225, z_off) for x in f_xs],
                    radii_xz=[(frad, frad), (frad * 0.90, frad * 0.90), (frad * 0.78, frad * 0.78), (frad * 0.35, frad * 0.35)],
                    bone_chain=f_chain,
                    mat_key="mat_body_skin",
                    n_circ=10,
                    axis="x",
                )
            )
        # Thumb
        th_chain = [
            bmap[f"{side}ThumbMetacarpal"],
            bmap[f"{side}ThumbProximal"],
            bmap[f"{side}ThumbDistal"],
        ]
        skin_parts.append(
            _bezier_hair_strand(
                p0=(sgn * 0.542, 1.220, 0.018),
                p1=(sgn * 0.562, 1.216, 0.034),
                p2=(sgn * 0.582, 1.214, 0.045),
                p3=(sgn * 0.598, 1.213, 0.052),
                width_base=0.0068,
                thick_base=0.0062,
                bone_chain=th_chain,
                n_seg=8,
            )
        )

    # 6. Slender Anime Legs, Thigh-High Stockings & Idol Platform Boots
    for side, sgn in (("left", 1.0), ("right", -1.0)):
        lx = sgn * 0.080
        b_ul = bmap[f"{side}UpperLeg"]
        b_ll = bmap[f"{side}LowerLeg"]
        b_ft = bmap[f"{side}Foot"]
        b_to = bmap[f"{side}Toes"]

        # Upper Thigh Skin ('Zettai Ryouiki': y = 0.79 -> 0.575)
        skin_parts.append(
            _loft_tube(
                ring_centers=[(lx, y, 0.0) for y in (0.79, 0.72, 0.65, 0.575)],
                radii_xz=[(0.058, 0.060), (0.055, 0.057), (0.050, 0.052), (0.046, 0.047)],
                bone_chain=[b_ul],
                mat_key="mat_body_skin",
                n_circ=24,
            )
        )
        # Asymmetric Golden Star Garter Ring on Left Thigh (y = 0.625)
        if side == "left":
            gold_parts.append(
                _loft_tube(
                    ring_centers=[(lx, 0.632, 0.0), (lx, 0.618, 0.0)],
                    radii_xz=[(0.0525, 0.0545), (0.0515, 0.0535)],
                    bone_chain=[b_ul],
                    mat_key="mat_gold_accent",
                    n_circ=24,
                )
            )
            gold_parts.append(
                _make_star_emblem(
                    center=(lx + 0.044, 0.625, 0.035),
                    outer_r=0.015,
                    inner_r=0.006,
                    thick=0.004,
                    tilt_y=0.65,
                    bone_idx=b_ul,
                    mat_key="mat_gold_accent",
                )
            )

        # Thigh-High Plum-Indigo Stocking with Golden Lace Top (y = 0.580 -> 0.195)
        stk_profile = [
            (0.580, 0.0468, 0.0478),
            (0.510, 0.0425, 0.0435),
            (0.445, 0.0390, 0.0405),  # knee
            (0.365, 0.0445, 0.0465),  # shapely calf swell
            (0.285, 0.0415, 0.0430),
            (0.195, 0.0325, 0.0335),
        ]
        stocking_parts.append(
            _loft_tube(
                ring_centers=[(lx, y, 0.003 if y < 0.46 else 0.0) for y, _, _ in stk_profile],
                radii_xz=[(rx, rz) for _, rx, rz in stk_profile],
                bone_chain=[b_ul, b_ll],
                mat_key="mat_stocking",
                n_circ=24,
            )
        )

        # Cute Pearl-White & Starlight Idol Platform Boots (y = 0.210 -> 0.002)
        boot_profile = [
            ((lx, 0.212, 0.002), (0.038, 0.040)),
            ((lx, 0.145, 0.000), (0.035, 0.038)),
            ((lx, 0.085, 0.008), (0.037, 0.048)),
            ((lx, 0.038, 0.034), (0.041, 0.078)),
            ((lx, 0.004, 0.036), (0.043, 0.082)),
            ((lx, 0.001, 0.036), (0.004, 0.006)),  # closed bottom sole cap!
        ]
        pearl_parts.append(
            _loft_tube(
                ring_centers=[c for c, _ in boot_profile],
                radii_xz=[r for _, r in boot_profile],
                bone_chain=[b_ll, b_ft, b_to],
                mat_key="mat_pearl_cloth",
                n_circ=22,
            )
        )
        # Starlight Boot Cuff Accent
        star_parts.append(
            _loft_tube(
                ring_centers=[(lx, 0.216, 0.002), (lx, 0.192, 0.002)],
                radii_xz=[(0.040, 0.042), (0.0385, 0.0405)],
                bone_chain=[b_ll],
                mat_key="mat_starlight_outfit",
                n_circ=22,
            )
        )

    return [
        _merge_primitives("BodySkin", "mat_body_skin", skin_parts),
        _merge_primitives("OutfitPearl", "mat_pearl_cloth", pearl_parts),
        _merge_primitives("OutfitStarlight", "mat_starlight_outfit", star_parts),
        _merge_primitives("OutfitGold", "mat_gold_accent", gold_parts),
        _merge_primitives("Stockings", "mat_stocking", stocking_parts),
    ]
