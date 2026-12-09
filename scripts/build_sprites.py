#!/usr/bin/env python3
"""
Extrae y limpia los sprite sheets de sprite/ hacia PNGs transparentes uniformes
bajo images/sprites/ y genera js/sprite-data.js con las secuencias de animacion.
"""
from collections import deque
from pathlib import Path
import json
import cv2
import numpy as np
from PIL import Image, ImageSequence

ROOT = Path(__file__).resolve().parents[1]
SPRITE_DIR = ROOT / "sprite"
OUT_IMG_DIR = ROOT / "images" / "sprites"
OUT_JS = ROOT / "js" / "sprite-data.js"


def flood_bg_mask(rgb: np.ndarray, is_bg_fn) -> np.ndarray:
    """Devuelve mascara booleana de pixeles de fondo conectados a los bordes."""
    h, w, _ = rgb.shape
    bg = np.zeros((h, w), dtype=bool)
    visited = np.zeros((h, w), dtype=bool)
    q = deque()

    def try_push(y: int, x: int):
        if not visited[y, x] and is_bg_fn(rgb[y, x]):
            visited[y, x] = True
            bg[y, x] = True
            q.append((y, x))

    for x in range(w):
        try_push(0, x)
        try_push(h - 1, x)
    for y in range(h):
        try_push(y, 0)
        try_push(y, w - 1)

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                visited[ny, nx] = True
                if is_bg_fn(rgb[ny, nx]):
                    bg[ny, nx] = True
                    q.append((ny, nx))
    return bg


def remove_tiny_components(rgba: np.ndarray, min_area: int = 12) -> np.ndarray:
    """Elimina motas aisladas pequeñas que no forman parte del sprite principal."""
    fg = (rgba[..., 3] > 20).astype(np.uint8)
    num, labels, stats, _ = cv2.connectedComponentsWithStats(fg)
    if num <= 2:
        return rgba
    out = rgba.copy()
    areas = stats[1:, cv2.CC_STAT_AREA]
    max_area = int(areas.max()) if len(areas) else 0
    for i in range(1, num):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if area < min_area and max_area > min_area * 3:
            out[labels == i, 3] = 0
    return out


def clean_white_jpg_crop(
    crop_rgb: np.ndarray, bg_thresh: int = 224, strip_tiny: bool = True
) -> Image.Image:
    """Convierte fondo blanco/marca-de-agua JPEG a transparente preservando interior."""
    h, w, _ = crop_rgb.shape
    padded = np.full((h + 2, w + 2, 3), 255, dtype=np.uint8)
    padded[1:-1, 1:-1] = crop_rgb

    def is_bg(px):
        r, g, b = int(px[0]), int(px[1]), int(px[2])
        mx = max(r, g, b)
        mn = min(r, g, b)
        return mn >= bg_thresh or (
            mn >= 205 and (mx - mn) <= 14 and (r + g + b) / 3 >= 214
        )

    bg_pad = flood_bg_mask(padded, is_bg)
    bg = bg_pad[1:-1, 1:-1]

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[..., :3] = crop_rgb
    rgba[..., 3] = np.where(bg, 0, 255)

    ys, xs = np.where(~bg)
    for y, x in zip(ys, xs):
        touches_bg = False
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if ny < 0 or ny >= h or nx < 0 or nx >= w or bg[ny, nx]:
                touches_bg = True
                break
        if touches_bg:
            r, g, b = (
                int(crop_rgb[y, x, 0]),
                int(crop_rgb[y, x, 1]),
                int(crop_rgb[y, x, 2]),
            )
            lum = (r + g + b) / 3.0
            sat = max(r, g, b) - min(r, g, b)
            if lum > 205 and sat < 18:
                rgba[y, x, 3] = 0
            elif lum > 175 and sat < 18:
                rgba[y, x, 3] = 140

    if strip_tiny:
        rgba = remove_tiny_components(rgba, min_area=14)
    return Image.fromarray(rgba, mode="RGBA")


def crop_tight_and_place(
    rgba_img: Image.Image, cell_w: int, cell_h: int, align: str = "bottom"
) -> Image.Image:
    """Recorta por alpha > 0 y centra en una celda uniforme."""
    arr = np.array(rgba_img)
    ys, xs = np.where(arr[..., 3] > 20)
    out = Image.new("RGBA", (cell_w, cell_h), (0, 0, 0, 0))
    if len(ys) == 0:
        return out
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    sub = rgba_img.crop((x0, y0, x1, y1))

    sw, sh = sub.size
    scale = min(1.0, (cell_w - 2) / max(1, sw), (cell_h - 2) / max(1, sh))
    if scale < 1.0:
        nw = max(1, int(round(sw * scale)))
        nh = max(1, int(round(sh * scale)))
        sub = sub.resize((nw, nh), Image.Resampling.LANCZOS)
        sw, sh = sub.size

    dx = (cell_w - sw) // 2
    if align == "bottom":
        dy = cell_h - sh - 1
    else:
        dy = (cell_h - sh) // 2
    out.paste(sub, (dx, max(0, dy)), sub)
    return out


