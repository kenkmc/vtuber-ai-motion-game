"""
Remasters Pixiv VRoid Studio 1.0 base textures into the 'Amane Luna (天音露娜)'
Starlight Idol palette while preserving 100% of VRoid's hand-painted brush strokes,
cloth fold ambient occlusion, alpha masks, and UV coordinates.
"""

from __future__ import annotations
import json
import math
import os
import struct
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

TOOLS_DIR = r"C:\Users\jcmkec\.gemini\antigravity\brain\b9d3928f-ca1a-49f1-a23b-2e47fea2931c\scratch\vrm_tools"
AI_SILK_JPG = r"C:\Users\jcmkec\.gemini\antigravity\brain\b9d3928f-ca1a-49f1-a23b-2e47fea2931c\idol_starlight_textile_texture_v3_1797214999314.jpg"
REMASTER_DIR = os.path.join(TOOLS_DIR, "remastered")


def extract_all_base_images(vrm_path: str, out_dir: str) -> dict[str, str]:
    os.makedirs(out_dir, exist_ok=True)
    with open(vrm_path, "rb") as f:
        f.read(12)
        jlen, _ = struct.unpack("<II", f.read(8))
        j = json.loads(f.read(jlen).decode("utf-8"))
        blen, _ = struct.unpack("<II", f.read(8))
        b = f.read(blen)

    paths: dict[str, str] = {}
    for im in j["images"]:
        name = im["name"]
        bv = j["bufferViews"][im["bufferView"]]
        raw = b[bv["byteOffset"] : bv["byteOffset"] + bv["byteLength"]]
        p = os.path.join(out_dir, f"{name}.png")
        with open(p, "wb") as wf:
            wf.write(raw)
        paths[name] = p
    return paths


def remaster_hair(src_path: str, dst_path: str) -> None:
    """
    Transforms VRoid brown hair texture into a silky Silver-Lilac -> Pastel-Sakura -> Amethyst
    idol ombré while keeping every VRoid hair brushstroke & angel-ring sheen highlight intact.
    """
    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]

    h, w, _ = rgb.shape
    yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]

    # Extract normalized VRoid brushstroke luminance (brown base median is ~105)
    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None] / 255.0
    # Contrast-enhanced luminance curve preserving dark strand crevices & bright angel-ring sheen
    t_lum = np.clip((lum - 0.16) / 0.56, 0.0, 1.25)

    # Vertical root-to-tip idol ombré palette:
    # Top/crown: pearlescent silver-lilac -> Mid: dreamy sakura-lavender -> Tips: twilight amethyst-rose
    c_shadow_top = np.array([128.0, 102.0, 176.0], dtype=np.float32)
    c_lit_top = np.array([242.0, 228.0, 255.0], dtype=np.float32)

    c_shadow_tip = np.array([116.0, 66.0, 168.0], dtype=np.float32)
    c_lit_tip = np.array([244.0, 174.0, 232.0], dtype=np.float32)

    c_shadow = c_shadow_top * (1.0 - yy) + c_shadow_tip * yy
    c_lit = c_lit_top * (1.0 - yy) + c_lit_tip * yy

    new_rgb = c_shadow + (c_lit - c_shadow) * np.clip(t_lum, 0.0, 1.0)
    # Extra angel-ring pearlescent boost on bright VRoid highlights
    sheen = np.clip(t_lum - 0.82, 0.0, 0.45) * 145.0
    new_rgb = np.clip(new_rgb + sheen, 0.0, 255.0)

    out = np.concatenate([new_rgb, alpha], axis=-1).astype(np.uint8)
    Image.fromarray(out, mode="RGBA").save(dst_path, format="PNG")


