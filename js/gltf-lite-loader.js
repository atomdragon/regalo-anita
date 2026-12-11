// Cargador glTF 2.0 ligero y offline sobre Three.js (sin dependencias en vendor/three/addons)
// Soporta jerarquía de nodos, buffers/texturas embebidas (base64 o URI) y animaciones por keyframes.
// See: docs/decisions/0007-vendor-three-y-carga.md

import * as T from '../vendor/three/three.module.js';

const TYPE_COMPONENTS = Object.freeze({
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT4: 16,
});

const COMPONENT_BYTE_SIZE = Object.freeze({
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
});

const TYPED_ARRAY_CTOR = Object.freeze({
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
});

export function decodeBase64DataUri(uri) {
  const commaIdx = uri.indexOf(',');
  if (commaIdx < 0) throw new Error('Data URI inválida en glTF');
  const b64 = uri.slice(commaIdx + 1);
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  const buf = Buffer.from(b64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

export function readAccessorTypedArray(gltf, buffers, accessorIndex) {
  const acc = gltf.accessors?.[accessorIndex];
  if (!acc) return null;
  const bv = gltf.bufferViews?.[acc.bufferView];
  if (!bv) return null;
  const rawBuf = buffers[bv.buffer ?? 0];
  if (!rawBuf) return null;

  const numComp = TYPE_COMPONENTS[acc.type] || 1;
  const compSize = COMPONENT_BYTE_SIZE[acc.componentType] || 4;
  const Ctor = TYPED_ARRAY_CTOR[acc.componentType] || Float32Array;
  const elemBytes = numComp * compSize;
  const stride = bv.byteStride && bv.byteStride > elemBytes ? bv.byteStride : elemBytes;
  const startOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count || 0;

  if (stride === elemBytes && startOffset % compSize === 0) {
    return new Ctor(rawBuf, startOffset, count * numComp);
  }

  const out = new Ctor(count * numComp);
  const view = new DataView(rawBuf);
  for (let i = 0; i < count; i++) {
    const base = startOffset + i * stride;
    for (let c = 0; c < numComp; c++) {
      const bytePos = base + c * compSize;
      let val = 0;
      switch (acc.componentType) {
        case 5120: val = view.getInt8(bytePos); break;
        case 5121: val = view.getUint8(bytePos); break;
        case 5122: val = view.getInt16(bytePos, true); break;
        case 5123: val = view.getUint16(bytePos, true); break;
        case 5125: val = view.getUint32(bytePos, true); break;
        case 5126: val = view.getFloat32(bytePos, true); break;
        default: val = 0;
      }
      out[i * numComp + c] = val;
    }
  }
  return out;
}

export function parseGltfMetadataSummary(gltf) {
  const nodes = Array.isArray(gltf?.nodes) ? gltf.nodes : [];
  const meshes = Array.isArray(gltf?.meshes) ? gltf.meshes : [];
  const animations = Array.isArray(gltf?.animations) ? gltf.animations : [];
  return {
    nodeCount: nodes.length,
    meshCount: meshes.length,
    animationNames: animations.map((a) => a.name).filter(Boolean),
  };
}

function mapGlFilter(code, isMin = false) {
  if (code === 9728) return T.NearestFilter;
  if (code === 9729) return T.LinearFilter;
  if (isMin && code === 9987) return T.LinearMipmapLinearFilter;
  return isMin ? T.LinearMipmapLinearFilter : T.LinearFilter;
}

function mapGlWrap(code) {
  if (code === 33071) return T.ClampToEdgeWrapping;
  if (code === 33648) return T.MirroredRepeatWrapping;
  return T.RepeatWrapping;
}

function resolveRelativeUrl(baseUrl, rel) {
  if (/^(data:|blob:|https?:|\/)/i.test(rel)) return rel;
  const idx = baseUrl.lastIndexOf('/');
  const dir = idx >= 0 ? baseUrl.slice(0, idx + 1) : '';
  return `${dir}${rel}`;
}

export async function loadGltfLiteModel({
  url,
  targetHeight = 0.66,
  signal,
} = {}) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`No se pudo cargar glTF (${res.status})`);
  const gltf = await res.json();
  if (signal?.aborted) throw new DOMException('Carga cancelada', 'AbortError');

  const buffers = await Promise.all(
    (gltf.buffers || []).map(async (b) => {
      if (b.uri?.startsWith('data:')) return decodeBase64DataUri(b.uri);
      const bufRes = await fetch(resolveRelativeUrl(url, b.uri), { signal });
      if (!bufRes.ok) throw new Error(`No se pudo cargar buffer glTF (${bufRes.status})`);
      return bufRes.arrayBuffer();
    })
  );
  if (signal?.aborted) throw new DOMException('Carga cancelada', 'AbortError');

  const textures = [];
  const textureLoader = new T.TextureLoader();
  const gltfTextures = (gltf.textures || []).map((texDef) => {
    const imgDef = gltf.images?.[texDef.source];
    if (!imgDef?.uri) return null;
    const imgUrl = imgDef.uri.startsWith('data:') ? imgDef.uri : resolveRelativeUrl(url, imgDef.uri);
    const tex = textureLoader.load(imgUrl);
    const sampler = gltf.samplers?.[texDef.sampler ?? 0] || {};
    tex.flipY = false;
    tex.colorSpace = T.SRGBColorSpace;
    tex.magFilter = mapGlFilter(sampler.magFilter, false);
    tex.minFilter = mapGlFilter(sampler.minFilter ?? sampler.magFilter, true);
    tex.wrapS = mapGlWrap(sampler.wrapS);
    tex.wrapT = mapGlWrap(sampler.wrapT);
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  });

  const materials = (gltf.materials || []).map((mDef) => {
    const pbr = mDef.pbrMetallicRoughness || {};
    const texIdx = pbr.baseColorTexture?.index;
    const map = texIdx !== undefined ? gltfTextures[texIdx] : null;
    const baseFactor = pbr.baseColorFactor || [1, 1, 1, 1];
    const color = new T.Color(baseFactor[0], baseFactor[1], baseFactor[2]);
    const mat = new T.MeshStandardMaterial({
      color,
      map,
      roughness: pbr.roughnessFactor ?? 0.85,
      metalness: pbr.metallicFactor ?? 0.0,
      side: mDef.doubleSided ? T.DoubleSide : T.FrontSide,
      transparent: mDef.alphaMode === 'BLEND',
      alphaTest: mDef.alphaMode === 'MASK' ? (mDef.alphaCutoff ?? 0.5) : 0,
      opacity: baseFactor[3] ?? 1,
    });
    return mat;
  });
  if (materials.length === 0) {
    materials.push(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
  }

  const geometries = [];
  const meshPrimitivesCache = (gltf.meshes || []).map((meshDef) =>
    (meshDef.primitives || []).map((prim) => {
      const geo = new T.BufferGeometry();
      const attrs = prim.attributes || {};
      if (attrs.POSITION !== undefined) {
        const arr = readAccessorTypedArray(gltf, buffers, attrs.POSITION);
        if (arr) geo.setAttribute('position', new T.BufferAttribute(new Float32Array(arr), 3));
      }
      if (attrs.NORMAL !== undefined) {
        const arr = readAccessorTypedArray(gltf, buffers, attrs.NORMAL);
        if (arr) geo.setAttribute('normal', new T.BufferAttribute(new Float32Array(arr), 3));
      }
      if (attrs.TEXCOORD_0 !== undefined) {
        const arr = readAccessorTypedArray(gltf, buffers, attrs.TEXCOORD_0);
        if (arr) geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(arr), 2));
      }
      if (prim.indices !== undefined) {
        const idxArr = readAccessorTypedArray(gltf, buffers, prim.indices);
        if (idxArr) geo.setIndex(new T.BufferAttribute(idxArr, 1));
      }
      if (!attrs.NORMAL && geo.attributes.position) {
        geo.computeVertexNormals();
      }
      geometries.push(geo);
      const mat = materials[prim.material ?? 0] || materials[0];
      return { geo, mat };
    })
  );

  // Construir jerarquía de nodos con nombres únicos por índice para AnimationMixer
  const nodeObjects = (gltf.nodes || []).map((nDef, idx) => {
    const safeName = (nDef.name || `node_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    const obj = new T.Group();
    obj.name = `n${idx}_${safeName}`;
    obj.userData.gltfName = nDef.name || safeName;
    if (Array.isArray(nDef.translation)) {
      obj.position.set(nDef.translation[0], nDef.translation[1], nDef.translation[2]);
    }
    if (Array.isArray(nDef.rotation)) {
      obj.quaternion.set(nDef.rotation[0], nDef.rotation[1], nDef.rotation[2], nDef.rotation[3]);
    }
    if (Array.isArray(nDef.scale)) {
      obj.scale.set(nDef.scale[0], nDef.scale[1], nDef.scale[2]);
    }
    if (nDef.mesh !== undefined && meshPrimitivesCache[nDef.mesh]) {
      for (const { geo, mat } of meshPrimitivesCache[nDef.mesh]) {
        const mesh = new T.Mesh(geo, mat);
        mesh.name = `${obj.name}_mesh`;
        obj.add(mesh);
      }
    }
    return obj;
  });

  (gltf.nodes || []).forEach((nDef, idx) => {
    const parent = nodeObjects[idx];
    for (const childIdx of nDef.children || []) {
      const child = nodeObjects[childIdx];
      if (child) parent.add(child);
    }
  });

  const sceneDef = gltf.scenes?.[gltf.scene ?? 0] || { nodes: [] };
  const modelRoot = new T.Group();
  for (const rootIdx of sceneDef.nodes || []) {
    if (nodeObjects[rootIdx]) modelRoot.add(nodeObjects[rootIdx]);
  }
  modelRoot.updateMatrixWorld(true);

  const box = new T.Box3().setFromObject(modelRoot);
  const size = new T.Vector3();
  const center = new T.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawHeight = Math.max(1e-4, size.y);
  const scale = targetHeight / rawHeight;
  modelRoot.scale.setScalar(scale);
  modelRoot.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

  const group = new T.Group();
  group.add(modelRoot);

  // Construir clips de animación compatibles con Three.AnimationMixer
  const clips = new Map();
  for (const animDef of gltf.animations || []) {
    const tracks = [];
    for (const ch of animDef.channels || []) {
      const sampler = animDef.samplers?.[ch.sampler];
      const targetNode = nodeObjects[ch.target?.node];
      const path = ch.target?.path;
      if (!sampler || !targetNode || !path) continue;

      const times = readAccessorTypedArray(gltf, buffers, sampler.input);
      const values = readAccessorTypedArray(gltf, buffers, sampler.output);
      if (!times || !values || times.length === 0) continue;

      const fTimes = new Float32Array(times);
      const fVals = new Float32Array(values);
      if (path === 'translation') {
        tracks.push(new T.VectorKeyframeTrack(`${targetNode.name}.position`, fTimes, fVals));
      } else if (path === 'scale') {
        tracks.push(new T.VectorKeyframeTrack(`${targetNode.name}.scale`, fTimes, fVals));
      } else if (path === 'rotation') {
        tracks.push(new T.QuaternionKeyframeTrack(`${targetNode.name}.quaternion`, fTimes, fVals));
      }
    }
    if (tracks.length > 0 && animDef.name) {
      clips.set(animDef.name, new T.AnimationClip(animDef.name, -1, tracks));
    }
  }

  const mixer = new T.AnimationMixer(modelRoot);

  return {
    group,
    modelRoot,
    mixer,
    clips,
    geometries,
    materials,
    textures,
    bounds: {
      width: size.x * scale,
      height: targetHeight,
      depth: size.z * scale,
    },
  };
}