def build_sailor_venus():
    src = np.array(
        Image.open(SPRITE_DIR / "1e26952117c28abace081173f99aefb9.jpg").convert("RGB")
    )

    portrait_crop = clean_white_jpg_crop(
        src[2:78, 0:64], bg_thresh=228, strip_tiny=True
    )
    portrait_crop.save(OUT_IMG_DIR / "venus_portrait.png")

    def cell(col: int, row_y0: int, row_y1: int, x_off: int = 0):
        x0 = max(0, col * 40 + x_off)
        x1 = min(src.shape[1], (col + 1) * 40 + x_off)
        return clean_white_jpg_crop(
            src[row_y0:row_y1, x0:x1], bg_thresh=225, strip_tiny=True
        )

    frames_spec = {
        "idle_down": [cell(2, 0, 41)],
        "walk_down": [cell(3, 0, 41), cell(4, 0, 41), cell(5, 0, 41), cell(4, 0, 41)],
        "idle_left": [cell(2, 41, 82)],
        "walk_left": [
            cell(3, 41, 82),
            cell(4, 41, 82),
            cell(5, 41, 82),
            cell(6, 41, 82),
        ],
        "idle_up": [cell(1, 82, 123)],
        "walk_up": [
            cell(2, 82, 123),
            cell(3, 82, 123),
            cell(4, 82, 123),
            cell(3, 82, 123),
        ],
        "jump": [cell(8, 164, 205), cell(6, 205, 246)],
        "cheer": [cell(7, 164, 205), cell(8, 246, 287), cell(9, 246, 287, x_off=-1)],
        "rest": [cell(9, 164, 205)],
        "swim_down": [cell(7, 287, 328), cell(10, 287, 328)],
        "swim_side": [cell(6, 287, 328), cell(8, 287, 328)],
        "swim_up": [cell(9, 287, 328), cell(10, 246, 287)],
    }

    cell_w, cell_h = 44, 46
    ordered = []
    anims = {}
    for name, imgs in frames_spec.items():
        idxs = []
        for im in imgs:
            idxs.append(len(ordered))
            ordered.append(crop_tight_and_place(im, cell_w, cell_h, align="bottom"))
        anims[name] = idxs

    atlas = Image.new("RGBA", (cell_w * len(ordered), cell_h), (0, 0, 0, 0))
    for i, im in enumerate(ordered):
        atlas.paste(im, (i * cell_w, 0), im)
    atlas.save(OUT_IMG_DIR / "sailor_venus.png")

    return {
        "src": "images/sprites/sailor_venus.png",
        "portrait": "images/sprites/venus_portrait.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(ordered),
        "anims": anims,
    }


def build_mew():
    src = np.array(
        Image.open(
            SPRITE_DIR
            / "DS _ DSi - Pokemon Mystery Dungeon_ Explorers of Sky - Pokemon (1st Gen.) - Mew.png"
        ).convert("RGB")
    )
    bg_color = src[0, 0].astype(int)
    bg = np.abs(src.astype(int) - bg_color).max(axis=-1) <= 10
    rgba_full = np.zeros((src.shape[0], src.shape[1], 4), dtype=np.uint8)
    rgba_full[..., :3] = src
    rgba_full[..., 3] = np.where(bg, 0, 255)
    full_img = Image.fromarray(rgba_full, mode="RGBA")

    def box(x0: int, y0: int, x1: int, y1: int):
        return full_img.crop((x0, y0, x1 + 1, y1 + 1))

    frames_spec = {
        "float_down": [
            box(67, 0, 79, 30),
            box(81, 0, 92, 30),
            box(0, 112, 18, 138),
            box(20, 112, 38, 138),
        ],
        "float_side": [box(0, 60, 31, 83), box(33, 60, 64, 83)],
        "float_up": [box(36, 0, 49, 30), box(51, 0, 64, 30)],
        "happy": [
            box(0, 140, 23, 170),
            box(25, 140, 56, 170),
            box(58, 140, 89, 170),
            box(91, 140, 113, 170),
            box(121, 140, 142, 170),
        ],
        "spin": [
            box(0, 172, 20, 198),
            box(22, 172, 41, 198),
            box(43, 172, 60, 198),
            box(62, 172, 79, 198),
            box(81, 172, 100, 198),
            box(102, 172, 121, 198),
            box(123, 172, 142, 198),
            box(144, 172, 162, 198),
        ],
    }

    cell_w, cell_h = 36, 36
    ordered = []
    anims = {}
    for name, imgs in frames_spec.items():
        idxs = []
        for im in imgs:
            idxs.append(len(ordered))
            ordered.append(crop_tight_and_place(im, cell_w, cell_h, align="center"))
        anims[name] = idxs

    atlas = Image.new("RGBA", (cell_w * len(ordered), cell_h), (0, 0, 0, 0))
    for i, im in enumerate(ordered):
        atlas.paste(im, (i * cell_w, 0), im)
    atlas.save(OUT_IMG_DIR / "mew.png")

    return {
        "src": "images/sprites/mew.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(ordered),
        "anims": anims,
    }


