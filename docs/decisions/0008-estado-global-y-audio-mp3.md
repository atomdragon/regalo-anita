# 0008 — Estado global centralizado y pipeline de audio `.mp3` sin saturación

**Estado:** Aceptada
**Afecta:** js/shared-state.js, js/app.js, js/ambient-music.js, js/sanctuary.js, js/maze3d.js, scripts/build_fnaf_audio.py, music/

## Contexto
Con la separación entre el laberinto 3D en primera persona y el Santuario Celeste 2.5D, mantener estado de navegación, progreso del laberinto, modo de entrada y estado de audio acoplado dentro de `sanctuary.js` o `app.js` dificulta las pruebas unitarias, el intercambio limpio de escena y la prevención de fugas de memoria. Asimismo, los efectos de tensión y *jumpscare* derivados de `video/FNAF In Real Time - All Jumpscares.mp4` (`31 MB`, `123 s`) requieren audio nítido sin cargar el video completo ni producir *clipping* en audífonos o parlantes de teléfono.

## Decisión
1. **Estado global centralizado (`js/shared-state.js`)**:
   - Exponer un almacén único desacoplado con: `activeScene`, `audioState`, `mazeProgress` (`state`, `attempts`, `battery`, `emergencyDim`, `flashlightOn`, `threatProximity`, `alertActive`, `hintCooldown`, `completed`, `transitionProgress`) e `inputMode` (`keyboard-mouse` | `touch`).
   - Proveer suscripción con función `unsubscribe` para sincronizar HUD y escenas sin referencias circulares.
2. **Pipeline de audio `.mp3` normalizado (`scripts/build_fnaf_audio.py`)**:
   - Extraer exclusivamente recortes cortos y convertirlos a `.mp3` (`44.1 kHz`, `128–160 kbps`): `music/fnaf-jumpscare.mp3` (`< 1.2 s`) y `music/fnaf-tension.mp3` (bucle ambiental compacto).
   - Normalizar picos entre `-1.5 dBTP` y `-1.0 dBTP` aplicando `loudnorm` + `alimiter` suave en FFmpeg; el video fuente `.mp4` permanece fuera de la carga web.
3. **Mezcla por `GainNode` y limitador Web Audio (`js/ambient-music.js`)**:
   - Cargar buffers `.mp3` de forma diferida al entrar al laberinto, con respaldo procedural si `fetch` no está disponible.
   - Separar buses (`tensionBus`, `jumpscareBus`, `musicBus`, `sfxBus`) protegidos por un `DynamicsCompressorNode` antes de `masterGain`, aplicando rampas suaves (`setTargetAtTime` / `linearRampToValueAtTime`) para evitar chasquidos en *crossfades* y pausas.

## Validación
- Pruebas unitarias de `js/shared-state.js` y degradación segura de `js/ambient-music.js` en `scripts/test_sanctuary.mjs` (`11/11` aprobadas).
- Medición `ffmpeg -af ebur128` confirmando `fnaf-jumpscare.mp3` (`1.05 s`, `Peak: -1.1 dBFS`, `22,612 bytes`) y `fnaf-tension.mp3` (`9.60 s`, `Peak: -5.3 dBFS`, `154,687 bytes`).
