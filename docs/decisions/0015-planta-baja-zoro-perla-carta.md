# 0015 — Planta Baja del Barco Mugiwara con Zoro, Perla y Carta Escondida

**Estado:** Aceptada
**Afecta:** scripts/build_ship_models.py, js/gltf-lite-loader.js, js/ship-core.js, js/ship3d.js, js/shared-state.js, js/sanctuary.js, js/app.js, index.html, images/sprites/roronoa-zoro-post-timeskip/model/, images/sprites/letter-for-santa/model/, scripts/test_sanctuary.mjs

## Contexto
Tras incorporar el camarote 3D del Barco de los Mugiwara con Portgaz D. Ace (ADR-0014), se requiere añadir un nivel inferior (**Planta Baja / Bodega**) dentro del barco donde estén **Roronoa Zoro** y su compañera **Perla** (`stylized-dog`), además de un **barril escondido** detrás de cajas de carga que contenga una **carta 3D** (`letter-for-santa`) con un mensaje dedicado.

## Decisión
1. **Conversión offline de modelos 3D (`scripts/build_ship_models.py`)**:
   - Conservando intactos los archivos originales en `source/` y `textures/`, se extrae `11027_H.fbx` de Zoro en Blender headless aplicando la pose idle `11027_H|0012_Low|Base Layer` para generar `zoro.obj` + `zoro.mtl` reutilizando las texturas `*_BC.png` existentes.
   - Se parsea directamente el bloque de geometría del FBX ASCII `SantaMails.FBX` (`380` vértices / `666` triángulos, omitiendo las curvas pesadas), ajustando la hoja para que asome del sobre sellado y generando `letter.obj`, `letter.mtl` y `letter_albedo.png` (`1024×1024`).
2. **Cargador glTF 2.0 ligero offline (`js/gltf-lite-loader.js`)**:
   - Siguiendo ADR-0007 (sin añadir loaders pesados a `vendor/three/`), se implementa un cargador puro sobre `three.module.js` que lee `stylized-dog/source/model.gltf` (`62` nodos, `32` mallas, buffer y textura base64 embebida con `flipY = false` y `NearestFilter`) y construye clips para `THREE.AnimationMixer` (`Breathes_Blinks` en reposo y `Dog_Digs` al acariciar a Perla).
3. **Arquitectura espacial de 2 plantas (`js/ship-core.js` + `js/ship3d.js`)**:
   - Se habilita una escalera de madera caminable (`x: 2.32..3.92, z: 0.60..4.30`) que conecta el camarote (`y = 0`) con la bodega (`y = -3.40`), además de un botón rápido en el HUD (`#ship-deck-btn`) y señales interactivas en la escalera.
   - En la bodega esperan Zoro y Perla (con pistas sutiles en sus diálogos) y un muro de cajas en la esquina trasera izquierda que oculta el pasillo al barril escondido; al abrirlo se desliza la tapa, emerge la carta 3D y se despliega `#ship-hidden-letter-modal`.
   - `shipCabin` en `js/shared-state.js` amplía su estado persistido (`zoroMet`, `perlaPetted`, `letterFound`) manteniendo retrocompatibilidad con sesiones previas.

## Consecuencias
- Toda la experiencia de dos pisos opera offline y con carga diferida dentro de `ship3d.js`, manteniendo 4 luces globales y liberando geometrías, texturas y `AnimationMixer` en `dispose()`.
- Las pruebas automatizadas en `scripts/test_sanctuary.mjs` cubren el recorrido de escaleras, colisiones, oclusión del barril escondido, parseo offline de Zoro/Perla/Carta y persistencia retrocompatible.

## Referencias
- [0007 — Auditoría de `vendor/three/` y presupuesto de carga diferida](0007-vendor-three-y-carga.md)
- [0014 — Camarote 3D del Barco de los Mugiwara con Portgaz D. Ace](0014-camarote-mugiwara-ace-3d.md)
