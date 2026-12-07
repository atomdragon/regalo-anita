# 0009 — Laberinto difícil estilo FNAF y transición gradual al Santuario Celeste

**Estado:** Aceptada
**Afecta:** js/maze-core.js, js/maze3d.js, js/sanctuary.js, js/ambient-music.js, index.html, scripts/test_sanctuary.mjs

## Contexto
El recorrido previo hacia Mew en `#view-sanctuary` utilizaba un laberinto 2D cenital sencillo con un desvanecimiento plano de `1.45 s`. Se busca elevar la experiencia con un laberinto difícil y tenso en primera persona 3D inspirado en *FNAF* que haga más significativo y emotivo el reencuentro con **Mew** y la llegada al **Santuario Celeste** junto a Sailor Venus, Caramelo, Cielo, Luffy y Mateo.

## Decisión
1. **Máquina de estados y dificultad (`js/maze-core.js`)**:
   - Estados explícitos: `INTRO_TENSION` → `EXPLORING` ↔ `ALERT_PROXIMITY` → `JUMPSCARE_FAIL` (reinicio del intento) y hacia la meta `MEW_FOUND` → `TRANSITION_TO_SANCTUARY` → `SANCTUARY_ACTIVE`.
   - Laberinto `19×19` con bifurcaciones, callejones sin salida y pequeños bucles evasivos, garantizando solución mediante BFS.
   - Linterna (`SpotLight`) con batería (`0–100%`), parpadeo bajo umbral y modo emergencia tenue al agotarse; el movimiento rápido y la luz incrementan el alcance de detección de la entidad acechadora.
   - Si la amenaza atrapa al jugador (`JUMPSCARE_FAIL`), se dispara estática intensa + golpe `.mp3` corto (`< 1.2 s`) + reinicio limpio al inicio del laberinto con batería y amenaza restablecidas.
2. **Controles en primera persona y colisión (`js/maze3d.js` + `js/maze-core.js`)**:
   - Escritorio: `WASD`/flechas, `Shift` correr, `F` o clic derecho para linterna, *Pointer Lock* al hacer clic con respaldo de arrastre del ratón.
   - Móvil: joystick táctil inferior izquierdo, arrastre en pantalla para rotar cámara y botón táctil de linterna, con `touch-action: none` en el lienzo.
   - Colisión círculo-AABB con deslizamiento suave en paredes y esquinas.
3. **Encuentro con Mew y transición gradual (`3000 ms`, `smoothstep`)**:
   - Al alcanzar la meta (`MEW_FOUND`), se corta la niebla hostil y la estática, se ilumina a Mew (`images/sprites/mew.png`) con luz cálida/celeste y mensaje de recompensa (`~1.8 s`).
   - En `TRANSITION_TO_SANCTUARY`, se interpola con `smoothstep` posición y `quaternion` de cámara desde primera persona hacia plano elevado del santuario, color/densidad de niebla e iluminación hacia la paleta celeste, opacidad de viñeta/estática hacia `0` y *crossfade* de audio `.mp3` hacia el piano del santuario. Al completar la curva, `maze3d.dispose()` libera recursos WebGL y entrega el control único a `SANCTUARY_ACTIVE` en `js/sanctuary.js`.

## Validación
- Pruebas en `node --test scripts/test_sanctuary.mjs` (`11/11` aprobadas) cubriendo generación BFS `19×19`, colisión círculo-AABB con deslizamiento, batería, detección/jumpscare y transición completa `INTRO_TENSION` → `SANCTUARY_ACTIVE`.
- Sintaxis verificada con `node --check` en todo `js/*.js` y `py_compile` en `scripts/*.py`.
- Pendiente validación manual interactiva en navegador de escritorio y móvil (`serve.py` → `http://localhost:8080/index.html`) para comprobar render WebGL, audio en tiempo real y tacto de controles.
