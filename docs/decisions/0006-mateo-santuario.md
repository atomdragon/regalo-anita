# 0006 — Incorporación de Mateo, optimización de carga y ciclo de vida

**Estado:** Aceptada
**Afecta:** scripts/build_sprites.py, js/sprite-data.js, js/sanctuary.js, js/ambient-music.js, js/app.js, index.html, music/, vendor/three/addons/libs/, .gitignore

## Contexto
El Santuario Celeste requería sumar a **Mateo** (Pastor Australiano) en un rincón tranquilo con una mecánica afectiva de confianza gradual, al mismo tiempo que se aligeraba el tamaño total del proyecto estático (~82 MB en FLAC originales, decoders WASM de Three.js sin uso y `hachiware_frames.js` sin carga activa tras la decisión 0002) y se formalizaba la limpieza de ciclo de vida entre vistas.

## Decisión
1. **Empaquetado de sprites de Mateo (`scripts/build_sprites.py`)**: se conserva intacto `images/sprites/Australian_Shepherd_64x64_FREE.png` (`384×2608`, cuadrícula `6×40` de `64×64 px`) y se empaquetan los cuadros curados (`hidden`, `shy`, `peek`, `walk`, `walk_down`, `wag`, `happy`, `jump`) en `images/sprites/mateo_australian_shepherd.png`, junto a su retrato (`mateo_portrait.png`) y casita (`doghouse_mateo.png`).
2. **Rincón y máquina de estados de confianza (`0–100`)**:
   - Mateo habita el rincón suroeste del santuario junto a su casita y un arbusto con flores celestes (`DOGHOUSE_MATEO`, `MATEO_BUSH`), ordenados por profundidad `Y` para que se asome desde detrás del arbusto y salga al ganar confianza.
   - Toques muy rápidos (`< 0.55 s`) provocan una reacción tímida suave (`startled`, sin castigos duros); toques espaciados (`>= 0.75 s`), mantener pulsado suave o permanecer cerca en calma elevan su confianza de `Tímido` (`0–34`) a `Curioso` (`35–79`) y `Feliz` (`80–100`), desbloqueando la tarjeta dedicada `#mateo-card-modal`.
3. **Optimización de carga y audio sin saturación**:
   - Re-codificación de `music/last-christmas.mp3` (manteniendo el inicio en `17.8 s`) y `music/spread-your-wings.mp3` con margen de pico verdadero `<= -1.0 dBFS` antes de eliminar `music/Last Christmas - Wham!.flac`.
   - Eliminación de decoders WASM no referenciados en `vendor/three/addons/libs/` (`ammo`, `basis`, `draco`, `rhino3dm`).
   - Retiro de `hachiware_frames.js` del árbol rastreado (añadido a `.gitignore`), manteniendo `scripts/build_ascii_web.py` para generación local y `video/hachiware.mp4` como fuente única en `#view-hachiware` (según ADR 0002).
4. **Ciclo de vida y audio sin solapamientos**:
   - `js/sanctuary.js` expone `mount`/`init`, `update` y `dispose` gestionando listeners con `AbortController`, `ResizeObserver`, `visibilitychange` y desuscripción de `ambient-music.js`.
   - `js/ambient-music.js` separa el bus de música (`musicBus` con fade suave en `pause()`) de los efectos de sonido (`masterGain` + throttling por tipo de SFX) y `js/app.js` desactiva la vista saliente antes de activar la entrante.

## Validación
- `py_compile` y ejecución de `scripts/build_sprites.py`.
- Análisis `ebur128` confirmando `Peak <= -0.7 dBFS` en todos los `.mp3`.
- Pruebas unitarias en `scripts/test_sanctuary.mjs` (`node --test`) y verificación visual/funcional en navegador de escritorio y móvil.
