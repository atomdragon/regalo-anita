# 0012 — Jardín Zen interactivo celeste y cierre emocional

> ⚠️ **REEMPLAZADA.** Esta decisión fue sustituida por [ADR-0013](0013-vivero-3d-ana.md). No aplicar este diseño al código actual; consultar `0013` para el enfoque vigente. Este documento se conserva únicamente como referencia histórica.

**Estado:** Reemplazada por 0013
**Afecta (histórico):** js/zen-core.js, js/zen-garden.js, js/sanctuary.js, js/ambient-music.js, scripts/build_sprites.py, scripts/build_sanctuary_audio.py, index.html

## Contexto
Como complemento calmo dentro del Santuario, se busca un Jardín Zen interactivo y responsivo donde rastrillar arena celeste con el dedo o cursor y despertar brotes temáticos inspirados en sus gustos (**Celeste**, **Chiikawa / Hachiware**, **Queen**, **Morat** y **K-pop**), integrando las imágenes aportadas (`dream-8bit-forlorn.gif` e `images.jpeg`) sin inflar el peso de carga inicial.

## Decisión
1. **Optimización de sprites en compilación (`scripts/build_sprites.py`)**:
   - En lugar de cargar `dream-8bit-forlorn.gif` (`5.7 MB`), se muestrean 12 cuadros a `220×220 px` con paleta cuantizada y borde circular suave hacia `images/sprites/zen_forlorn.png` (`~46 KB`), y se empaqueta `images.jpeg` en `images/sprites/queen_vinyl.png` (`~28 KB`), conservando intactos los archivos originales.
2. **Lienzo de arena celeste y brotes (`js/zen-core.js` + `js/zen-garden.js`)**:
   - Grilla de altura `160×100` (`Float32Array`) actualizada solo al rastrillar (`stampRakeSegment` con 5 dientes paralelos perpendiculares al trazo) y sombreada a un `canvas` auxiliar celeste para renderizado fluido en móvil vertical y horizontal.
   - Zona superior derecha dedicada al estanque sereno animado (`zen_forlorn.png`) y 5 brotes colocables e interactivos vinculados a `music/hitorigotsu.mp3` (Chiikawa), `music/spread-your-wings.mp3` / `under-pressure.mp3` (Queen), `music/morat-motif.mp3` (Morat), `music/kpop-motif.mp3` (K-pop) y piano celeste (Celeste) con ganancia pareja.
3. **Persistencia y cierre emocional**:
   - Los surcos, brotes colocados y temáticas exploradas se guardan en `localStorage`; al explorar al menos 3 temáticas distintas se desbloquea la tarjeta dedicatoria final (`#zen-dedication-modal`) dedicada a Anita.

## Alternativas consideradas
- **Simulación de arena en 3D con malla dinámica de vértices**: descartada para privilegiar precisión táctil al rastrillar con un dedo en pantallas pequeñas y menor consumo de batería.

## Consecuencias
- El Jardín Zen se carga bajo demanda al cruzar el portal sur del Santuario (`ZEN_PORTAL`) o desde los accesos directos del HUD, recuerda la composición decorada entre sesiones y ofrece un cierre emotivo reutilizable.
