"""
Bakes pixel-accurate JCMKEC PE uniform, white canvas sneaker, warm skin, dark-brown iris,
and charcoal-black hair textures for both JCMKEC Female & Male VRoid x Blender characters.
Uses exact 3D triangle rasterization onto VRoid's Tops_01 UV layout so the raglan shoulder seams,
maroon V-neck collar rib, white shoulder-to-cuff stripes, and 'JCMKEC' chest logo align seamlessly!
"""

from __future__ import annotations
import json
import math
import os
import struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TOOLS_DIR = r"C:\Users\jcmkec\.gemini\antigravity\brain\b9d3928f-ca1a-49f1-a23b-2e47fea2931c\scratch\vrm_tools"
BASE_VRM = os.path.join(TOOLS_DIR, "VRM1_Constraint_Twist_Sample.vrm")
RAW_DIR = os.path.join(TOOLS_DIR, "raw_vroid_imgs")
OUT_DIR = os.path.join(TOOLS_DIR, "jcmkec_textures")


def _load_bold_font(px_size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in [
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\calibrib.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ]:
        if os.path.exists(candidate):
            return ImageFont.truetype(candidate, px_size)
    return ImageFont.load_default()


def _extract_tops_mesh_from_vrm(vrm_path: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    with open(vrm_path, "rb") as f:
        f.read(12)
        jlen, _ = struct.unpack("<II", f.read(8))
        j = json.loads(f.read(jlen).decode("utf-8"))
        blen, _ = struct.unpack("<II", f.read(8))
        b = f.read(blen)

    def get_acc(acc_idx: int) -> np.ndarray:
        acc = j["accessors"][acc_idx]
        bv = j["bufferViews"][acc["bufferView"]]
        comp_map = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}
        num_map = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
        dt = comp_map[acc["componentType"]]
        cnt = acc["count"]
        nc = num_map[acc["type"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        arr = np.frombuffer(b, dtype=dt, count=cnt * nc, offset=off)
        return arr.reshape(cnt, nc) if nc > 1 else arr

    for m in j["meshes"]:
        for p in m["primitives"]:
            if j["materials"][p["material"]]["name"] == "Tops_01_CLOTH":
                pos = get_acc(p["attributes"]["POSITION"]).copy()
                uv = get_acc(p["attributes"]["TEXCOORD_0"]).copy()
                idx = get_acc(p["indices"]).reshape(-1, 3).copy()
                return pos, uv, idx
    raise RuntimeError("Tops_01_CLOTH primitive not found")


def bake_jcmkec_shirt_texture(src_top_png: str, dst_png: str) -> None:
    """
    3D-to-UV raster-baked JCMKEC Red & Maroon Raglan V-Neck PE Shirt:
    - Bright Crimson Red torso (#C91F27)
    - Dark Maroon / Burgundy Raglan shoulder & outer sleeve panels (#7B1A1D)
    - Dark Maroon V-Neck ribbed collar trim & sleeve cuff bands (#74171A)
    - Crisp White athletic stripe along top crest of both shoulders & sleeves (#F7F7F9)
    - Crisp White 'JCMKEC' print on front-left chest
    - Preserves 100% of VRoid's baked cloth wrinkle shading & alpha mask!
    """
    base_im = Image.open(src_top_png).convert("RGBA")
    # Work at 1024 x 2048 for crisp typography & fast mobile loading
    w, h = 1024, 2048
    base_im = base_im.resize((w, h), Image.Resampling.LANCZOS)
    arr = np.array(base_im, dtype=np.float32)
    alpha = arr[..., 3:4]
    shade = np.clip(
        (0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]) / 243.0,
        0.38,
        1.06,
    )

    pos, uv, tris = _extract_tops_mesh_from_vrm(BASE_VRM)

    # Rasterize 3D world position (X, Y, Z) onto UV buffer (h, w, 3)
    pos_buf = np.zeros((h, w, 3), dtype=np.float32)
    hit_mask = np.zeros((h, w), dtype=bool)

    px_uv = np.empty_like(uv)
    px_uv[:, 0] = uv[:, 0] * (w - 1)
    px_uv[:, 1] = uv[:, 1] * (h - 1)

    for i0, i1, i2 in tris:
        u0, v0 = px_uv[i0]
        u1, v1 = px_uv[i1]
        u2, v2 = px_uv[i2]
        min_x = max(0, int(math.floor(min(u0, u1, u2))) - 1)
        max_x = min(w - 1, int(math.ceil(max(u0, u1, u2))) + 1)
        min_y = max(0, int(math.floor(min(v0, v1, v2))) - 1)
        max_y = min(h - 1, int(math.ceil(max(v0, v1, v2))) + 1)
        if max_x < min_x or max_y < min_y:
            continue

        denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2)
        if abs(denom) < 1e-6:
            continue

        yy, xx = np.mgrid[min_y : max_y + 1, min_x : max_x + 1].astype(np.float32)
        w0 = ((v1 - v2) * (xx - u2) + (u2 - u1) * (yy - v2)) / denom
        w1 = ((v2 - v0) * (xx - u2) + (u0 - u2) * (yy - v2)) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        if not np.any(inside):
            continue

        p_interp = (
            w0[..., None] * pos[i0]
            + w1[..., None] * pos[i1]
            + w2[..., None] * pos[i2]
        )
        sub_pos = pos_buf[min_y : max_y + 1, min_x : max_x + 1]
        sub_hit = hit_mask[min_y : max_y + 1, min_x : max_x + 1]
        sub_pos[inside] = p_interp[inside]
        sub_hit[inside] = True

    # Dilate pos_buf by a few pixels around UV island edges to prevent seam bleed
    dilated = pos_buf.copy()
    d_mask = hit_mask.copy()
    for _ in range(8):
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            shifted_m = np.roll(np.roll(d_mask, dy, axis=0), dx, axis=1)
            shifted_p = np.roll(np.roll(dilated, dy, axis=0), dx, axis=1)
            fill = (~d_mask) & shifted_m
            dilated[fill] = shifted_p[fill]
            d_mask |= fill
    pos_buf = dilated

    X = pos_buf[..., 0]
    Y = pos_buf[..., 1]
    Z = pos_buf[..., 2]
    ax = np.abs(X)

    c_crimson = np.array([204.0, 29.0, 38.0], dtype=np.float32)   # Main bright red shirt body
    c_maroon = np.array([124.0, 26.0, 29.0], dtype=np.float32)    # Dark maroon raglan & V-collar
    c_white = np.array([246.0, 246.0, 248.0], dtype=np.float32)   # White shoulder/sleeve stripe

    col = np.broadcast_to(c_crimson, (h, w, 3)).copy()

    # 1. Raglan diagonal shoulder-to-armpit panel:
    # Seam line from collar side (|X|=0.056, Y=1.275) diagonally to armpit (|X|=0.148, Y=1.160)
    # Above that line (and on outer upper sleeves |X| > 0.148 & Y > 1.202) -> Dark Maroon!
    raglan_val = (Y - 1.160) + (ax - 0.148) * 1.25
    is_raglan = ((ax > 0.054) & (raglan_val > 0.0)) | ((ax > 0.160) & (Y > 1.204))
    # Sleeve cuff dark maroon trim ring near sleeve end (|X| > 0.278)
    is_cuff = ax > 0.276
    # V-Neck & back collar dark maroon ribbed trim:
    # Front V-line dips toward Y ~ 1.232 at X=0, rising with |X|
    v_collar_line = 1.236 + ax * 0.62
    is_front_collar = (Z > 0.01) & (ax < 0.082) & (Y > v_collar_line)
    is_back_collar = (Z <= 0.01) & (ax < 0.082) & (Y > 1.278)

    maroon_mask = (is_raglan | is_cuff | is_front_collar | is_back_collar) & d_mask
    col[maroon_mask] = c_maroon

    # 2. Crisp White Shoulder-to-Sleeve Top Ridge Stripe (strictly on TOP crest of shoulder/sleeve!)
    arm_top_threshold = 1.268 - np.maximum(0.0, ax - 0.11) * 0.20
    white_stripe = (
        d_mask
        & (ax > 0.064)
        & (Y > arm_top_threshold)
        & (np.abs(Z - 0.004) < 0.0175)
    )
    col[white_stripe] = c_white

    # Multiply by VRoid's soft cloth fold shading!
    shaded_rgb = np.clip(col * shade[..., None], 0.0, 255.0)
    out_im = Image.fromarray(
        np.concatenate([shaded_rgb, alpha], axis=-1).astype(np.uint8), mode="RGBA"
    )
    out_im = out_im.filter(ImageFilter.SMOOTH)

    # 3. Crisp White 'JCMKEC' Left-Chest Print (UV ~ (0.618, 0.214), upright left-to-right!)
    txt_layer = Image.new("RGBA", (w * 2, h * 2), (0, 0, 0, 0))
    tdraw = ImageDraw.Draw(txt_layer)
    font = _load_bold_font(54)
    label = "JCMKEC"
    bbox = tdraw.textbbox((0, 0), label, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = int(w * 2 * 0.612 - tw * 0.5)
    ty = int(h * 2 * 0.212 - th * 0.5)
    tdraw.text((tx, ty), label, font=font, fill=(246, 246, 248, 248))
    txt_layer = txt_layer.resize((w, h), Image.Resampling.LANCZOS)
    out_im = Image.alpha_composite(out_im, txt_layer)

    out_im.save(dst_png, format="PNG", optimize=True)


def bake_jcmkec_track_pants_texture(dst_png: str, size: int = 1024) -> None:
    """
    1024x1024 UV texture for our Blender 3D Full-Length Athletic Track Pants:
    UV Convention assigned in Blender:
      - Left Leg (+X): u in [0.0, 0.5], where u=0.25 is outer +X side seam, u=0.125 is front +Z!
      - Right Leg (-X): u in [0.5, 1.0], where u=0.75 is outer -X side seam, u=0.875 is front +Z!
      - Vertical v: v=0.0 is waist (y=0.89m) -> v=1.0 is gathered ankle cuff (y=0.09m)!
    Features:
      - Matte charcoal-black athletic fabric (#1D1D20) with subtle vertical weave/fold shading
      - Double crimson-red vertical side stripes (#C42127) along BOTH outer leg seams (u=0.25 & u=0.75)
      - Crisp Red 'JCMKEC' logo on upper-left front thigh (u=0.125, v=0.115)!
    """
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xx / float(size)
    v = yy / float(size)

    # Subtle cloth shading around leg cylinder
    cyl_shade = 0.90 + 0.12 * np.cos((u * 4.0) * math.pi)
    base_black = np.array([29.0, 29.0, 32.0], dtype=np.float32)
    rgb = base_black * cyl_shade[..., None]

    # Elastic ankle cuff rib shading near v > 0.94
    cuff = v > 0.945
    rib = 0.88 + 0.12 * np.sin(u * math.pi * 90.0)
    rgb = np.where(cuff[..., None], rgb * rib[..., None] * 0.92, rgb)

    # Double Crimson-Red Vertical Side Stripes along outer leg seams (u = 0.25 and u = 0.75)
    c_red = np.array([196.0, 34.0, 40.0], dtype=np.float32) * cyl_shade[..., None]
    for seam_u in (0.25, 0.75):
        s1 = np.abs(u - (seam_u - 0.011)) < 0.0055
        s2 = np.abs(u - (seam_u + 0.011)) < 0.0055
        rgb = np.where((s1 | s2)[..., None], c_red, rgb)

    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")

    # Red 'JCMKEC' logo on upper-left thigh front (Left Leg front center is u=0.130, v=0.125)
    txt = Image.new("RGBA", (size * 2, size * 2), (0, 0, 0, 0))
    tdraw = ImageDraw.Draw(txt)
    font = _load_bold_font(44)
    label = "JCMKEC"
    bbox = tdraw.textbbox((0, 0), label, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = int(size * 2 * 0.132 - tw * 0.5)
    ty = int(size * 2 * 0.128 - th * 0.5)
    tdraw.text((tx, ty), label, font=font, fill=(214, 42, 48, 245))
    txt = txt.resize((size, size), Image.Resampling.LANCZOS)

    im = Image.alpha_composite(im, txt)
    im.save(dst_png, format="PNG", optimize=True)


def bake_white_canvas_sneakers(src_shoes_png: str, dst_png: str) -> None:
    """
    Transforms VRoid's black sneakers into crisp Off-White Canvas Low-Top Sneakers
    with white laces, subtle grey stitching/eyelets, and a thin black rubber midsole stripe!
    """
    im = Image.open(src_shoes_png).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]
    h, w, _ = rgb.shape

    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]) / 255.0
    sat = (rgb.max(axis=-1) - rgb.min(axis=-1)) / np.maximum(rgb.max(axis=-1), 1.0)

    # Background slate-blue pixels in Shoes_01.png have noticeable blue saturation (b > r + 15)
    is_bg = (rgb[..., 2] - rgb[..., 0]) > 14.0
    # Dark canvas & laces had lum < 0.45 and low saturation
    is_dark_canvas = (~is_bg) & (lum < 0.55)

    # Remap dark canvas to clean shaded warm off-white canvas (#E2E1DC .. #F4F3F0), preserving lace & seam contrast!
    remapped_lum = 0.82 + lum * 0.30
    canvas_rgb = np.stack(
        [remapped_lum * 244.0, remapped_lum * 243.0, remapped_lum * 238.0], axis=-1
    )

    new_rgb = np.where(is_dark_canvas[..., None], canvas_rgb, rgb)

    # Thin black midsole pinstripe right along the canvas-to-sole V-border!
    # Detect the bright white rubber sole rim (lum > 0.78 in lower V-half y > 0.38) adjacent to canvas!
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ny = yy / float(h)
    is_sole = (~is_bg) & (ny > 0.38) & (lum > 0.72)
    # Inner boundary of sole (within 3-6 px of dark_canvas) -> crisp black midsole pinstripe!
    canvas_dil1 = is_dark_canvas.copy()
    for _ in range(3):
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            canvas_dil1 |= np.roll(np.roll(canvas_dil1, dy, axis=0), dx, axis=1)
    canvas_dil2 = canvas_dil1.copy()
    for _ in range(4):
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            canvas_dil2 |= np.roll(np.roll(canvas_dil2, dy, axis=0), dx, axis=1)

    pinstripe = is_sole & canvas_dil2 & (~canvas_dil1)
    new_rgb = np.where(pinstripe[..., None], np.array([32.0, 32.0, 36.0]), new_rgb)

    out = np.concatenate([np.clip(new_rgb, 0, 255), alpha], axis=-1).astype(np.uint8)
    Image.fromarray(out, mode="RGBA").save(dst_png, format="PNG", optimize=True)


