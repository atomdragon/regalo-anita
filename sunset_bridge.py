import math
import os
import numpy as np
import pygame

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
AUDIO_PATHS = (
    os.path.join(BASE_DIR, "music", "under-pressure.mp3"),
    os.path.join(BASE_DIR, "music", "Under Pressure - Queen, David Bowie.flac"),
)

W, H = 720, 1280
SCENE_H = 840
HZ_RATIO = 0.60
FPS = 30
MONO = "consolas,menlo,dejavusansmono,couriermonospace,monospace"

# Paletas del cielo: crepúsculo profundo (sol bajo) vs. atardecer cálido (sol alto)
SKY_STOPS_LOW = [
    (0.00, (0.04, 0.03, 0.11)),
    (0.32, (0.13, 0.07, 0.24)),
    (0.60, (0.36, 0.14, 0.31)),
    (0.82, (0.86, 0.30, 0.35)),
    (1.00, (0.98, 0.56, 0.28)),
]
SKY_STOPS_HIGH = [
    (0.00, (0.09, 0.07, 0.20)),
    (0.32, (0.21, 0.13, 0.34)),
    (0.60, (0.48, 0.22, 0.38)),
    (0.82, (0.94, 0.44, 0.42)),
    (1.00, (1.00, 0.72, 0.42)),
]

WATER_BASE = np.array([0.05, 0.03, 0.10], dtype=np.float32)
LUMA_WEIGHTS = np.array([0.299, 0.587, 0.114], dtype=np.float32)
HALFTONE_BG = np.array([16.0, 11.0, 26.0], dtype=np.float32)


def build_sky_rows(gh_horizon: int, sun_elev: float = 0.15) -> np.ndarray:
    """Genera el degradado del cielo interpolando según la elevación del sol."""
    t = np.linspace(0.0, 1.0, max(2, gh_horizon), dtype=np.float32)
    xs = [s[0] for s in SKY_STOPS_LOW]
    low = np.stack([np.interp(t, xs, [s[1][c] for s in SKY_STOPS_LOW]) for c in range(3)], axis=-1)
    high = np.stack([np.interp(t, xs, [s[1][c] for s in SKY_STOPS_HIGH]) for c in range(3)], axis=-1)
    mix = float(np.clip(sun_elev, 0.0, 1.0))
    return (low * (1.0 - mix) + high * mix).astype(np.float32)


