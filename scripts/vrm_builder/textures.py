"""
High-resolution procedural & AI-composite anime texture generator for VRM 1.0 character
'Hoshimiya Aria (星宮亞莉亞)'.
Outputs crisp PNG byte buffers ready to embed directly into a binary glTF 2.0 (.vrm) file.
"""

from __future__ import annotations
import io
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter


def _to_png_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def make_iris_texture(size: int = 512) -> bytes:
    """
    512x512 RGBA Jewel Anime Iris Texture:
    - Deep indigo-violet limbal outer ring
    - Rich upper-amethyst to lower-aquamarine anime gradient
    - Crystalline radial iris fibers & golden starlight flecks
    - Deep velvet pupil with soft sakura inner glow
    - Crisp multi-layered catchlights & 4-point starlight highlight
    """
    ss = size * 2  # 2x supersampling for silky anti-aliasing
    yy, xx = np.mgrid[0:ss, 0:ss].astype(np.float32)
    cx, cy = ss * 0.5, ss * 0.5
    nx = (xx - cx) / (ss * 0.46)
    ny = (yy - cy) / (ss * 0.46)
    r = np.sqrt(nx * nx + ny * ny)
    angle = np.arctan2(ny, nx)

    rgba = np.zeros((ss, ss, 4), dtype=np.float32)

    # Smooth circular alpha mask
    alpha = np.clip((1.0 - r) * 38.0, 0.0, 1.0)

    # Vertical anime color gradient (ny=-1 is top of eye, ny=+1 is bottom)
    v_grad = np.clip((ny + 0.85) / 1.75, 0.0, 1.0)

    # Top deep royal purple -> Mid vibrant violet-pink -> Bottom glowing cyan-aqua
    top_col = np.array([42.0, 20.0, 96.0], dtype=np.float32)
    mid_col = np.array([158.0, 62.0, 228.0], dtype=np.float32)
    low_col = np.array([72.0, 222.0, 255.0], dtype=np.float32)

    col = np.where(
        v_grad[..., None] < 0.52,
        top_col + (mid_col - top_col) * (v_grad[..., None] / 0.52),
        mid_col + (low_col - mid_col) * ((v_grad[..., None] - 0.52) / 0.48),
    )

    # Radial crystalline iris fibers
    fibers = (
        0.5
        + 0.25 * np.sin(angle * 36.0 + np.sin(r * 10.0) * 1.5)
        + 0.25 * np.cos(angle * 20.0 - r * 6.0)
    )
    fiber_mask = np.clip((r - 0.28) / 0.22, 0.0, 1.0) * np.clip((0.90 - r) / 0.16, 0.0, 1.0)
    col += fiber_mask[..., None] * (fibers[..., None] - 0.45) * np.array([55.0, 65.0, 85.0])

    # Glowing lower aqua crescent ring (anime jewel bounce light)
    crescent = (
        np.exp(-(((r - 0.66) / 0.11) ** 2))
        * np.clip((ny - 0.05) / 0.55, 0.0, 1.0)
    )
    col += crescent[..., None] * np.array([110.0, 145.0, 130.0])

    # Dark limbal outer ring & upper eyelid cast shadow
    limbal = np.clip((r - 0.80) / 0.18, 0.0, 1.0)
    limbal_col = np.array([24.0, 11.0, 48.0], dtype=np.float32)
    col = col * (1.0 - limbal[..., None] * 0.86) + limbal_col * (limbal[..., None] * 0.86)

    upper_shadow = np.clip((-ny - 0.18) / 0.72, 0.0, 1.0) * 0.58
    col = col * (1.0 - upper_shadow[..., None]) + np.array([18.0, 10.0, 42.0]) * upper_shadow[..., None]

    # Velvet center pupil with sakura-pink rim aura
    pupil_r = np.sqrt((nx * 1.08) ** 2 + ((ny + 0.02) * 0.95) ** 2)
    pupil_aura = np.exp(-(((pupil_r - 0.34) / 0.08) ** 2))
    col += pupil_aura[..., None] * np.array([95.0, 35.0, 90.0])

    pupil_mask = np.clip((0.33 - pupil_r) * 26.0, 0.0, 1.0)
    pupil_col = np.array([22.0, 10.0, 44.0], dtype=np.float32) + np.clip(ny + 0.3, 0, 1)[..., None] * np.array([38.0, 16.0, 58.0])
    col = col * (1.0 - pupil_mask[..., None]) + pupil_col * pupil_mask[..., None]

    rgba[..., :3] = np.clip(col, 0.0, 255.0)
    rgba[..., 3] = alpha * 255.0

    img = Image.fromarray(rgba.astype(np.uint8), mode="RGBA")
    draw = ImageDraw.Draw(img)

    # 1. Primary large soft oval catchlight (upper-left)
    hx1, hy1 = int(ss * 0.34), int(ss * 0.32)
    rx1, ry1 = int(ss * 0.105), int(ss * 0.082)
    draw.ellipse([hx1 - rx1, hy1 - ry1, hx1 + rx1, hy1 + ry1], fill=(255, 255, 255, 248))

    # 2. Secondary lower-right dewdrop catchlight
    hx2, hy2 = int(ss * 0.66), int(ss * 0.67)
    r2 = int(ss * 0.042)
    draw.ellipse([hx2 - r2, hy2 - r2, hx2 + r2, hy2 + r2], fill=(255, 255, 255, 235))

    # 3. Four-point golden/white starlight sparkle (upper-right)
    sx, sy = int(ss * 0.67), int(ss * 0.34)
    sr_long, sr_short = int(ss * 0.075), int(ss * 0.019)
    star_pts = [
        (sx, sy - sr_long),
        (sx + sr_short, sy - sr_short),
        (sx + sr_long, sy),
        (sx + sr_short, sy + sr_short),
        (sx, sy + sr_long),
        (sx - sr_short, sy + sr_short),
        (sx - sr_long, sy),
        (sx - sr_short, sy - sr_short),
    ]
    draw.polygon(star_pts, fill=(255, 252, 240, 245))

    # 4. Tiny sakura heart/sparkle dots along lower arc
    for deg, dist_f, rad_f, c in [
        (25, 0.56, 0.018, (255, 230, 170, 215)),
        (145, 0.58, 0.016, (255, 195, 235, 215)),
        (75, 0.62, 0.014, (220, 250, 255, 220)),
    ]:
        ang = math.radians(deg)
        px = int(cx + math.cos(ang) * (ss * 0.46 * dist_f))
        py = int(cy + math.sin(ang) * (ss * 0.46 * dist_f))
        pr = max(3, int(ss * rad_f))
        draw.ellipse([px - pr, py - pr, px + pr, py + pr], fill=c)

    img = img.resize((size, size), Image.Resampling.LANCZOS)
    return _to_png_bytes(img)