def bake_charcoal_black_hair(src_png: str, dst_png: str) -> None:
    """Natural charcoal-espresso black hair (#1E1B1A -> #383332 sheen) matching both reference photos."""
    im = Image.open(src_png).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]

    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None] / 255.0
    t = np.clip((lum - 0.15) / 0.55, 0.0, 1.2)
    c_dark = np.array([24.0, 21.0, 21.0], dtype=np.float32)
    c_sheen = np.array([72.0, 66.0, 65.0], dtype=np.float32)
    new_rgb = np.clip(c_dark + (c_sheen - c_dark) * t, 0.0, 255.0)

    out = np.concatenate([new_rgb, alpha], axis=-1).astype(np.uint8)
    Image.fromarray(out, mode="RGBA").save(dst_png, format="PNG", optimize=True)


def bake_dark_brown_iris(src_png: str, dst_png: str) -> None:
    """Rich dark espresso-chestnut eyes (#1A0E0A -> #5E3622) with crisp white studio catchlights."""
    im = Image.open(src_png).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]

    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None] / 255.0
    t = np.clip(lum / 0.65, 0.0, 1.0)
    c_pupil = np.array([18.0, 11.0, 9.0], dtype=np.float32)
    c_iris = np.array([96.0, 54.0, 34.0], dtype=np.float32)
    new_rgb = c_pupil * (1.0 - t) + c_iris * t

    hi = np.clip((lum - 0.63) / 0.25, 0.0, 1.0)
    new_rgb = new_rgb * (1.0 - hi) + np.array([255.0, 252.0, 248.0]) * hi

    out = np.concatenate([np.clip(new_rgb, 0, 255), alpha], axis=-1).astype(np.uint8)
    Image.fromarray(out, mode="RGBA").save(dst_png, format="PNG", optimize=True)