def build_puppy():
    src = np.array(
        Image.open(
            SPRITE_DIR / "1000_F_2200997146_Ek0cYDx7Ki46oGxh1GlGPo4WiKLVptIi.jpg"
        ).convert("RGB")
    )

    src[0:36, 0:74] = 255
    src[142:169, 15:136] = 255
    src[276:304, 15:140] = 255
    src[412:440, 15:132] = 255
    src[412:442, 505:630] = 255
    src[305:555, 0:38] = 255

    def box(x0: int, y0: int, x1: int, y1: int):
        cleaned = clean_white_jpg_crop(
            src[y0:y1, x0:x1], bg_thresh=216, strip_tiny=False
        )
        nw = max(1, int(round(cleaned.width * 0.45)))
        nh = max(1, int(round(cleaned.height * 0.45)))
        return cleaned.resize((nw, nh), Image.Resampling.LANCZOS)

    frames_spec = {
        "idle": [
            box(76, 22, 232, 140),
            box(304, 22, 462, 140),
            box(532, 22, 692, 140),
            box(768, 22, 926, 140),
        ],
        "walk": [
            box(78, 152, 234, 274),
            box(304, 152, 468, 274),
            box(532, 152, 698, 274),
            box(768, 152, 934, 274),
        ],
        "run": [
            box(56, 284, 238, 408),
            box(288, 284, 470, 408),
            box(522, 284, 704, 408),
            box(762, 284, 944, 408),
        ],
        "bark": [
            box(64, 420, 224, 550),
            box(288, 420, 458, 550),
        ],
        "sleep": [
            box(546, 456, 710, 548),
            box(784, 456, 948, 548),
        ],
    }

    cell_w, cell_h = 84, 62
    ordered = []
    anims = {}
    for name, imgs in frames_spec.items():
        idxs = []
        for im in imgs:
            idxs.append(len(ordered))
            ordered.append(crop_tight_and_place(im, cell_w, cell_h, align="bottom"))
        anims[name] = idxs

    atlas = Image.new("RGBA", (cell_w * len(ordered), cell_h), (0, 0, 0, 0))
    for i, im in enumerate(ordered):
        atlas.paste(im, (i * cell_w, 0), im)
    atlas.save(OUT_IMG_DIR / "puppy.png")

    return {
        "src": "images/sprites/puppy.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(ordered),
        "anims": anims,
    }


def build_sakura_tree():
    """Convierte el GIF animado de cerezo (17 cuadros) a tira PNG transparente sin 'NEW'."""
    gif = Image.open(
        SPRITE_DIR / "improved-my-games-cherry-trees-after-3-years-v0-xa98br0pytvh1.gif"
    )
    raw_frames = [np.array(f.convert("RGB")) for f in ImageSequence.Iterator(gif)]
    bg_color = raw_frames[0][0, 0].astype(int)  # ~RGB(66, 66, 66)

    def is_gray_bg(px):
        return int(np.abs(px.astype(int) - bg_color).max()) <= 10

    # Recorte fijo alineado por el tronco en los 17 frames (x=25..398, y=0..260)
    x0, y0, x1, y1 = 25, 0, 398, 260
    scale = 0.56
    cell_w = int(round((x1 - x0) * scale))
    cell_h = int(round((y1 - y0) * scale))

    atlas = Image.new("RGBA", (cell_w * len(raw_frames), cell_h), (0, 0, 0, 0))
    for idx, rgb in enumerate(raw_frames):
        # Borrar etiqueta blanca "NEW" (x < 115, y >= 195) rellenando con el fondo gris
        clean_rgb = rgb.copy()
        clean_rgb[195:, :115] = bg_color
        bg_mask = flood_bg_mask(clean_rgb, is_gray_bg) | (
            np.abs(clean_rgb.astype(int) - bg_color).max(axis=-1) <= 3
        )

        rgba = np.zeros((clean_rgb.shape[0], clean_rgb.shape[1], 4), dtype=np.uint8)
        rgba[..., :3] = clean_rgb
        rgba[..., 3] = np.where(bg_mask, 0, 255)

        cropped = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA").resize(
            (cell_w, cell_h), Image.Resampling.NEAREST
        )
        atlas.paste(cropped, (idx * cell_w, 0), cropped)

    atlas.save(OUT_IMG_DIR / "sakura_tree.png")
    return {
        "src": "images/sprites/sakura_tree.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(raw_frames),
        "anims": {"sway": list(range(len(raw_frames)))},
    }