def make_face_skin_texture(size: int = 1024) -> bytes:
    """
    1024x1024 Anime Porcelain Skin & Makeup UV Texture:
    UV mapping convention of our sculpted head mesh:
      u = 0.5 + theta / (2 * pi)  (so u=0.5 is center front +Z, u>0.5 is +X left cheek, u<0.5 is -X right cheek)
      v = phi / pi                (so v=0 is crown, v=0.5 is eye equator, v=1.0 is chin/under-chin)
    Includes soft airbrushed sakura cheek blush, cute anime blush slashes, subtle nose glow,
    and a delicate closed-mouth anime lip tint at rest.
    """
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xx / float(size)
    v = yy / float(size)

    # Warm porcelain-peach anime skin base (#FFF1EC)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    rgb[..., 0] = 255.0
    rgb[..., 1] = 240.0
    rgb[..., 2] = 233.0

    # Subtle warm rosy gradient toward cheeks & lower face
    cheek_l = np.exp(-(((u - 0.585) / 0.048) ** 2 + ((v - 0.595) / 0.042) ** 2))
    cheek_r = np.exp(-(((u - 0.415) / 0.048) ** 2 + ((v - 0.595) / 0.042) ** 2))
    blush = np.clip(cheek_l + cheek_r, 0.0, 1.0) * 0.68

    blush_col = np.array([255.0, 152.0, 172.0], dtype=np.float32)
    rgb = rgb * (1.0 - blush[..., None]) + blush_col * blush[..., None]

    # Soft peach eyeshadow warmth above eye sockets (u ~ 0.43 / 0.57, v ~ 0.50)
    lid_l = np.exp(-(((u - 0.568) / 0.040) ** 2 + ((v - 0.505) / 0.025) ** 2))
    lid_r = np.exp(-(((u - 0.432) / 0.040) ** 2 + ((v - 0.505) / 0.025) ** 2))
    lid_tint = np.clip(lid_l + lid_r, 0.0, 1.0) * 0.25
    rgb = rgb * (1.0 - lid_tint[..., None]) + np.array([244.0, 182.0, 186.0]) * lid_tint[..., None]

    # Dainty rosy nose tip warmth (u=0.5, v=0.615)
    nose_blush = np.exp(-(((u - 0.50) / 0.016) ** 2 + ((v - 0.615) / 0.016) ** 2)) * 0.30
    rgb = rgb * (1.0 - nose_blush[..., None]) + np.array([252.0, 175.0, 178.0]) * nose_blush[..., None]

    # Delicate glossy sakura lip blush around (u=0.5, v=0.708)
    lip_glow = np.exp(-(((u - 0.50) / 0.026) ** 2 + ((v - 0.708) / 0.015) ** 2)) * 0.45
    rgb = rgb * (1.0 - lip_glow[..., None]) + np.array([250.0, 138.0, 160.0]) * lip_glow[..., None]

    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)

    # Crisp dainty anime closed-mouth smile curve (subtle warm plum-rose line at u=0.5, v=0.708)
    mx = size * 0.5
    my = size * 0.708
    mw = size * 0.022
    pts = []
    for i in range(25):
        t = (i / 24.0) * 2.0 - 1.0  # -1 .. +1
        px = mx + t * mw
        # Gentle cute upward smile curve at corners + subtle 'w' cat-lip dip
        py = my + (0.0028 * size) * (1.0 - t * t) - (0.0010 * size) * math.cos(t * math.pi)
        pts.append((px, py))
    draw.line(pts, fill=(178, 86, 108), width=max(2, size // 360))

    # Tiny anime diagonal blush lines '///' on both cheeks
    for side_u in (0.415, 0.585):
        for k in (-1, 0, 1):
            bx = (side_u + k * 0.011) * size
            by = 0.596 * size
            draw.line(
                [(bx - 3, by + 5), (bx + 3, by - 5)],
                fill=(248, 128, 156),
                width=max(2, size // 420),
            )

    img = img.filter(ImageFilter.GaussianBlur(radius=0.6))
    return _to_png_bytes(img)


def make_body_skin_texture(size: int = 256) -> bytes:
    """Uniform warm porcelain anime body skin texture matching face complexion."""
    img = Image.new("RGB", (size, size), (255, 240, 233))
    return _to_png_bytes(img)


def make_hair_texture(size: int = 512) -> bytes:
    """
    512x512 Silky Sakura-Lavender to Twilight-Amethyst Hair Texture:
    u = across strand, v = 0 (crown/root) -> 1 (hair tip).
    Features individual strand sheen streaks and an anime 'Angel Ring' (天使の輪) highlight band.
    """
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xx / float(size)
    v = yy / float(size)

    # Root silvery-lilac -> Mid pastel sakura-violet -> Tip rich amethyst-rose
    c_root = np.array([236.0, 214.0, 255.0], dtype=np.float32)
    c_mid = np.array([206.0, 154.0, 250.0], dtype=np.float32)
    c_tip = np.array([154.0, 82.0, 224.0], dtype=np.float32)

    col = np.where(
        v[..., None] < 0.55,
        c_root + (c_mid - c_root) * (v[..., None] / 0.55),
        c_mid + (c_tip - c_mid) * ((v[..., None] - 0.55) / 0.45),
    )

    # Fine vertical hair fiber sheen streaks along u
    streaks = (
        0.5
        + 0.28 * np.sin(u * math.pi * 28.0)
        + 0.22 * np.sin(u * math.pi * 64.0 + 1.1)
    )
    col += (streaks[..., None] - 0.5) * np.array([22.0, 18.0, 28.0])

    # Anime Angel-Ring specular highlight band around v ~ 0.28 with wavy strand shimmer
    wave_v = 0.28 + 0.018 * np.sin(u * math.pi * 16.0)
    angel_ring = np.exp(-(((v - wave_v) / 0.042) ** 2)) * (0.55 + 0.45 * streaks)
    col += angel_ring[..., None] * np.array([62.0, 56.0, 68.0])

    # Warm sakura-pink tip glow at bottom 25% of strands
    tip_glow = np.clip((v - 0.72) / 0.28, 0.0, 1.0) * 0.45
    col = col * (1.0 - tip_glow[..., None]) + np.array([242.0, 118.0, 198.0]) * tip_glow[..., None]

    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), mode="RGB")
    return _to_png_bytes(img)


def make_outfit_texture(ai_jpg_path: str | None, size: int = 512) -> bytes:
    """
    Loads the AI-generated starry constellation silk texture (Nano Banana) if present,
    polishing saturation and golden starlight contrast; falls back to procedural starry silk.
    """
    if ai_jpg_path and os.path.exists(ai_jpg_path):
        img = Image.open(ai_jpg_path).convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
        img = ImageEnhance.Color(img).enhance(1.15)
        img = ImageEnhance.Contrast(img).enhance(1.08)
        return _to_png_bytes(img)

    # Fallback procedural twilight starry silk
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    v = yy / float(size)
    top = np.array([26.0, 20.0, 74.0], dtype=np.float32)
    bot = np.array([136.0, 44.0, 164.0], dtype=np.float32)
    col = top + (bot - top) * v[..., None]
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), mode="RGB")
    return _to_png_bytes(img)


