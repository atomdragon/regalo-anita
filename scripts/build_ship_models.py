#!/usr/bin/env python3
"""Construye modelos OBJ/MTL ligeros y offline para Zoro y la Carta de Santa.

Conserva intactos los archivos originales en `source/` y `textures/`.
Genera:
  - images/sprites/roronoa-zoro-post-timeskip/model/zoro.{obj,mtl}
  - images/sprites/letter-for-santa/model/letter.{obj,mtl} y letter_albedo.png
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

ZORO_DIR = ROOT / 'images' / 'sprites' / 'roronoa-zoro-post-timeskip'
ZORO_ZIP = ZORO_DIR / 'source' / '(FBX) OPFP - Zoro TimeSkip.zip'
ZORO_FBX_MEMBER = '(FBX) OPFP - Zoro TimeSkip/11027_H.fbx'
ZORO_MODEL_DIR = ZORO_DIR / 'model'
ZORO_TEXTURES_DIR = ZORO_DIR / 'textures'

LETTER_DIR = ROOT / 'images' / 'sprites' / 'letter-for-santa'
LETTER_RAR = LETTER_DIR / 'source' / 'SantaMails.rar'
LETTER_ALBEDO_SRC = LETTER_DIR / 'textures' / 'Convert_Albedo.png'
LETTER_MODEL_DIR = LETTER_DIR / 'model'

ZORO_BLENDER_SCRIPT = r"""
import bpy
import sys
from pathlib import Path

fbx_path = Path(sys.argv[-2])
obj_path = Path(sys.argv[-1])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(fbx_path))

arm = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
idle_action = bpy.data.actions.get('11027_H|0012_Low|Base Layer') or bpy.data.actions.get('11027_H|0011_Low|Base Layer')
if arm and idle_action:
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = idle_action
    bpy.context.scene.frame_set(1)

deps = bpy.context.evaluated_depsgraph_get()
deps.update()

bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects:
    if o.type == 'MESH':
        o.select_set(True)