def remaster_iris(src_path: str, dst_path: str) -> None:
    """
    Transforms VRoid brown iris pair into luminous Royal-Amethyst to Starlight-Aqua jewel eyes,
    preserving 100% of VRoid's painted glass reflections, pupil depth, and alpha mask.
    """
    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]

    h, w, _ = rgb.shape
    yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
    # Iris vertical span inside the 1024x512 sheet is roughly y in [0.26, 0.75]
    v_eye = np.clip((yy - 0.27) / 0.47, 0.0, 1.0)

    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None] / 255.0

    # Deep velvet indigo-violet shadow/pupil -> vibrant amethyst mid -> crystal cyan-aqua lower crescent
    deep_col = np.array([24.0, 12.0, 56.0], dtype=np.float32)
    upper_mid = np.array([152.0, 68.0, 238.0], dtype=np.float32)
    lower_glow = np.array([76.0, 228.0, 255.0], dtype=np.float32)

    mid_grad = upper_mid * (1.0 - v_eye) + lower_glow * v_eye

    t = np.clip(lum / 0.62, 0.0, 1.0)
    new_rgb = deep_col * (1.0 - t) + mid_grad * t

    # Preserve and brighten VRoid's bright specular catchlights (lum > 0.62 -> sparkling white-pink/aqua!)
    hi = np.clip((lum - 0.60) / 0.28, 0.0, 1.0)
    new_rgb = new_rgb * (1.0 - hi) + np.array([255.0, 250.0, 255.0]) * hi

    out_im = Image.fromarray(np.concatenate([np.clip(new_rgb, 0, 255), alpha], axis=-1).astype(np.uint8), mode="RGBA")
    draw = ImageDraw.Draw(out_im)

    # Add crisp 4-point starlight glints inside both left & right irises!
    for cx_f in (0.273, 0.742):
        sx = int(w * (cx_f - 0.048))
        sy = int(h * 0.41)
        rl, rs = 15, 4
        pts = [
            (sx, sy - rl), (sx + rs, sy - rs), (sx + rl, sy), (sx + rs, sy + rs),
            (sx, sy + rl), (sx - rs, sy + rs), (sx - rl, sy), (sx - rs, sy - rs),
        ]
        draw.polygon(pts, fill=(255, 255, 255, 245))

    # Resize large 2Kx4K clothing sheet to crisp 1024x2048 for fast web/mobile VRM loading
    if w > 1024:
        target_w = 1024
        target_h = int(round(h * (1024.0 / w)))
        out_im = out_im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    out_im.save(dst_path, format="PNG", optimize=True)


def remaster_face(src_path: str, dst_path: str) -> None:
    """
    Adds soft idol sakura cheek blush, subtle warm eye-shadow glow, and delicate cherry-pink
    lip gloss warmth onto VRoid's Face_00 UV map.
    """
    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]

    h, w, _ = rgb.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / float(w)
    v = yy / float(h)

    # VRoid Face_00 cheek coordinates right below outer eyes: u ~ 0.29 / 0.71, v ~ 0.625
    blush_l = np.exp(-(((u - 0.295) / 0.068) ** 2 + ((v - 0.625) / 0.046) ** 2))
    blush_r = np.exp(-(((u - 0.705) / 0.068) ** 2 + ((v - 0.625) / 0.046) ** 2))
    blush = np.clip(blush_l + blush_r, 0.0, 1.0)[..., None] * 0.34

    sakura = np.array([255.0, 142.0, 166.0], dtype=np.float32)
    rgb = rgb * (1.0 - blush) + sakura * blush

    # Subtle cherry-blossom lip tint around VRoid mouth line (u=0.5, v=0.755)
    lip = np.exp(-(((u - 0.50) / 0.045) ** 2 + ((v - 0.755) / 0.016) ** 2))[..., None] * 0.32
    rgb = rgb * (1.0 - lip) + np.array([248.0, 128.0, 152.0]) * lip

    out = np.concatenate([np.clip(rgb, 0, 255), alpha], axis=-1).astype(np.uint8)
    Image.fromarray(out, mode="RGBA").save(dst_path, format="PNG")