def draw_pixel_sign(word: str) -> Image.Image:
    """Dibuja un letrero de madera pixel-art con el texto indicado haciendo juego con la casita."""
    FONT_3X5 = {
        "C": ["111", "100", "100", "100", "111"],
        "A": ["010", "101", "111", "101", "101"],
        "R": ["110", "101", "110", "101", "101"],
        "M": ["101", "111", "101", "101", "101"],
        "E": ["111", "100", "110", "100", "111"],
        "L": ["100", "100", "100", "100", "111"],
        "O": ["111", "101", "101", "101", "111"],
        "I": ["111", "010", "010", "010", "111"],
        "T": ["111", "010", "010", "010", "010"],
    }
    px = 2
    text_w = len(word) * 4 - 1
    board_w = text_w + 6
    board_h = 11
    post_h = 7

    img_w = board_w * px
    img_h = (board_h + post_h) * px
    grid = np.zeros((board_h + post_h, board_w, 4), dtype=np.uint8)

    INK = (16, 12, 10, 255)
    WOOD_DARK = (112, 78, 52, 255)
    WOOD_MID = (158, 114, 78, 255)
    WOOD_LIGHT = (188, 144, 102, 255)
    TEXT_CREAM = (246, 240, 228, 255)
    TEXT_SHAD = (84, 54, 34, 255)

    cx = board_w // 2
    for y in range(board_h - 1, board_h + post_h):
        grid[y, cx - 2] = INK
        grid[y, cx - 1] = WOOD_MID
        grid[y, cx] = WOOD_LIGHT
        grid[y, cx + 1] = WOOD_DARK
        grid[y, cx + 2] = INK
    grid[board_h + post_h - 1, cx - 1 : cx + 2] = INK

    for y in range(board_h):
        for x in range(board_w):
            if y in (0, board_h - 1) or x in (0, board_w - 1):
                grid[y, x] = INK
            elif y in (1, board_h - 2):
                grid[y, x] = WOOD_LIGHT if y == 1 else WOOD_DARK
            else:
                grid[y, x] = WOOD_MID if (y % 3 != 0) else WOOD_DARK

    ox = 3
    oy = 3
    for i, ch in enumerate(word):
        glyph = FONT_3X5[ch]
        gx = ox + i * 4
        for r in range(5):
            for c in range(3):
                if glyph[r][c] == "1":
                    if oy + r + 1 < board_h - 1 and gx + c + 1 < board_w - 1:
                        grid[oy + r + 1, gx + c + 1] = TEXT_SHAD
                    grid[oy + r, gx + c] = TEXT_CREAM

    small = Image.fromarray(grid, mode="RGBA")
    return small.resize((img_w, img_h), Image.Resampling.NEAREST)


def build_doghouse(word: str, out_name: str, sky_roof: bool = False):
    """Extrae la casita pixel-art limpia (opcionalmente tejado celeste) y letrero."""
    src = np.array(
        Image.open(
            SPRITE_DIR
            / "pixel-art-dog-house-building-for-8bit-game-on-white-background-vector.jpg"
        ).convert("RGB")
    )
    house_rgba = clean_white_jpg_crop(src[20:960, 335:1520], bg_thresh=228, strip_tiny=True)
    if sky_roof:
        arr = np.array(house_rgba)
        rgb = arr[..., :3].astype(int)
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        roof = (arr[..., 3] > 0) & (r > 70) & (r > g * 1.72) & (r > b * 1.72)
        arr[roof, 0] = np.clip(g[roof] * 0.78 + 18, 0, 255).astype(np.uint8)
        arr[roof, 1] = np.clip(r[roof] * 0.95 + 32, 0, 255).astype(np.uint8)
        arr[roof, 2] = np.clip(r[roof] * 1.35 + 48, 0, 255).astype(np.uint8)
        house_rgba = Image.fromarray(arr, mode="RGBA")

    hw, hh = 132, 105
    house_small = house_rgba.resize((hw, hh), Image.Resampling.NEAREST)

    sign_img = draw_pixel_sign(word)
    gap = 6
    total_w = sign_img.width + gap + hw
    total_h = max(hh, sign_img.height + 12)

    out = Image.new("RGBA", (total_w, total_h), (0, 0, 0, 0))
    out.paste(sign_img, (0, total_h - sign_img.height - 6), sign_img)
    out.paste(house_small, (sign_img.width + gap, total_h - hh), house_small)
    out.save(OUT_IMG_DIR / out_name)

    return {
        "src": f"images/sprites/{out_name}",
        "width": total_w,
        "height": total_h,
    }


def build_cielo():
    """Extrae las 8 animaciones GIF de Cielo ('gorda') a una tira transparente."""
    gif_specs = [
        ("idle1", "gH3wjQ.gif"),
        ("idle2", "Kk3Xef.gif"),
        ("walk", "fns51B.gif"),
        ("run", "5ytrfx.gif"),
        ("sit", "zmAu+z.gif"),
        ("jump", "ComTUs.gif"),
        ("sniff", "0SEvS6.gif"),
        ("sniff_walk", "CCrAwA.gif"),
    ]
    cell_w, cell_h = 64, 42
    ordered = []
    anims = {}

    for anim_name, fname in gif_specs:
        gif = Image.open(OUT_IMG_DIR / fname)
        raw_frames = []
        for f in ImageSequence.Iterator(gif):
            fr = np.array(f.convert("RGBA"))
            # Si el GIF usa indice transparente/disposal, rellenar con gris de fondo antes del flood-fill
            rgb = fr[..., :3].copy()
            rgb[fr[..., 3] < 128] = fr[0, 0, :3]
            raw_frames.append(rgb)
        bg_color = raw_frames[0][0, 0].astype(int)

        def is_gray(px):
            return int(np.abs(px.astype(int) - bg_color).max()) <= 12

        idxs = []
        for rgb in raw_frames:
            # Recortar y < 196 para omitir el texto inferior (IDLE, RUN, SNIFF, etc.)
            top = rgb[:196]
            bg_mask = flood_bg_mask(top, is_gray)
            rgba = np.zeros((top.shape[0], top.shape[1], 4), dtype=np.uint8)
            rgba[..., :3] = top
            rgba[..., 3] = np.where(bg_mask, 0, 255)
            im = Image.fromarray(rgba, mode="RGBA")
            nw = max(1, int(round(im.width * 0.28)))
            nh = max(1, int(round(im.height * 0.28)))
            im = im.resize((nw, nh), Image.Resampling.NEAREST)
            idxs.append(len(ordered))
            ordered.append(crop_tight_and_place(im, cell_w, cell_h, align="bottom"))
        anims[anim_name] = idxs

    atlas = Image.new("RGBA", (cell_w * len(ordered), cell_h), (0, 0, 0, 0))
    for i, im in enumerate(ordered):
        atlas.paste(im, (i * cell_w, 0), im)
    atlas.save(OUT_IMG_DIR / "cielo.png")

    return {
        "src": "images/sprites/cielo.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(ordered),
        "anims": anims,
    }