def make_stocking_texture(w: int = 256, h: int = 512) -> bytes:
    """
    Velvety deep plum-indigo thigh-high stocking with golden lace & star garter trim at top (v near 0).
    """
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / float(w)
    v = yy / float(h)

    # Sheer skin show-through in mid-thigh fading to rich dark indigo-plum
    sheer = np.exp(-(((v - 0.35) / 0.25) ** 2)) * 0.24
    base = np.array([34.0, 22.0, 58.0], dtype=np.float32)
    skin_peek = np.array([115.0, 76.0, 96.0], dtype=np.float32)
    col = base * (1.0 - sheer[..., None]) + skin_peek * sheer[..., None]

    # Golden lace cuff band at v in [0.02, 0.08]
    lace_band = (v >= 0.025) & (v <= 0.068)
    scallop = 0.068 + 0.014 * np.abs(np.sin(u * math.pi * 16.0))
    lace_edge = (v > 0.068) & (v <= scallop)
    gold = np.array([246.0, 204.0, 108.0], dtype=np.float32)
    trim_dark = np.array([22.0, 14.0, 40.0], dtype=np.float32)

    col = np.where((v < 0.025)[..., None], trim_dark, col)
    col = np.where(lace_band[..., None], gold, col)
    col = np.where(lace_edge[..., None], gold * 0.88, col)

    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), mode="RGB")
    return _to_png_bytes(img)