def build_world(gw: int, gh: int, seed: int = 7) -> dict:
    """Construye la geometría estática y entidades iniciales del puente al atardecer."""
    rng = np.random.default_rng(seed)
    hz = max(12, int(gh * HZ_RATIO))
    deck = max(6, hz - 4)

    yy, xx = np.mgrid[0:gh, 0:gw].astype(np.float32)
    base_sky = build_sky_rows(hz, 0.15)

    # Estrellas en la zona alta del cielo
    star_count = max(14, (gw * hz) // 150)
    star_max_y = max(2, int(hz * 0.58))
    star_y = rng.integers(0, star_max_y, size=star_count, dtype=np.int32)
    star_x = rng.integers(0, gw, size=star_count, dtype=np.int32)
    star_phase = rng.uniform(0.0, math.tau, size=star_count).astype(np.float32)

    # Skyline con ventanas animadas (relleno vectorizado por edificio)
    city_col = np.zeros((hz, gw, 3), dtype=np.float32)
    city_mask = np.zeros((hz, gw), dtype=bool)
    win_ys, win_xs, win_ps = [], [], []

    def add_layer(hmin: int, hmax: int, color: tuple, haze: float, lit: bool):
        base = np.array(color, dtype=np.float32)
        x = -2
        while x < gw:
            bw = int(rng.integers(4, max(6, gw // 12)))
            bh = int(rng.integers(hmin, max(hmin + 2, hmax)))
            top = max(0, hz - bh)
            x0, x1 = max(0, x), min(gw, x + bw)
            if x1 > x0 and top < hz:
                sub_mask = city_mask[top:hz, x0:x1]
                write = np.ones_like(sub_mask) if lit else ~sub_mask
                layer_col = base * (1.0 - haze) + base_sky[top:hz, None, :] * haze
                city_col[top:hz, x0:x1] = np.where(write[..., None], layer_col, city_col[top:hz, x0:x1])
                city_mask[top:hz, x0:x1] |= write

                if lit:
                    wy0 = top + 2 if (top + 2) % 2 == 0 else top + 3
                    wx0 = x0 if x0 % 2 == 0 else x0 + 1
                    if wy0 < hz and wx0 < x1:
                        wy_grid, wx_grid = np.mgrid[wy0:hz:2, wx0:x1:2]
                        keep = rng.random(wy_grid.shape) < 0.55
                        if np.any(keep):
                            ky = wy_grid[keep]
                            kx = wx_grid[keep]
                            win_ys.append(ky.astype(np.int32))
                            win_xs.append(kx.astype(np.int32))
                            win_ps.append(rng.integers(0, 150, size=ky.size, dtype=np.int32))
            x += bw + int(rng.integers(0, 2))

    add_layer(max(4, hz // 8), max(8, hz // 3), (0.20, 0.10, 0.26), 0.45, False)
    add_layer(max(4, hz // 10), max(10, int(hz * 0.36)), (0.09, 0.05, 0.13), 0.0, True)

    win_y = np.concatenate(win_ys) if win_ys else np.empty(0, dtype=np.int32)
    win_x = np.concatenate(win_xs) if win_xs else np.empty(0, dtype=np.int32)
    win_p = np.concatenate(win_ps) if win_ps else np.empty(0, dtype=np.int32)

    # Puente colgante escalable a gw/gh
    bridge_mask = np.zeros((gh, gw), dtype=bool)
    bridge_col = np.zeros((gh, gw, 3), dtype=np.float32)

    def put(y: int, x: int, c: tuple):
        if 0 <= y < gh and 0 <= x < gw:
            bridge_mask[y, x] = True
            bridge_col[y, x] = c

    t_left = int(gw * 0.22)
    t_right = int(gw * 0.78)
    tower_top = max(4, deck - max(12, hz // 3))

    for tx in (t_left, t_right):
        for ty in range(tower_top, min(gh, hz + 18)):
            put(ty, tx - 1, (0.42, 0.16, 0.22))
            put(ty, tx, (0.34, 0.15, 0.22))
            put(ty, tx + 1, (0.22, 0.10, 0.16))

    for x in range(gw):
        if x <= t_left:
            norm = (t_left - x) / max(1, t_left)
            cy = int(tower_top + (deck - tower_top) * (norm ** 1.4))
        elif x >= t_right:
            norm = (x - t_right) / max(1, gw - 1 - t_right)
            cy = int(tower_top + (deck - tower_top) * (norm ** 1.4))
        else:
            mid = 0.5 * (t_left + t_right)
            span = max(1.0, 0.5 * (t_right - t_left))
            norm = ((x - mid) / span) ** 2
            cy = int(tower_top + (deck - tower_top - 4) * norm)

        put(cy, x, (0.72, 0.28, 0.24))
        if x % 2 == 0 and cy < deck:
            for hy in range(cy + 1, deck):
                put(hy, x, (0.50, 0.20, 0.22))

    for x in range(gw):
        put(deck, x, (0.62, 0.30, 0.28))
        put(deck + 1, x, (0.14, 0.07, 0.14))

    cars = [
        {
            "pos": float(rng.uniform(0, gw)),
            "speed": float(rng.choice([-0.45, 0.45])),
            "lane": i % 2,
        }
        for i in range(14)
    ]

    # Índices precalculados para el reflejo vectorizado en el agua
    wh = gh - hz
    r_idx = np.arange(wh, dtype=np.int32)
    src_rows = hz - 1 - (r_idx * 0.85).astype(np.int32)
    valid_water = src_rows >= 0
    src_rows_clamped = np.maximum(src_rows, 0)
    water_fade = (0.52 * (1.0 - 0.65 * (r_idx / max(1, wh)))).astype(np.float32)

    return {
        "gw": gw,
        "gh": gh,
        "hz": hz,
        "deck": deck,
        "t_left": t_left,
        "t_right": t_right,
        "tower_top": tower_top,
        "xx": xx,
        "yy": yy,
        "rng": rng,
        "star_y": star_y,
        "star_x": star_x,
        "star_phase": star_phase,
        "city_mask": city_mask,
        "city_col": city_col,
        "win_y": win_y,
        "win_x": win_x,
        "win_p": win_p,
        "bridge_mask": bridge_mask,
        "bridge_col": bridge_col,
        "cars": cars,
        "boat_x": -10.0,
        "boat_boost": 0.0,
        "r_idx": r_idx,
        "valid_water": valid_water,
        "src_rows_clamped": src_rows_clamped,
        "water_fade": water_fade,
        "col_range": np.arange(gw, dtype=np.int32)[None, :],
    }


def step_world(world: dict, dt: float) -> None:
    """Avanza la simulación física (coches y lancha) de forma independiente al render."""
    gw = world["gw"]
    for car in world["cars"]:
        car["pos"] = (car["pos"] + car["speed"] * dt * 30.0) % gw

    span = gw + 20.0
    world["boat_x"] = ((world["boat_x"] + 10.0 + (14.0 + world["boat_boost"]) * dt) % span) - 10.0
    if dt > 0.0:
        world["boat_boost"] *= math.exp(-dt * 2.5)


def render_scene(
    world: dict,
    sim_time: float,
    frame_idx: int,
    sun_x: float,
    sun_y: float | None = None,
):
    """Renderiza el cuadro RGB normalizado [0, 1] sin mutar el estado de simulación."""
    gw, gh, hz, deck = world["gw"], world["gh"], world["hz"], world["deck"]
    xx, yy = world["xx"], world["yy"]
    if sun_y is None:
        sun_y = float(deck - 3)
    sun_elev = float(np.clip(1.0 - sun_y / max(1.0, float(deck)), 0.0, 1.0))
    tau = sim_time * 0.65

    img = np.zeros((gh, gw, 3), dtype=np.float32)

    # Cielo dinámico según elevación del sol
    sky_rows = build_sky_rows(hz, sun_elev)
    top = np.repeat(sky_rows[:, None, :], gw, axis=1)
    ty, tx = yy[:hz, :], xx[:hz, :]

    # Nubes animadas
    cloud_wave = (
        np.sin(tx * 0.13 + tau * 2.0) * np.cos(ty * 0.42 + 0.6 * np.sin(tx * 0.08 + tau))
        + 0.45 * np.sin(tx * 0.29 - tau * 2.5 + ty * 0.20)
    )
    cloud = (cloud_wave > 0.28) & (ty < hz * 0.65)
    cloud_col = np.array([0.16 + 0.06 * sun_elev, 0.09 + 0.03 * sun_elev, 0.24 + 0.04 * sun_elev], dtype=np.float32)

    # Estrellas titilantes en zonas despejadas (más visibles con sol bajo)
    star_vis = 1.0 - 0.65 * sun_elev
    if len(world["star_x"]) > 0 and star_vis > 0.05:
        sy_s, sx_s = world["star_y"], world["star_x"]
        clear = ~cloud[sy_s, sx_s]
        if np.any(clear):
            twinkle = (0.45 + 0.55 * np.sin(sim_time * 3.2 + world["star_phase"][clear])) * star_vis
            top[sy_s[clear], sx_s[clear]] += twinkle[:, None] * np.array([0.75, 0.80, 0.95], dtype=np.float32)

    top = np.where(cloud[..., None], cloud_col, top)

    # Sol y halo atmosférico
    d_sun = np.hypot(tx - sun_x, (ty - sun_y) * 1.2)
    halo_col = np.array([0.85, 0.35 + 0.14 * sun_elev, 0.10 + 0.06 * sun_elev], dtype=np.float32)
    top += (np.exp(-d_sun / max(4.0, gw * 0.07)) * 0.55)[..., None] * halo_col
    core = np.clip(1.0 - d_sun / max(2.5, gw * 0.045), 0.0, 1.0)[..., None]
    top = top * (1.0 - core) + core * np.array([1.0, 0.94, 0.72], dtype=np.float32)

    # Ciudad y ventanas parpadeantes
    top = np.where(world["city_mask"][..., None], world["city_col"], top)
    lit_windows = 0
    if len(world["win_p"]) > 0:
        on = ((frame_idx + world["win_p"]) % 150) < 118
        lit_windows = int(on.sum())
        top[world["win_y"][on], world["win_x"][on]] = (1.0, 0.78, 0.38)

    # Puente y balizas de torres
    bm = world["bridge_mask"][:hz]
    top = np.where(bm[..., None], world["bridge_col"][:hz], top)
    beacon_on = 0.5 + 0.5 * math.sin(sim_time * 3.8)
    beacon_col = (0.95 * beacon_on + 0.20, 0.16 * beacon_on + 0.05, 0.22 * beacon_on + 0.05)
    by_beacon = max(0, world["tower_top"] - 1)
    for tx_b in (world["t_left"], world["t_right"]):
        if 0 <= by_beacon < hz and 0 <= tx_b < gw:
            top[by_beacon, tx_b] = beacon_col

    # Coches con destello sutil sobre la calzada
    for car in world["cars"]:
        cx = int(car["pos"]) % gw
        cy = deck - 1 if car["lane"] == 0 else deck
        if 0 <= cy < hz and 0 <= cx < gw:
            if car["speed"] > 0:
                col = np.array([1.0, 0.92, 0.55], dtype=np.float32)
                hx = (cx + 1) % gw
            else:
                col = np.array([1.0, 0.24, 0.22], dtype=np.float32)
                hx = (cx - 1) % gw
            top[cy, cx] = col
            top[cy, hx] = np.clip(top[cy, hx] + col * 0.28, 0.0, 1.0)

    img[:hz] = top

    # Agua con reflejo ondulado vectorizado
    wh = gh - hz
    shifts = np.rint(np.sin(world["r_idx"] * 0.75 + tau * 5.0) * (0.4 + world["r_idx"] * 0.03)).astype(np.int32)
    col_src = (world["col_range"] - shifts[:, None]) % gw
    reflected = top[world["src_rows_clamped"][:, None], col_src] * world["water_fade"][:, None, None]
    water = np.broadcast_to(WATER_BASE, (wh, gw, 3)).copy()
    valid = world["valid_water"]
    water[valid] = reflected[valid] + WATER_BASE

    # Reflejo del sol en el agua
    r_arr = world["r_idx"][:, None].astype(np.float32)
    xs = xx[hz:, :]
    wid = 2.5 + r_arr * 0.22
    stripe = 0.5 + 0.5 * np.sin(r_arr * 1.25 + tau * 5.0 + np.sin(xs * 0.4) * 2.0)
    gl = (
        np.exp(-(((xs - sun_x) / wid) ** 2))
        * np.exp(-r_arr / max(8.0, wh * 0.65))
        * (0.35 + 0.65 * stripe)
        * (0.75 + 0.25 * (1.0 - sun_elev))
    )
    water += gl[..., None] * np.array([1.0, 0.55, 0.22], dtype=np.float32)
    img[hz:] = water

    # Pilares en el agua
    pm = world["bridge_mask"][hz:]
    img[hz:] = np.where(pm[..., None], world["bridge_col"][hz:] * 0.8, img[hz:])

    # Lancha con vaivén suave, luz de cabina y estela
    bx = int(world["boat_x"])
    by = hz + min(wh - 2, max(2, int(wh * 0.45) + int(round(math.sin(tau * 4.0) * 0.6))))
    for k in range(1, 16):
        wx = bx - k
        if 0 <= wx < gw and 0 <= by < gh:
            a = (1.0 - k / 16.0) * 0.48
            img[by, wx] = np.clip(img[by, wx] + a, 0.0, 1.0)
            if k > 3 and k % 3 == 0:
                for dy in (-1, 1):
                    if hz <= by + dy < gh:
                        img[by + dy, wx] = np.clip(img[by + dy, wx] + a * 0.35, 0.0, 1.0)
    if 0 <= bx < gw and 0 <= by < gh:
        img[by, bx] = (1.0, 0.95, 0.85)
    if 0 <= bx - 1 < gw and hz <= by - 1 < gh:
        img[by - 1, bx - 1] = (1.0, 0.78, 0.42)

    return np.clip(img, 0.0, 1.0), lit_windows


class HalftoneCache:
    """Caché de mallas de distancia para evitar recomputar np.mgrid/np.tile en cada cuadro."""

    def __init__(self):
        self._cache: dict[tuple[int, int, int], np.ndarray] = {}

    def get_dist(self, gh: int, gw: int, cell: int) -> np.ndarray:
        key = (gh, gw, cell)
        dist = self._cache.get(key)
        if dist is None:
            yy, xx = np.mgrid[0:cell, 0:cell].astype(np.float32)
            tile = np.hypot(xx - (cell - 1) / 2.0, yy - (cell - 1) / 2.0).astype(np.float32)
            dist = np.tile(tile, (gh, gw))
            self._cache[key] = dist
        return dist


def render_halftone(img: np.ndarray, cell: int, cache: HalftoneCache | None = None) -> np.ndarray:
    """Convierte el buffer RGB normalizado en una trama de puntos halftone."""
    gh, gw, _ = img.shape
    if cache is None:
        yy, xx = np.mgrid[0:cell, 0:cell].astype(np.float32)
        dist = np.tile(np.hypot(xx - (cell - 1) / 2.0, yy - (cell - 1) / 2.0), (gh, gw))
    else:
        dist = cache.get_dist(gh, gw, cell)

    lum = img @ LUMA_WEIGHTS
    max_r = cell * 0.48
    r = np.clip(0.18 * cell + max_r * 0.82 * np.clip(lum * 1.35, 0.0, 1.0), 0.5, max_r)
    radius_grid = np.repeat(np.repeat(r, cell, axis=0), cell, axis=1)

    alpha = np.clip(radius_grid - dist + 0.6, 0.0, 1.0)[..., None]
    col = np.clip(np.repeat(np.repeat(img, cell, axis=0), cell, axis=1) * 1.2, 0.0, 1.0) * 255.0
    return (HALFTONE_BG * (1.0 - alpha) + col * alpha).astype(np.uint8)


def start_audio() -> bool:
    """Carga y reproduce Under Pressure en bucle si hay pista y dispositivo de audio."""
    for path in AUDIO_PATHS:
        if not os.path.exists(path):
            continue
        try:
            if not pygame.mixer.get_init():
                pygame.mixer.init()
            pygame.mixer.music.load(path)
            pygame.mixer.music.set_volume(1.0)
            pygame.mixer.music.play(-1)
            return True
        except Exception:
            continue
    return False


def main(standalone: bool = True) -> None:
    pygame.init()
    screen = pygame.display.set_mode((W, H))
    pygame.display.set_caption("Sunset Bridge Interactivo - Halftone + NumPy")
    clock = pygame.time.Clock()
    font = pygame.font.SysFont(MONO, 15, bold=True)
    cache = HalftoneCache()
    audio_loaded = start_audio()
    muted = False

    cell = 8
    paused = False
    glow_enabled = True
    show_hud = True
    sun_dragging = False
    sim_time = 0.0
    frame_idx = 0

    gw = W // cell
    gh = SCENE_H // cell
    world = build_world(gw, gh)
    sun_x = gw * 0.62
    sun_y = float(world["deck"] - 3)

    def move_sun_from_mouse(pos: tuple[int, int], y_offset: int) -> None:
        nonlocal sun_x, sun_y
        mx, my = pos
        rel_y = my - y_offset
        if 0 <= rel_y < SCENE_H:
            sun_x = float(np.clip(mx / cell, 2.0, gw - 3.0))
            sun_y = float(np.clip(rel_y / cell, 3.0, float(world["deck"])))

    def rebuild_for_cell(new_cell: int) -> None:
        nonlocal cell, gw, gh, world, sun_x, sun_y
        rx = sun_x / max(1, gw)
        ry = sun_y / max(1, world["deck"])
        cell = new_cell
        gw, gh = W // cell, SCENE_H // cell
        world = build_world(gw, gh)
        sun_x = float(np.clip(rx * gw, 2.0, gw - 3.0))
        sun_y = float(np.clip(ry * world["deck"], 3.0, float(world["deck"])))

    running = True
    while running:
        dt = min(clock.tick(FPS) / 1000.0, 0.1)
        y_offset = 0 if show_hud else (H - SCENE_H) // 2

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.KEYDOWN:
                if event.key == pygame.K_ESCAPE:
                    running = False
                elif event.key == pygame.K_SPACE:
                    paused = not paused
                    if audio_loaded:
                        if paused:
                            pygame.mixer.music.pause()
                        else:
                            pygame.mixer.music.unpause()
                elif event.key == pygame.K_m and audio_loaded:
                    muted = not muted
                    pygame.mixer.music.set_volume(0.0 if muted else 1.0)
                elif event.key == pygame.K_r:
                    sim_time = 0.0
                    frame_idx = 0
                    world = build_world(gw, gh)
                    sun_x = gw * 0.62
                    sun_y = float(world["deck"] - 3)
                    if audio_loaded:
                        pygame.mixer.music.play(-1)
                        pygame.mixer.music.set_volume(0.0 if muted else 1.0)
                        if paused:
                            pygame.mixer.music.pause()
                elif event.key == pygame.K_s:
                    pygame.image.save(screen, f"sunset_bridge_{int(sim_time)}.png")
                elif event.key == pygame.K_g:
                    glow_enabled = not glow_enabled
                elif event.key == pygame.K_h:
                    show_hud = not show_hud
                elif event.key in (pygame.K_PLUS, pygame.K_EQUALS, pygame.K_KP_PLUS):
                    rebuild_for_cell(min(16, cell + 2))
                elif event.key in (pygame.K_MINUS, pygame.K_KP_MINUS):
                    rebuild_for_cell(max(4, cell - 2))
                elif event.key == pygame.K_c:
                    rng = world["rng"]
                    world["cars"].append(
                        {
                            "pos": float(rng.uniform(0, gw)),
                            "speed": float(rng.choice([-0.55, 0.55])),
                            "lane": len(world["cars"]) % 2,
                        }
                    )
                elif event.key == pygame.K_b:
                    world["boat_boost"] = min(60.0, world["boat_boost"] + 28.0)
                elif event.key == pygame.K_LEFT and paused:
                    step_dt = -0.15 if sim_time >= 0.15 else -sim_time
                    if step_dt < 0.0:
                        sim_time = max(0.0, sim_time + step_dt)
                        frame_idx = max(0, frame_idx - 1)
                        step_world(world, step_dt)
                elif event.key == pygame.K_RIGHT and paused:
                    sim_time += 0.15
                    frame_idx += 1
                    step_world(world, 0.15)
            elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                if y_offset <= event.pos[1] < y_offset + SCENE_H:
                    sun_dragging = True
                    move_sun_from_mouse(event.pos, y_offset)
            elif event.type == pygame.MOUSEMOTION and sun_dragging:
                move_sun_from_mouse(event.pos, y_offset)
            elif event.type == pygame.MOUSEBUTTONUP and event.button == 1:
                sun_dragging = False

        if not paused:
            sim_time += dt
            frame_idx += 1
            step_world(world, dt)

        scene_img, lit_windows = render_scene(world, sim_time, frame_idx, sun_x, sun_y)
        ht_arr = render_halftone(scene_img, cell, cache=cache)

        screen.fill((11, 9, 20))
        scene_surf = pygame.surfarray.make_surface(np.transpose(ht_arr, (1, 0, 2)))
        screen.blit(scene_surf, (0, y_offset))

        if glow_enabled:
            glow_small = pygame.transform.smoothscale(scene_surf, (W // 4, SCENE_H // 4))
            glow_big = pygame.transform.smoothscale(glow_small, (W, SCENE_H))
            glow_big.set_alpha(65)
            screen.blit(glow_big, (0, y_offset), special_flags=pygame.BLEND_RGB_ADD)

        if show_hud:
            pygame.draw.rect(screen, (18, 14, 30), (0, SCENE_H, W, H - SCENE_H))
            status = "PAUSA" if paused else "ACTIVO"
            audio_txt = ("SILENCIO" if muted else "ON") if audio_loaded else "N/A"
            lines = [
                f"Estado: {status}   FPS: {clock.get_fps():.1f}   Tiempo: {sim_time:05.2f}s   Audio: {audio_txt}",
                f"Celda: {cell}px   Glow: {'ON' if glow_enabled else 'OFF'}   Coches: {len(world['cars'])}   Ventanas: {lit_windows}",
                "[Espacio] Pausa  [Arrastrar] Sol X/Y  [+/-] Celda  [G] Glow",
                "[C] +Coche  [B] Lancha  [M] Sonido  [R] Reiniciar  [S] Captura  [H] HUD  [Esc] Salir",
            ]
            for idx, txt in enumerate(lines):
                surf_txt = font.render(txt, True, (225, 220, 238))
                screen.blit(surf_txt, (18, SCENE_H + 18 + idx * 28))
        else:
            hint_surf = font.render("[H] Mostrar HUD  •  [Esc] Volver", True, (130, 125, 155))
            screen.blit(hint_surf, (18, H - 28))

        pygame.display.flip()

    if audio_loaded:
        pygame.mixer.music.stop()
    if standalone:
        pygame.quit()


if __name__ == "__main__":
    main(standalone=True)
