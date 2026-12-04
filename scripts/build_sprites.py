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


def draw_pixel_sign_caramelo() -> Image.Image:
    """Dibuja un letrero de madera pixel-art con la palabra CARAMELO haciendo juego con la casita."""
    # Fuente pixel-art 3x5 por letra para que quede nitida y compacta
    FONT_3X5 = {
        "C": ["111", "100", "100", "100", "111"],
        "A": ["010", "101", "111", "101", "101"],
        "R": ["110", "101", "110", "101", "101"],
        "M": ["101", "111", "101", "101", "101"],
        "E": ["111", "100", "110", "100", "111"],
        "L": ["100", "100", "100", "100", "111"],
        "O": ["111", "101", "101", "101", "111"],
    }
    word = "CARAMELO"
    px = 2  # tamano de bloque pixel-art acorde a la casita escalada
    text_w = len(word) * 4 - 1  # 31 bloques
    board_w = text_w + 6        # 37 bloques
    board_h = 11                # 11 bloques
    post_h = 7                  # 7 bloques

    img_w = board_w * px
    img_h = (board_h + post_h) * px
    grid = np.zeros((board_h + post_h, board_w, 4), dtype=np.uint8)

    INK = (16, 12, 10, 255)
    WOOD_DARK = (112, 78, 52, 255)
    WOOD_MID = (158, 114, 78, 255)
    WOOD_LIGHT = (188, 144, 102, 255)
    TEXT_CREAM = (246, 240, 228, 255)
    TEXT_SHAD = (84, 54, 34, 255)

    # Poste del letrero
    cx = board_w // 2
    for y in range(board_h - 1, board_h + post_h):
        grid[y, cx - 2] = INK
        grid[y, cx - 1] = WOOD_MID
        grid[y, cx] = WOOD_LIGHT
        grid[y, cx + 1] = WOOD_DARK
        grid[y, cx + 2] = INK
    grid[board_h + post_h - 1, cx - 1 : cx + 2] = INK

    # Tablon del letrero con borde oscuro y veta de madera
    for y in range(board_h):
        for x in range(board_w):
            if y in (0, board_h - 1) or x in (0, board_w - 1):
                grid[y, x] = INK
            elif y in (1, board_h - 2):
                grid[y, x] = WOOD_LIGHT if y == 1 else WOOD_DARK
            else:
                grid[y, x] = WOOD_MID if (y % 3 != 0) else WOOD_DARK

    # Dibujar CARAMELO centrado en pixel-art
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


def build_doghouse_caramelo():
    """Extrae la casita pixel-art limpia y la combina con el letrero 'CARAMELO'."""
    src = np.array(
        Image.open(
            SPRITE_DIR
            / "pixel-art-dog-house-building-for-8bit-game-on-white-background-vector.jpg"
        ).convert("RGB")
    )
    # Separar solo la casita (x=335..1520, y=20..960), omitiendo el letrero original 'DOG'
    house_rgba = clean_white_jpg_crop(src[20:960, 335:1520], bg_thresh=228, strip_tiny=True)
    # Escala nítida para la casita (~132x104 px)
    hw, hh = 132, 105
    house_small = house_rgba.resize((hw, hh), Image.Resampling.NEAREST)

    sign_img = draw_pixel_sign_caramelo()
    gap = 6
    total_w = sign_img.width + gap + hw
    total_h = max(hh, sign_img.height + 12)

    out = Image.new("RGBA", (total_w, total_h), (0, 0, 0, 0))
    # Colocar el letrero a la izquierda apoyado cerca del suelo de la casita
    out.paste(sign_img, (0, total_h - sign_img.height - 6), sign_img)
    out.paste(house_small, (sign_img.width + gap, total_h - hh), house_small)
    out.save(OUT_IMG_DIR / "doghouse_caramelo.png")

    return {
        "src": "images/sprites/doghouse_caramelo.png",
        "width": total_w,
        "height": total_h,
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


def main():
    OUT_IMG_DIR.mkdir(parents=True, exist_ok=True)
    data = {
        "venus": build_sailor_venus(),
        "mew": build_mew(),
        "puppy": build_puppy(),
        "sakuraTree": build_sakura_tree(),
        "doghouse": build_doghouse_caramelo(),
        "sakuraPetals": build_sakura_petals(),
    }
    js_content = (
        "// Generado automaticamente por scripts/build_sprites.py\n"
        f"export const SPRITE_DATA = {json.dumps(data, indent=2)};\n"
    )
    OUT_JS.write_text(js_content, encoding="utf-8")
    print("Sprites generados:", list(data.keys()))


if __name__ == "__main__":
    main()
