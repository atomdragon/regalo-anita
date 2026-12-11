// Cargador Wavefront OBJ + MTL ligero y sin dependencias externas para Three.js
// See: docs/decisions/0014-camarote-mugiwara-ace-3d.md

import * as T from '../vendor/three/three.module.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function rotateAroundZ(x, y, cx, cy, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

function rotateAroundX(y, z, cy, cz, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dy = y - cy;
  const dz = z - cz;
  return [cy + dy * c - dz * s, cz + dy * s + dz * c];
}

function rotateAroundY(x, z, cx, cz, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = x - cx;
  const dz = z - cz;
  return [cx + dx * c + dz * s, cz - dx * s + dz * c];
}

/**
 * Relaja suavemente brazos en pose T hacia una postura natural de pie.
 * Disenado para mallas con torso centrado en X=0 y hombros alrededor de |X|~=21.5, Y~=154.
 */
function deformNaturalArmVertex(x, y, z, nx, ny, nz) {
  const absX = Math.abs(x);
  if (absX <= 20.2 || y <= 134 || y >= 172) {
    return [x, y, z, nx, ny, nz];
  }

  const side = x < 0 ? -1 : 1;
  const tShoulder = smoothstep(20.2, 33.5, absX);
  const tElbow = smoothstep(49.0, 62.0, absX);

  const sx = side * 21.2;
  const sy = 154.0;
  const sz = -7.2;

  // Bajar brazo desde horizontal (~74 grados) y traerlo apenas hacia adelante (+Z)
  const downAngle = -side * (1.29 * tShoulder);
  const fwdAngle = -side * (0.14 * tShoulder);

  let [px, py] = rotateAroundZ(x, y, sx, sy, downAngle);
  let pz = z;
  [px, pz] = rotateAroundY(px, pz, sx, sz, fwdAngle);

  let [rnx, rny] = rotateAroundZ(nx, ny, 0, 0, downAngle);
  let rnz = nz;
  [rnx, rnz] = rotateAroundY(rnx, rnz, 0, 0, fwdAngle);

  // Flexion sutil del codo hacia adelante (+Z)
  if (tElbow > 0) {
    const ex = sx + Math.cos(downAngle) * (side * 33.0);
    const ey = sy + Math.sin(downAngle) * (side * 33.0);
    const ez = sz + 1.5;
    const elbowPitch = -0.24 * tElbow;
    [py, pz] = rotateAroundX(py, pz, ey, ez, elbowPitch);
    [rny, rnz] = rotateAroundX(rny, rnz, 0, 0, elbowPitch);
  }

  const nLen = Math.hypot(rnx, rny, rnz) || 1;
  return [px, py, pz, rnx / nLen, rny / nLen, rnz / nLen];
}

export function parseMtlText(text) {
  const materials = new Map();
  let current = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0].toLowerCase();

    if (cmd === 'newmtl' && parts[1]) {
      current = {
        name: parts.slice(1).join(' '),
        kd: [0.8, 0.8, 0.8],
        opacity: 1,
        mapKd: null,
      };
      materials.set(current.name, current);
    } else if (!current) {
      continue;
    } else if (cmd === 'kd' && parts.length >= 4) {
      current.kd = [
        Number(parts[1]) || 0.8,
        Number(parts[2]) || 0.8,
        Number(parts[3]) || 0.8,
      ];
    } else if (cmd === 'd' && parts[1] !== undefined) {
      current.opacity = Math.max(0, Math.min(1, Number(parts[1]) || 1));
    } else if (cmd === 'map_kd' && parts.length >= 2) {
      current.mapKd = parts.slice(1).join(' ').replace(/\\/g, '/');
    }
  }

  return materials;
}