def bake_warm_skin_and_face(
    src_face_png: str,
    src_body_png: str,
    src_brow_png: str,
    src_eyeline_png: str,
    dst_dir: str,
) -> None:
    """
    Healthy warm peach-tan complexion matching the stylized 3D reference images,
    dark charcoal eyebrows, plus softer male eyeline variant for the male student!
    """
    # 1. Warm Body Skin (also darken lower leg UV zone slightly as backup under black pants)
    b_im = Image.open(src_body_png).convert("RGBA").resize((1024, 1024), Image.Resampling.LANCZOS)
    b_arr = np.array(b_im, dtype=np.float32)
    # Warm healthy peach tone multiplier
    b_arr[..., 0] = np.clip(b_arr[..., 0] * 0.98, 0, 255)
    b_arr[..., 1] = np.clip(b_arr[..., 1] * 0.92, 0, 255)
    b_arr[..., 2] = np.clip(b_arr[..., 2] * 0.86, 0, 255)
    Image.fromarray(b_arr.astype(np.uint8), mode="RGBA").save(
        os.path.join(dst_dir, "Body_Warm.png"), format="PNG", optimize=True
    )

    # 2. Warm Face Skin (Girl: rosy blush + soft coral lip; Boy: natural warm sun-kissed tone)
    f_im = Image.open(src_face_png).convert("RGBA").resize((1024, 1024), Image.Resampling.LANCZOS)
    f_base = np.array(f_im, dtype=np.float32)
    f_base[..., 0] = np.clip(f_base[..., 0] * 0.98, 0, 255)
    f_base[..., 1] = np.clip(f_base[..., 1] * 0.92, 0, 255)
    f_base[..., 2] = np.clip(f_base[..., 2] * 0.86, 0, 255)

    h, w, _ = f_base.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = xx / float(w), yy / float(h)

    blush = np.clip(
        np.exp(-(((u - 0.295) / 0.068) ** 2 + ((v - 0.625) / 0.046) ** 2))
        + np.exp(-(((u - 0.705) / 0.068) ** 2 + ((v - 0.625) / 0.046) ** 2)),
        0.0,
        1.0,
    )[..., None]

    # Girl Face
    f_girl = f_base.copy()
    f_girl[..., :3] = f_girl[..., :3] * (1.0 - blush * 0.26) + np.array([244.0, 146.0, 138.0]) * (blush * 0.26)
    Image.fromarray(np.clip(f_girl, 0, 255).astype(np.uint8), mode="RGBA").save(
        os.path.join(dst_dir, "Face_Girl.png"), format="PNG", optimize=True
    )

    # Boy Face (subtle athletic cheek warmth, slightly deeper sun-kissed tone)
    f_boy = f_base.copy()
    f_boy[..., :3] = f_boy[..., :3] * 0.97
    f_boy[..., :3] = f_boy[..., :3] * (1.0 - blush * 0.12) + np.array([232.0, 148.0, 132.0]) * (blush * 0.12)
    Image.fromarray(np.clip(f_boy, 0, 255).astype(np.uint8), mode="RGBA").save(
        os.path.join(dst_dir, "Face_Boy.png"), format="PNG", optimize=True
    )

    # 3. Dark Charcoal Eyebrows (#1F1B1A)
    br_im = Image.open(src_brow_png).convert("RGBA")
    br_arr = np.array(br_im, dtype=np.float32)
    br_arr[..., 0] = 28.0
    br_arr[..., 1] = 24.0
    br_arr[..., 2] = 23.0
    Image.fromarray(br_arr.astype(np.uint8), mode="RGBA").save(
        os.path.join(dst_dir, "FaceBrow_Black.png"), format="PNG", optimize=True
    )

    # 4. Male Eyeline (darken & trim outer female eyelash wing tip slightly for clean masculine eyes!)
    el_im = Image.open(src_eyeline_png).convert("RGBA")
    el_arr = np.array(el_im, dtype=np.float32)
    eh, ew, _ = el_arr.shape
    _, exx = np.mgrid[0:eh, 0:ew].astype(np.float32)
    eu = exx / float(ew)
    # Trim extreme outer wing corners slightly
    wing_trim = np.clip(1.0 - np.maximum(0.0, (np.abs(eu - 0.5) - 0.34) / 0.05), 0.0, 1.0)
    el_arr[..., 3] *= wing_trim
    el_arr[..., :3] *= 0.65
    Image.fromarray(np.clip(el_arr, 0, 255).astype(np.uint8), mode="RGBA").save(
        os.path.join(dst_dir, "FaceEyeline_Boy.png"), format="PNG", optimize=True
    )


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    bake_jcmkec_shirt_texture(
        os.path.join(RAW_DIR, "Tops_01.png"),
        os.path.join(OUT_DIR, "Tops_JCMKEC.png"),
    )
    bake_jcmkec_track_pants_texture(
        os.path.join(OUT_DIR, "TrackPants_JCMKEC.png"),
    )
    bake_white_canvas_sneakers(
        os.path.join(RAW_DIR, "Shoes_01.png"),
        os.path.join(OUT_DIR, "Shoes_JCMKEC.png"),
    )
    bake_charcoal_black_hair(
        os.path.join(RAW_DIR, "Hair_00.png"),
        os.path.join(OUT_DIR, "Hair_Black.png"),
    )
    bake_charcoal_black_hair(
        os.path.join(RAW_DIR, "HairBack_00.png"),
        os.path.join(OUT_DIR, "HairBack_Black.png"),
    )
    bake_dark_brown_iris(
        os.path.join(RAW_DIR, "EyeIris_00.png"),
        os.path.join(OUT_DIR, "EyeIris_Brown.png"),
    )
    bake_warm_skin_and_face(
        os.path.join(RAW_DIR, "Face_00.png"),
        os.path.join(RAW_DIR, "Body_00.png"),
        os.path.join(RAW_DIR, "FaceBrow_00.png"),
        os.path.join(RAW_DIR, "FaceEyeline_00.png"),
        OUT_DIR,
    )
    print("Baked all JCMKEC textures ->", OUT_DIR)


if __name__ == "__main__":
    main()