bpy.ops.wm.obj_export(
    filepath=str(obj_path),
    check_existing=False,
    export_animation=False,
    forward_axis='NEGATIVE_Z',
    up_axis='Y',
    global_scale=100.0,
    apply_modifiers=True,
    export_eval_mode='DAG_EVAL_VIEWPORT',
    export_selected_objects=True,
    export_uv=True,
    export_normals=True,
    export_colors=False,
    export_materials=True,
    export_pbr_extensions=False,
    path_mode='STRIP',
    export_triangulated_mesh=True,
)
"""


def build_zoro_obj() -> None:
    if not ZORO_ZIP.exists():
        raise FileNotFoundError(f'No se encontró {ZORO_ZIP}')

    blender_bin = shutil.which('blender') or '/snap/bin/blender'
    if not Path(blender_bin).exists():
        raise RuntimeError('Blender es requerido para exportar Zoro desde FBX')

    ZORO_MODEL_DIR.mkdir(parents=True, exist_ok=True)
    obj_out = ZORO_MODEL_DIR / 'zoro.obj'
    mtl_out = ZORO_MODEL_DIR / 'zoro.mtl'

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        with zipfile.ZipFile(ZORO_ZIP, 'r') as zf:
            zf.extract(ZORO_FBX_MEMBER, path=tmp_path)
        fbx_path = tmp_path / ZORO_FBX_MEMBER
        script_path = tmp_path / 'export_zoro.py'
        script_path.write_text(ZORO_BLENDER_SCRIPT, encoding='utf-8')

        subprocess.run(
            [blender_bin, '-b', '--factory-startup', '--python', str(script_path), '--', str(fbx_path), str(obj_out)],
            check=True,
        )

    # Normalizar MTL para usar exclusivamente los mapas *_BC.png ya presentes en textures/
    material_textures = {
        '11027_01_Body': '11027_01_Body_BC.png',
        '11027_Body': '11027_Body_BC.png',
        '11027_Face': '11027_Face_BC.png',
        '11027_Weapon': '11027_Weapon_BC.png',
        '11027_01_Weapon': '11027_01_Weapon_BC.png',
        '11027_02_Weapon': '11027_02_Weapon_BC.png',
    }

    mtl_lines = ['# Wavefront MTL para Roronoa Zoro (post-timeskip)', '']
    for mtl_name, tex_name in material_textures.items():
        if not (ZORO_TEXTURES_DIR / tex_name).exists():
            raise FileNotFoundError(f'Falta textura de Zoro: {tex_name}')
        mtl_lines.extend([
            f'newmtl {mtl_name}',
            'Kd 0.85 0.85 0.85',
            'd 1',
            f'map_Kd {tex_name}',
            '',
        ])
    mtl_out.write_text('\n'.join(mtl_lines), encoding='utf-8')

    # Asegurar que zoro.obj apunte a zoro.mtl
    obj_text = obj_out.read_text(encoding='utf-8')
    obj_text = re.sub(r'^mtllib\s+.*$', 'mtllib zoro.mtl', obj_text, count=1, flags=re.MULTILINE)
    obj_out.write_text(obj_text, encoding='utf-8')
    print(f'[zoro] Generado {obj_out} ({obj_out.stat().st_size // 1024} KB)')


def read_geometry_block_from_ascii_fbx(fbx_path: Path) -> str:
    """Lee únicamente el bloque de geometría de SantaMails.FBX evitando cientos de MB de curvas."""
    chunks: list[str] = []
    collecting = False
    with fbx_path.open('r', encoding='utf-8', errors='ignore') as f:
        for line in f:
            if not collecting and 'Geometry:' in line and '"Mesh"' in line:
                collecting = True
            if collecting:
                chunks.append(line)
                if line.lstrip().startswith('Material:'):
                    break
    if not chunks:
        raise RuntimeError('No se encontró el bloque Geometry Mesh en SantaMails.FBX')
    return ''.join(chunks)


def extract_fbx_array(block: str, key: str) -> list[str]:
    m = re.search(rf'{key}:\s*\*\d+\s*\{{\s*a:\s*([^}}]+)\}}', block)
    if not m:
        raise RuntimeError(f'No se encontró {key} en SantaMails.FBX')
    return [item.strip() for item in m.group(1).split(',') if item.strip()]


def build_letter_obj() -> None:
    if not LETTER_RAR.exists():
        raise FileNotFoundError(f'No se encontró {LETTER_RAR}')
    if not LETTER_ALBEDO_SRC.exists():
        raise FileNotFoundError(f'No se encontró {LETTER_ALBEDO_SRC}')

    unrar_bin = shutil.which('unrar')
    if not unrar_bin:
        raise RuntimeError('Se requiere `unrar` para extraer SantaMails.FBX')

    LETTER_MODEL_DIR.mkdir(parents=True, exist_ok=True)
    obj_out = LETTER_MODEL_DIR / 'letter.obj'
    mtl_out = LETTER_MODEL_DIR / 'letter.mtl'
    tex_out = LETTER_MODEL_DIR / 'letter_albedo.png'

    # Redimensionar textura albedo 4K (13.5 MB) -> 1024x1024 (~350 KB) para web offline
    with Image.open(LETTER_ALBEDO_SRC) as im:
        im_resized = im.convert('RGBA').resize((1024, 1024), Image.Resampling.LANCZOS)
        im_resized.save(tex_out, optimize=True)

    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([unrar_bin, 'x', '-inul', str(LETTER_RAR), f'{tmp}/'], check=True)
        fbx_path = Path(tmp) / 'SantaMails.FBX'
        geom_block = read_geometry_block_from_ascii_fbx(fbx_path)

    raw_verts = [float(v) for v in extract_fbx_array(geom_block, 'Vertices')]
    raw_polys = [int(i) for i in extract_fbx_array(geom_block, 'PolygonVertexIndex')]
    raw_normals = [float(n) for n in extract_fbx_array(geom_block, 'Normals')]
    raw_uvs = [float(u) for u in extract_fbx_array(geom_block, 'UV')]
    raw_uv_idx = [int(i) for i in extract_fbx_array(geom_block, 'UVIndex')]

    verts = [
        [raw_verts[i], raw_verts[i + 1], raw_verts[i + 2]]
        for i in range(0, len(raw_verts), 3)
    ]

    # Los vértices 356..379 corresponden a la hoja (Paper) elevada en pose de enlace:
    # bajarla para que asome limpiamente del sobre y rotar 180° en Y para orientar el sello hacia +Z.
    transformed_verts: list[tuple[float, float, float]] = []
    for idx, (vx, vy, vz) in enumerate(verts):
        if idx >= 356:
            vy -= 4.72
            vz += 0.002
        # Rotación 180 grados alrededor de Y: (x, y, z) -> (-x, y, -z)
        transformed_verts.append((-vx, vy, -vz))

    uv_pairs = [
        (raw_uvs[i], raw_uvs[i + 1])
        for i in range(0, len(raw_uvs), 2)
    ]

    normal_triples = [
        (-raw_normals[i], raw_normals[i + 1], -raw_normals[i + 2])
        for i in range(0, len(raw_normals), 3)
    ]

    faces: list[list[tuple[int, int, int]]] = []
    current_face: list[tuple[int, int, int]] = []
    for poly_cursor, raw_v_idx in enumerate(raw_polys):
        is_end = raw_v_idx < 0
        v_idx = ~raw_v_idx if is_end else raw_v_idx
        uv_idx = raw_uv_idx[poly_cursor]
        n_idx = poly_cursor
        current_face.append((v_idx + 1, uv_idx + 1, n_idx + 1))
        if is_end:
            faces.append(current_face)
            current_face = []

    obj_lines = [
        '# Wavefront OBJ para Carta de Santa (envelope + paper)',
        'mtllib letter.mtl',
        'o SantaMail',
    ]
    for vx, vy, vz in transformed_verts:
        obj_lines.append(f'v {vx:.6f} {vy:.6f} {vz:.6f}')
    for u, v in uv_pairs:
        obj_lines.append(f'vt {u:.6f} {v:.6f}')
    for nx, ny, nz in normal_triples:
        obj_lines.append(f'vn {nx:.6f} {ny:.6f} {nz:.6f}')
    obj_lines.append('usemtl santa_mail_mat')
    for face in faces:
        # Triangular si algún polígono tuviera >3 vértices
        for i in range(1, len(face) - 1):
            tri = (face[0], face[i], face[i + 1])
            tokens = ' '.join(f'{vi}/{ti}/{ni}' for vi, ti, ni in tri)
            obj_lines.append(f'f {tokens}')

    obj_out.write_text('\n'.join(obj_lines) + '\n', encoding='utf-8')
    mtl_out.write_text(
        '\n'.join([
            '# Wavefront MTL para Carta de Santa',
            'newmtl santa_mail_mat',
            'Kd 0.95 0.95 0.95',
            'd 1',
            'map_Kd letter_albedo.png',
            '',
        ]),
        encoding='utf-8',
    )
    print(f'[letter] Generado {obj_out} ({obj_out.stat().st_size // 1024} KB) y {tex_out} ({tex_out.stat().st_size // 1024} KB)')


def main() -> None:
    build_zoro_obj()
    build_letter_obj()


if __name__ == '__main__':
    main()