export function parseObjText(text, { relaxPose = false } = {}) {
  const positions = [];
  const uvs = [];
  const normals = [];
  const buckets = new Map();
  let currentMaterial = '__default__';

  const getBucket = (mtlName) => {
    let b = buckets.get(mtlName);
    if (!b) {
      b = { pos: [], uv: [], norm: [] };
      buckets.set(mtlName, b);
    }
    return b;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];

    if (cmd === 'v' && parts.length >= 4) {
      positions.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
    } else if (cmd === 'vt' && parts.length >= 3) {
      uvs.push(Number(parts[1]), Number(parts[2]));
    } else if (cmd === 'vn' && parts.length >= 4) {
      normals.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
    } else if (cmd === 'usemtl' && parts[1]) {
      currentMaterial = parts.slice(1).join(' ');
    } else if (cmd === 'f' && parts.length >= 4) {
      const bucket = getBucket(currentMaterial);
      const faceVerts = parts.slice(1);
      // Abanico de triangulos si alguna cara tuviera >3 vertices
      for (let i = 1; i < faceVerts.length - 1; i++) {
        const tri = [faceVerts[0], faceVerts[i], faceVerts[i + 1]];
        for (const token of tri) {
          const [viStr, tiStr, niStr] = token.split('/');
          const vi = (parseInt(viStr, 10) - 1) * 3;
          const ti = tiStr ? (parseInt(tiStr, 10) - 1) * 2 : -1;
          const ni = niStr ? (parseInt(niStr, 10) - 1) * 3 : -1;

          let vx = positions[vi] ?? 0;
          let vy = positions[vi + 1] ?? 0;
          let vz = positions[vi + 2] ?? 0;
          let nx = ni >= 0 ? (normals[ni] ?? 0) : 0;
          let ny = ni >= 0 ? (normals[ni + 1] ?? 1) : 1;
          let nz = ni >= 0 ? (normals[ni + 2] ?? 0) : 0;

          if (relaxPose) {
            [vx, vy, vz, nx, ny, nz] = deformNaturalArmVertex(vx, vy, vz, nx, ny, nz);
          }

          bucket.pos.push(vx, vy, vz);
          bucket.norm.push(nx, ny, nz);
          if (ti >= 0) {
            bucket.uv.push(uvs[ti] ?? 0, uvs[ti + 1] ?? 0);
          } else {
            bucket.uv.push(0, 0);
          }
        }
      }
    }
  }

  return buckets;
}

export async function loadObjMtlModel({
  objUrl,
  mtlUrl,
  textureBaseUrl,
  targetHeight = 1.82,
  relaxPose = true,
  fallbackUntexturedColor = 0x26262a,
  signal,
} = {}) {
  const [objRes, mtlRes] = await Promise.all([
    fetch(objUrl, { signal }),
    fetch(mtlUrl, { signal }),
  ]);

  if (!objRes.ok) throw new Error(`No se pudo cargar OBJ (${objRes.status})`);
  if (!mtlRes.ok) throw new Error(`No se pudo cargar MTL (${mtlRes.status})`);

  const [objText, mtlText] = await Promise.all([objRes.text(), mtlRes.text()]);
  if (signal?.aborted) {
    throw new DOMException('Carga cancelada', 'AbortError');
  }

  const mtlDefs = parseMtlText(mtlText);
  const buckets = parseObjText(objText, { relaxPose });

  const textureLoader = new T.TextureLoader();
  const textureCache = new Map();
  const textures = [];
  const materials = [];
  const geometries = [];

  const getTexture = (fileName) => {
    if (!fileName) return null;
    if (textureCache.has(fileName)) return textureCache.get(fileName);
    const url = `${textureBaseUrl.replace(/\/$/, '')}/${fileName}`;
    const tex = textureLoader.load(url);
    tex.colorSpace = T.SRGBColorSpace;
    tex.wrapS = T.ClampToEdgeWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
    textureCache.set(fileName, tex);
    textures.push(tex);
    return tex;
  };

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const b of buckets.values()) {
    for (let i = 0; i < b.pos.length; i += 3) {
      const x = b.pos[i];
      const y = b.pos[i + 1];
      const z = b.pos[i + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }

  const rawHeight = Math.max(1e-4, maxY - minY);
  const scale = targetHeight / rawHeight;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const group = new T.Group();
  for (const [mtlName, b] of buckets.entries()) {
    if (b.pos.length === 0) continue;

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(b.norm, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
    geometries.push(geo);

    const def = mtlDefs.get(mtlName);
    const map = def?.mapKd ? getTexture(def.mapKd) : null;
    const mat = new T.MeshStandardMaterial({
      color: map ? 0xffffff : fallbackUntexturedColor,
      map,
      roughness: 0.72,
      metalness: 0.06,
      side: T.DoubleSide,
      transparent: (def?.opacity ?? 1) < 1,
      opacity: def?.opacity ?? 1,
    });
    materials.push(mat);

    const mesh = new T.Mesh(geo, mat);
    mesh.name = mtlName;
    mesh.position.set(-cx * scale, -minY * scale, -cz * scale);
    mesh.scale.setScalar(scale);
    group.add(mesh);
  }

  return {
    group,
    geometries,
    materials,
    textures,
    bounds: {
      width: (maxX - minX) * scale,
      height: targetHeight,
      depth: (maxZ - minZ) * scale,
    },
  };
}