def build_water_assets():
    """Extrae cuadros animados de agua y splash de los GIFs en images/sprites/."""
    # 1. Textura animada de agua de Fishing-and-Gathering-Pixel-Art-RPG-Icons.gif (12 cuadros)
    f_gif = Image.open(OUT_IMG_DIR / "Fishing-and-Gathering-Pixel-Art-RPG-Icons.gif")
    f_frames = [np.array(f.convert("RGB")) for f in ImageSequence.Iterator(f_gif)]
    w_cell, h_cell = 130, 80
    water_atlas = Image.new("RGB", (w_cell * len(f_frames), h_cell))
    base_blue = np.array([62, 117, 160], dtype=np.uint8)
    for i, rgb in enumerate(f_frames):
        patch = rgb[60:220, 150:410].copy()
        # Quitar pequenos flotadores, ramas o pez purpura para dejar solo ondas limpias de agua
        r, g, b = patch[..., 0].astype(int), patch[..., 1].astype(int), patch[..., 2].astype(int)
        non_water = (b <= r + 14) | ((r > 95) & (b - g > 35))
        patch[non_water] = base_blue
        tile = Image.fromarray(patch, mode="RGB").resize(
            (w_cell, h_cell), Image.Resampling.NEAREST
        )
        water_atlas.paste(tile, (i * w_cell, 0))
    water_atlas.save(OUT_IMG_DIR / "water_ripples.png")

    # 2. Splash animado de f0a30aff5df8550fe78664c46efc7ed3.gif (10 cuadros representativos)
    sp_gif = Image.open(OUT_IMG_DIR / "f0a30aff5df8550fe78664c46efc7ed3.gif")
    sp_frames = [np.array(f.convert("RGB")) for f in ImageSequence.Iterator(sp_gif)]
    sample_indices = list(range(4, min(54, len(sp_frames)), 5))[:10]
    sw, sh = 88, 56
    splash_atlas = Image.new("RGBA", (sw * len(sample_indices), sh), (0, 0, 0, 0))

    for idx, fi in enumerate(sample_indices):
        crop = sp_frames[fi][180:910, 320:1580]
        is_dark = crop.max(axis=-1) < 42
        rgba = np.zeros((crop.shape[0], crop.shape[1], 4), dtype=np.uint8)
        rgba[..., :3] = crop
        rgba[..., 3] = np.where(is_dark, 0, 255)
        im = Image.fromarray(rgba, mode="RGBA").resize((sw, sh), Image.Resampling.LANCZOS)
        splash_atlas.paste(im, (idx * sw, 0), im)
    splash_atlas.save(OUT_IMG_DIR / "water_splash.png")

    return {
        "ripples": {
            "src": "images/sprites/water_ripples.png",
            "cellW": w_cell,
            "cellH": h_cell,
            "frames": len(f_frames),
        },
        "splash": {
            "src": "images/sprites/water_splash.png",
            "cellW": sw,
            "cellH": sh,
            "frames": len(sample_indices),
        },
    }


def clean_sakura_crop(crop_rgb: np.ndarray) -> Image.Image:
    """Limpia fondo blanco y marca 'a' interior en los petalos rosas de sakura."""
    img = clean_white_jpg_crop(crop_rgb, bg_thresh=228, strip_tiny=True)
    arr = np.array(img)
    h, w, _ = arr.shape
    cy, cx = h / 2.0, w / 2.0
    max_r = max(1.0, min(h, w) * 0.5)

    # Reemplazar letras blancas pequenas de marca fuera del centro amarillo/crema
    rgb = arr[..., :3].astype(int)
    alpha = arr[..., 3]
    is_pink = (rgb[..., 0] > 210) & (rgb[..., 2] > 165) & (rgb[..., 1] < 205)
    is_white_speck = (alpha > 0) & (rgb.min(axis=-1) > 224)

    pink_pixels = rgb[is_pink]
    fill_pink = np.median(pink_pixels, axis=0).astype(np.uint8) if len(pink_pixels) else np.array([251, 182, 200], dtype=np.uint8)

    ys, xs = np.where(is_white_speck)
    for y, x in zip(ys, xs):
        dist = ((y - cy) ** 2 + (x - cx) ** 2) ** 0.5
        if dist > max_r * 0.34:
            arr[y, x, :3] = fill_pink

    return Image.fromarray(arr, mode="RGBA")


