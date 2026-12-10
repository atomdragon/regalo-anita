# 0013 — Vivero Acuático 3D de Ana

**Estado:** Aceptada
**Reemplaza a:** 0012
**Afecta:** js/garden-core.js, js/garden3d.js, js/zen-garden.js, js/shared-state.js, js/ambient-music.js, js/sanctuary.js, js/app.js, index.html, scripts/test_sanctuary.mjs

## Contexto
El Jardín Zen Celeste en Canvas 2D (`0012`) ofrecía arena rastrillable y medallones temáticos, pero resultaba menos inmersivo que la exploración en primera persona de `cave3d.js` y `maze3d.js`. Se requiere transformarlo en el **Vivero Acuático 3D de Ana**, un invernadero navegable por dentro sobre un estanque vivo donde Ana pueda cultivar flores desde cero (todas las macetas vacías al inicio), escuchar música mágica ambiental o cambiar vinilos reales (incluida *Eclipse Solar* de Morat), convivir con Tita (~6 kg) y abrir su carta dedicada.

## Decisión
1. **Arquitectura desacoplada núcleo puro + vista WebGL + puente de compatibilidad**:
   - `js/garden-core.js` concentra sin dependencias de navegador la lógica de cultivo en 12 parcelas (`pot_01`..`pot_12`, todas inicialmente sin tierra ni brote para que Ana las trabaje), 5 especies (`rose`, `tulip`, `sunflower`, `orchid`, `cactus`), regiones caminables y obstáculos AABB interiores, ciclo horario (`day`, `sunset`, `night`), IA de Tita (patrulla, acompañamiento tras 3 s de quietud y reacción al tacto) y catálogo del tocadiscos.
   - `js/garden3d.js` construye en Three.js `0.181.2` las 4 capas espaciales: estanque inferior con 8 peces koi y nenúfares bajo piso/terraza de madera, estructura principal a dos aguas + túnel parabólico de cristal, enredaderas procedurales (`CatmullRomCurve3` + `TubeGeometry` + `InstancedMesh` para follaje y flores colgantes), estación de jardinería, tocadiscos giratorio, Tita y mesa con cancha y carta sellada, más interpolación de luz (`0.8 s`) con `UnrealBloomPass` adaptativo.
   - `js/zen-garden.js` se conserva como puente ligero hacia `garden3d.js` cargado bajo demanda desde `js/sanctuary.js` (`enterZenDirect()`), manteniendo la carga diferida de `app.js` (ADR-0007).
2. **Persistencia y migración (`js/shared-state.js`)**:
   - Se incorpora `garden3d` en `rincon-celeste-state-v1` (horario, disco activo, herramienta seleccionada, estilo de macetas, estado de las 12 parcelas y lectura de la nota), migrando de forma segura preferencias previas desde `zenGarden` si existen.
3. **Música mágica ambiental y vinilos (`js/ambient-music.js`)**:
   - Se añade un sintetizador procedural tipo celesta/arpa en Web Audio API con eco suave como pista por defecto (`magical-ambient`) y `playVinylTrack(trackId)` para alternar sin cortes entre la pista mágica y los `.mp3` locales (`hitorigotsu.mp3`, `spread-your-wings.mp3`, `under-pressure.mp3`, `eclipse-solar.mp3` convertido desde `Eclipse Solar - Morat.flac` manteniendo el original, y `kpop-motif.mp3`), con alias `'queen'` hacia Queen y límite de ganancia en `limiterNode`.

## Alternativas consideradas
- **Mantener el lienzo 2D rastrillable y añadir solo botones externos:** descartada porque no permite caminar dentro del invernadero acuático ni interactuar espacialmente con las macetas, el estanque, Tita y el tocadiscos.
- **Múltiples `PointLight` por cada flor o linterna:** descartada para conservar ~60 FPS en móvil; se comparten luces globales (`HemisphereLight`, `DirectionalLight` y luces puntuales acotadas) combinadas con materiales emisivos y `UnrealBloomPass` desactivable automáticamente si `dt > 0.042`.

## Consecuencias
- Toda la experiencia del vivero se carga de forma diferida al cruzar el portal sur del Santuario (`🌿 Vivero de Ana`) o desde el menú de accesos rápidos, liberando geometrías, texturas, `EffectComposer` y audio al salir.
- `js/zen-core.js` queda retirado al consolidarse la lógica pura en `js/garden-core.js`.

## Referencias
- [0007 — Auditoría de `vendor/three/` y presupuesto de carga diferida](0007-vendor-three-y-carga.md)
- [0011 — Invernadero / Cueva de Zafiros en primera persona 3D](0011-cueva-zafiros-primera-persona.md)
- [0012 — Jardín Zen interactivo celeste y cierre emocional](0012-jardin-zen-interactivo.md)
