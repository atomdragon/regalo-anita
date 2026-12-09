# 0011 — Invernadero / Cueva de Zafiros en primera persona 3D

**Estado:** Aceptada
**Afecta:** js/cave-core.js, js/cave3d.js, js/sanctuary.js, js/ambient-music.js, scripts/build_sprites.py, scripts/build_sanctuary_audio.py, js/sprite-data.js, index.html

## Contexto
Se requiere una escena interior conectada al Santuario Celeste vivida en primera persona (Three.js), con atmósfera luminosa de gruta celeste, música tranquila y melodiosa, y piezas interactivas (orquídeas animadas, flores celestes, zafiros y minerales) basadas en los sprites e ilustraciones aportados.

## Decisión
1. **Separación núcleo puro + vista WebGL (`js/cave-core.js` + `js/cave3d.js`)**:
   - `cave-core.js` concentra sin dependencias de navegador la geometría circular de la cámara (`CHAMBER_RADIUS = 9.2`), colisión con deslizamiento frente a estanque central, jardineras y altar (`resolveCircleCaveCollision`), cálculo de foco en mira (`findFocusedCaveItem`) y catálogo de piezas (`CAVE_ITEMS`).
   - `cave3d.js` se carga de forma diferida (`import()` dinámico) desde `js/sanctuary.js` al cruzar el portal norte (`CAVE_PORTAL`) o pulsar `"💎 Cueva"`, construyendo haces de luz desde el tragaluz, el altar con `images/sprites/cave_grotto.png`, orquídeas animadas (`cave_flower.png`) y gemas rotatorias (`cave_gems.png`) sobre pedestales.
2. **Interacción táctil y de escritorio**:
   - Retícula central + raycasting por toque/clic directo, tecla `E` y botón táctil contextual `"✨ Inspeccionar"` junto al joystick izquierdo; cada pieza muestra su nota dedicada, emite un acorde cristalino con *ducking* y persiste su estado (encendida/florecida) y el modo de luz (`Luz de Cristal` / `Luz de Luna`) en `localStorage`.
3. **Música tranquila y melodiosa offline (`scripts/build_sanctuary_audio.py`)**:
   - Se sintetiza `music/cueva-zafiros.mp3` (`32 s` en bucle limpio en modo *Fa Lidio*, arpa celesta, piano suave, campanas y pad cálido normalizados a `-14.9 LUFS` / pico `-2.6 dBFS`) con respaldo procedural instantáneo mientras decodifica el buffer Web Audio.

## Alternativas consideradas
- **Escena interior en Canvas 2D cenital**: descartada porque la experiencia solicitada para la cueva es exploración en primera persona inmersiva.
- **Múltiples `PointLight` por cada gema**: descartado para mantener bajo costo de *shaders* en GPU móvil; se combinan 3 luces globales con halos aditivos ligeros (`SpriteMaterial`).

## Consecuencias
- El Santuario permanece ligero al cargar y solo instancia WebGL de la cueva al entrar al portal, liberando todos los recursos al salir hacia la pradera.