def build_sakura_petals():
    """Extrae flores y petalos pixel-art de sakura (sin barra alamy ni marcas)."""
    src = np.array(
        Image.open(
            SPRITE_DIR
            / "sakura-cherry-pixel-flower-floral-japan-8-bit-retro-y2k-plam-east-nature-symbolold-school-vector-illustration-2SHX2B7.jpg"
        ).convert("RGB")
    )[:1200]  # Ignorar barra inferior negra

    boxes = [
        (220, 275, 566, 620),   # Flor grande 1
        (548, 637, 878, 964),   # Flor grande 2 (centro amarillo)
        (653, 140, 948, 379),   # Par de petalos cayendo
        (824, 467, 982, 648),   # Petalo suelto 1
        (916, 908, 1052, 1108), # Petalo suelto 2
        (241, 660, 396, 815),   # Flor mediana
        (430, 884, 570, 1020),  # Flor pequena
        (1004, 364, 1099, 457), # Mini flor estrella
    ]

    cell_size = 28
    atlas = Image.new("RGBA", (cell_size * len(boxes), cell_size), (0, 0, 0, 0))
    for i, (x0, y0, x1, y1) in enumerate(boxes):
        cleaned = clean_sakura_crop(src[y0:y1, x0:x1])
        if i >= 3:
            # Flores anillo/estrella huecas: el blanco interior es fondo transparente
            arr = np.array(cleaned)
            arr[arr[..., :3].min(axis=-1) > 235, 3] = 0
            cleaned = Image.fromarray(arr, mode="RGBA")
        placed = crop_tight_and_place(cleaned, cell_size, cell_size, align="center")
        atlas.paste(placed, (i * cell_size, 0), placed)

    atlas.save(OUT_IMG_DIR / "sakura_petals.png")
    return {
        "src": "images/sprites/sakura_petals.png",
        "cellW": cell_size,
        "cellH": cell_size,
        "frames": len(boxes),
        "flowers": [0, 1, 5, 6, 7],
        "petals": [2, 3, 4],
    }


def build_luffy():
    """Empaqueta los 11 cuadros transparentes de luffy.png a un atlas compacto."""
    src = Image.open(OUT_IMG_DIR / "luffy.png").convert("RGBA")

    def box(x0: int, y0: int, x1: int, y1: int):
        return src.crop((x0, y0, x1, y1))

    frames_spec = {
        "rest": [box(90, 300, 830, 840), box(890, 300, 1620, 840)],
        "walk_down": [
            box(160, 910, 580, 1680),
            box(910, 910, 1330, 1680),
            box(1670, 910, 2090, 1680),
        ],
        "walk_right": [
            box(90, 1720, 760, 2300),
            box(890, 1720, 1540, 2300),
            box(1600, 1720, 2280, 2300),
        ],
        "walk_up": [
            box(160, 2380, 580, 2995),
            box(910, 2380, 1330, 2995),
            box(1670, 2380, 2090, 2995),
        ],
    }

    cell_w, cell_h = 56, 56
    ordered = []
    anims = {}
    for name, imgs in frames_spec.items():
        idxs = []
        for im in imgs:
            idxs.append(len(ordered))
            ordered.append(crop_tight_and_place(im, cell_w, cell_h, align="bottom"))
        anims[name] = idxs

    atlas = Image.new("RGBA", (cell_w * len(ordered), cell_h), (0, 0, 0, 0))
    for i, im in enumerate(ordered):
        atlas.paste(im, (i * cell_w, 0), im)
    atlas.save(OUT_IMG_DIR / "luffy_atlas.png")

    return {
        "src": "images/sprites/luffy_atlas.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(ordered),
        "anims": anims,
    }


def build_mugiwara_ship():
    """Extrae los 8 cuadros animados del barco pirata en vista 3/4 con fondo transparente."""
    gif = Image.open(OUT_IMG_DIR / "c6e2506fa953205d59506562295a5584.gif")
    raw_frames = [np.array(f.convert("RGB")) for f in ImageSequence.Iterator(gif)]
    # Color del oceano de fondo interior en el GIF (~RGB(76, 104, 133))
    bg_color = raw_frames[0][120, 120].astype(int)

    def is_ocean_bg(px):
        return int(np.abs(px.astype(int) - bg_color).max()) <= 16

    x0, y0, x1, y1 = 940, 860, 1250, 1165
    cell_w, cell_h = 186, 183
    atlas = Image.new("RGBA", (cell_w * len(raw_frames), cell_h), (0, 0, 0, 0))

    for i, rgb in enumerate(raw_frames):
        crop = rgb[y0:y1, x0:x1]
        bg_mask = flood_bg_mask(crop, is_ocean_bg)
        rgba = np.zeros((crop.shape[0], crop.shape[1], 4), dtype=np.uint8)
        rgba[..., :3] = crop
        rgba[..., 3] = np.where(bg_mask, 0, 255)
        im = Image.fromarray(rgba, mode="RGBA").resize((cell_w, cell_h), Image.Resampling.NEAREST)
        atlas.paste(im, (i * cell_w, 0), im)

    atlas.save(OUT_IMG_DIR / "mugiwara_ship.png")
    return {
        "src": "images/sprites/mugiwara_ship.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(raw_frames),
        "anims": {"sail": list(range(len(raw_frames)))},
    }