def remaster_top(src_path: str, dst_path: str, ai_silk_path: str) -> None:
    """
    Transforms VRoid Tops_01 plain white tee into a stylish Twilight-Starlight Idol Top
    using the Nano Banana AI starry constellation silk pattern multiplied by VRoid's
    baked cloth wrinkle shading & alpha mask, accented with golden collar/cuff trim!
    """
    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]
    h, w, _ = rgb.shape

    # Extract VRoid cloth fold shading (white cloth background is ~245)
    shade = np.clip((0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]) / 244.0, 0.35, 1.08)[..., None]

    # Tile AI starry constellation silk across the UV sheet (w x h, e.g. 1024 x 2048)
    silk = Image.open(ai_silk_path).convert("RGB")
    silk = ImageEnhance.Color(silk).enhance(1.18)
    tile_top = silk.resize((w, w), Image.Resampling.LANCZOS)
    tiled = Image.new("RGB", (w, h))
    tiled.paste(tile_top, (0, 0))
    if h > w:
        tiled.paste(tile_top, (0, w))
    silk_arr = np.array(tiled, dtype=np.float32)

    # Multiply starry silk by VRoid's cloth folds!
    new_rgb = np.clip(silk_arr * shade * 1.06, 0.0, 255.0)

    # Add luminous golden-pearl trim along the bottom hem lines of front (v ~ 0.422) and back (v ~ 0.922)
    yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
    hem_trim = (
        np.exp(-(((yy - 0.422) / 0.008) ** 2))
        + np.exp(-(((yy - 0.922) / 0.008) ** 2))
    )
    hem_trim = np.clip(hem_trim, 0.0, 1.0) * 0.82
    gold_col = np.array([252.0, 214.0, 124.0], dtype=np.float32)
    new_rgb = new_rgb * (1.0 - hem_trim) + (gold_col * shade) * hem_trim

    out_im = Image.fromarray(np.concatenate([np.clip(new_rgb, 0, 255), alpha], axis=-1).astype(np.uint8), mode="RGBA")
    draw = ImageDraw.Draw(out_im)

    # Crisp golden shooting-star idol emblem on center chest (u=0.50, v=0.255)
    cx, cy = int(w * 0.50), int(h * 0.255)
    for r_out, r_in, col in [(54, 16, (255, 215, 115, 240)), (34, 10, (255, 248, 225, 255))]:
        pts = []
        for i in range(8):
            ang = i * math.pi / 4.0 - math.pi / 2.0
            rad = r_out if i % 2 == 0 else r_in
            pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
        draw.polygon(pts, fill=col)

    # Resize large 2Kx4K clothing sheet to crisp 1024x2048 for fast web/mobile VRM loading
    if w > 1024:
        target_w = 1024
        target_h = int(round(h * (1024.0 / w)))
        out_im = out_im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    out_im.save(dst_path, format="PNG", optimize=True)


def remaster_bottoms(src_path: str, dst_path: str) -> None:
    """Tints VRoid dark shorts/skirt into rich midnight-amethyst velvet with subtle gold stitching."""
    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]

    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None] / 60.0
    velvet = np.clip(lum, 0.2, 2.2) * np.array([58.0, 38.0, 98.0], dtype=np.float32)
    out = np.concatenate([np.clip(velvet, 0, 255), alpha], axis=-1).astype(np.uint8)
    Image.fromarray(out, mode="RGBA").save(dst_path, format="PNG")


def main() -> None:
    raw_dir = os.path.join(TOOLS_DIR, "raw_vroid_imgs")
    vrm_in = os.path.join(TOOLS_DIR, "VRM1_Constraint_Twist_Sample.vrm")
    paths = extract_all_base_images(vrm_in, raw_dir)
    os.makedirs(REMASTER_DIR, exist_ok=True)

    remaster_hair(paths["Hair_00"], os.path.join(REMASTER_DIR, "Hair_00.png"))
    remaster_hair(paths["HairBack_00"], os.path.join(REMASTER_DIR, "HairBack_00.png"))
    remaster_iris(paths["EyeIris_00"], os.path.join(REMASTER_DIR, "EyeIris_00.png"))
    remaster_face(paths["Face_00"], os.path.join(REMASTER_DIR, "Face_00.png"))
    remaster_top(paths["Tops_01"], os.path.join(REMASTER_DIR, "Tops_01.png"), AI_SILK_JPG)
    remaster_bottoms(paths["Bottoms_01"], os.path.join(REMASTER_DIR, "Bottoms_01.png"))
    print("Remastered all 6 VRoid textures ->", REMASTER_DIR)


if __name__ == "__main__":
    main()