def build_mateo():
    """Empaqueta cuadros curados del Pastor Australiano (64x64) para Mateo."""
    src = Image.open(OUT_IMG_DIR / "Australian_Shepherd_64x64_FREE.png").convert("RGBA")
    cell_w, cell_h = 64, 64

    def cell(row: int, col: int):
        return src.crop((col * cell_w, row * cell_h, (col + 1) * cell_w, (row + 1) * cell_h))

    # Retrato feliz centrado para tarjeta y dialogos (R19 C1: carita feliz frontal)
    portrait_src = cell(19, 1).crop((18, 13, 47, 51))
    portrait_img = portrait_src.resize((portrait_src.width * 3, portrait_src.height * 3), Image.Resampling.NEAREST)
    portrait_img.save(OUT_IMG_DIR / "mateo_portrait.png")

    frames_spec = {
        "hidden": [cell(26, 0), cell(26, 1), cell(24, 0), cell(24, 1)],
        "shy": [cell(28, 2), cell(28, 3), cell(18, 2), cell(18, 3)],
        "peek": [cell(0, 0), cell(0, 4), cell(32, 0), cell(32, 2)],
        "walk": [cell(6, c) for c in range(6)],
        "walk_down": [cell(4, c) for c in range(6)],
        "wag": [cell(14, 1), cell(14, 2), cell(14, 3), cell(12, 2), cell(12, 3)],
        "happy": [cell(19, 0), cell(19, 1), cell(19, 2), cell(22, 1), cell(22, 2)],
        "jump": [cell(10, 1), cell(10, 2), cell(10, 3)],
    }

    ordered = []
    anims = {}
    for name, imgs in frames_spec.items():
        idxs = []
        for im in imgs:
            idxs.append(len(ordered))
            ordered.append(im)
        anims[name] = idxs

    atlas = Image.new("RGBA", (cell_w * len(ordered), cell_h), (0, 0, 0, 0))
    for i, im in enumerate(ordered):
        atlas.paste(im, (i * cell_w, 0), im)
    atlas.save(OUT_IMG_DIR / "mateo_australian_shepherd.png")

    return {
        "src": "images/sprites/mateo_australian_shepherd.png",
        "portrait": "images/sprites/mateo_portrait.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(ordered),
        "anims": anims,
    }


def build_cave_grotto():
    """Optimiza la ilustracion pixel-art de la gruta celeste manteniendo nitidez."""
    src = Image.open(SPRITE_DIR / "cave_grotto.png").convert("RGBA")
    out_w, out_h = 270, 360
    resized = src.resize((out_w, out_h), Image.Resampling.NEAREST)
    resized.save(OUT_IMG_DIR / "cave_grotto.png", optimize=True)
    return {
        "src": "images/sprites/cave_grotto.png",
        "width": out_w,
        "height": out_h,
    }


def build_cave_flower():
    """Empaqueta los 7 cuadros transparentes de junel-bitancor-flower-idle-export.gif."""
    gif = Image.open(OUT_IMG_DIR / "junel-bitancor-flower-idle-export.gif")
    raw_frames = [np.array(f.convert("RGBA")) for f in ImageSequence.Iterator(gif)]
    # Union de alpha en todos los cuadros para mantener el tallo fijo sin saltos
    alpha_union = np.max([fr[..., 3] for fr in raw_frames], axis=0) > 20
    ys, xs = np.where(alpha_union)
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1

    cell_w, cell_h = 66, 98
    atlas = Image.new("RGBA", (cell_w * len(raw_frames), cell_h), (0, 0, 0, 0))
    for idx, fr in enumerate(raw_frames):
        cropped = Image.fromarray(fr[y0:y1, x0:x1], mode="RGBA").resize(
            (cell_w, cell_h), Image.Resampling.NEAREST
        )
        atlas.paste(cropped, (idx * cell_w, 0), cropped)

    atlas.save(OUT_IMG_DIR / "cave_flower.png", optimize=True)
    return {
        "src": "images/sprites/cave_flower.png",
        "cellW": cell_w,
        "cellH": cell_h,
        "frames": len(raw_frames),
        "anims": {"idle": list(range(len(raw_frames)))},
    }


def build_cave_gems():
    """Extrae las 10 gemas animadas (14 cuadros) con fondo transparente en una grilla uniforme."""
    gif = Image.open(OUT_IMG_DIR / "3763e0a5667165d233413423677ea295.gif")
    raw_frames = [np.array(f.convert("RGB")) for f in ImageSequence.Iterator(gif)]
    bg_color = raw_frames[0][0, 0].astype(int)

    def is_slate_bg(px):
        return int(np.abs(px.astype(int) - bg_color).max()) <= 14

    # 2 filas x 5 columnas exactas segun bounding boxes del sprite sheet original
    gem_boxes = [
        ("sapphire", (46, 54, 128, 144)),
        ("emerald", (134, 54, 202, 144)),
        ("topaz", (206, 54, 288, 144)),
        ("pinkCrystal", (286, 54, 368, 144)),
        ("pearl", (366, 54, 448, 144)),
        ("goldPrism", (46, 160, 128, 250)),
        ("cyanStar", (124, 160, 210, 250)),
        ("amethyst", (206, 160, 282, 250)),
        ("ruby", (286, 160, 368, 250)),
        ("obsidianHeart", (366, 160, 448, 250)),
    ]

    cell_size = 44
    n_frames = len(raw_frames)
    atlas = Image.new("RGBA", (cell_size * n_frames, cell_size * len(gem_boxes)), (0, 0, 0, 0))
    rows = {}

    for row_idx, (gem_name, (x0, y0, x1, y1)) in enumerate(gem_boxes):
        rows[gem_name] = row_idx
        for f_idx, rgb in enumerate(raw_frames):
            crop = rgb[y0:y1, x0:x1]
            bg_mask = flood_bg_mask(crop, is_slate_bg)
            rgba = np.zeros((crop.shape[0], crop.shape[1], 4), dtype=np.uint8)
            rgba[..., :3] = crop
            rgba[..., 3] = np.where(bg_mask, 0, 255)
            cleaned = Image.fromarray(rgba, mode="RGBA")
            placed = crop_tight_and_place(cleaned, cell_size, cell_size, align="center")
            atlas.paste(placed, (f_idx * cell_size, row_idx * cell_size), placed)

    atlas.save(OUT_IMG_DIR / "cave_gems.png", optimize=True)
    return {
        "src": "images/sprites/cave_gems.png",
        "cellW": cell_size,
        "cellH": cell_size,
        "frames": n_frames,
        "rows": rows,
    }


def build_zen_forlorn():
    """Muestrea 12 cuadros de dream-8bit-forlorn.gif hacia una tira PNG compacta con borde circular suave."""
    gif = Image.open(OUT_IMG_DIR / "dream-8bit-forlorn.gif")
    raw_frames = [np.array(f.convert("RGBA")) for f in ImageSequence.Iterator(gif)]
    sample_indices = np.linspace(0, len(raw_frames) - 1, 12, dtype=int).tolist()
    cell_size = 220

    # Mascara circular para retirar el fondo oscuro cuadrado exterior manteniendo el oasis
    yy, xx = np.mgrid[0:cell_size, 0:cell_size]
    center = (cell_size - 1) / 2.0
    dist = np.hypot(xx - center, yy - center) / (cell_size * 0.48)
    alpha_mask = np.clip((1.03 - dist) * 14.0, 0.0, 1.0)
    alpha_u8 = (alpha_mask * 255).astype(np.uint8)

    atlas = Image.new("RGBA", (cell_size * len(sample_indices), cell_size), (0, 0, 0, 0))
    for i, fi in enumerate(sample_indices):
        im = Image.fromarray(raw_frames[fi], mode="RGBA").resize(
            (cell_size, cell_size), Image.Resampling.NEAREST
        )
        arr = np.array(im)
        arr[..., 3] = np.minimum(arr[..., 3], alpha_u8)
        atlas.paste(Image.fromarray(arr, mode="RGBA"), (i * cell_size, 0))

    # Cuantizar paleta adaptativa para mantener peso ligero (< 300 KB) sin perder pixel art
    atlas_q = atlas.quantize(colors=64, method=Image.Quantize.FASTOCTREE).convert("RGBA")
    atlas_q.save(OUT_IMG_DIR / "zen_forlorn.png", optimize=True)
    return {
        "src": "images/sprites/zen_forlorn.png",
        "cellW": cell_size,
        "cellH": cell_size,
        "frames": len(sample_indices),
    }


def build_queen_vinyl():
    """Empaqueta la portada pixel-art de Queen II (images.jpeg) en formato cuadrado optimizado."""
    src = Image.open(OUT_IMG_DIR / "images.jpeg").convert("RGBA")
    size = 144
    out = src.resize((size, size), Image.Resampling.LANCZOS)
    out.save(OUT_IMG_DIR / "queen_vinyl.png", optimize=True)
    return {
        "src": "images/sprites/queen_vinyl.png",
        "width": size,
        "height": size,
    }


def main():
    OUT_IMG_DIR.mkdir(parents=True, exist_ok=True)
    water = build_water_assets()
    data = {
        "venus": build_sailor_venus(),
        "mew": build_mew(),
        "puppy": build_puppy(),
        "cielo": build_cielo(),
        "mateo": build_mateo(),
        "luffy": build_luffy(),
        "mugiwaraShip": build_mugiwara_ship(),
        "sakuraTree": build_sakura_tree(),
        "doghouse": build_doghouse("CARAMELO", "doghouse_caramelo.png", sky_roof=False),
        "doghouseCielo": build_doghouse("CIELO", "doghouse_cielo.png", sky_roof=True),
        "doghouseMateo": build_doghouse("MATEO", "doghouse_mateo.png", sky_roof=True),
        "sakuraPetals": build_sakura_petals(),
        "waterRipples": water["ripples"],
        "waterSplash": water["splash"],
        "caveGrotto": build_cave_grotto(),
        "caveFlower": build_cave_flower(),
        "caveGems": build_cave_gems(),
        "zenForlorn": build_zen_forlorn(),
        "queenVinyl": build_queen_vinyl(),
    }
    js_content = (
        "// Generado automaticamente por scripts/build_sprites.py\n"
        f"export const SPRITE_DATA = {json.dumps(data, indent=2)};\n"
    )
    OUT_JS.write_text(js_content, encoding="utf-8")
    print("Sprites generados:", list(data.keys()))


if __name__ == "__main__":
    main()
