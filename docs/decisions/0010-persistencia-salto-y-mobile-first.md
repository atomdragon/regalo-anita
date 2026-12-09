# 0010 — Persistencia local, salto amigable del laberinto, modo mobile y ciclo de vida

**Estado:** Aceptada
**Afecta:** js/shared-state.js, js/maze-core.js, js/maze3d.js, js/app.js, js/hachiware.js, js/lakeside.js, js/sunset-bridge.js, js/ambient-music.js, index.html

## Contexto
El laberinto 3D en primera persona exigía completarse desde cero en cada recarga y ocultaba el botón de entrada directa al Santuario hasta haberlo ganado en la misma sesión de memoria. En teléfonos verticales y horizontales, el encabezado superior ocupaba altura útil, la mira táctil podía acumular vibración vertical y el cambio rápido entre escenas requería garantizar cero pistas `.mp3` solapadas o listeners huérfanos.

## Decisión
1. **Persistencia segura en `localStorage` (`js/shared-state.js`)**:
   - Guardar bajo la clave `rincon-celeste-state-v1` el estado `mazeCompleted`, `mazeUnlockedAt`, las luces/orquídeas encendidas de la cueva (`caveOrnaments`) y el progreso del Jardín Zen (`zenGarden`), con degradación silenciosa ante modo privado o JSON inválido y adaptador inyectable para pruebas unitarias en Node.
2. **Salto del laberinto visible y sin fricción (`index.html`, `js/sanctuary.js`)**:
   - Mostrar desde el primer momento `"🌸 Ir directo al Santuario"` tanto en la tarjeta de bienvenida como en el HUD superior durante el laberinto (`#maze-skip-btn`).
   - Cuando `mazeCompleted === true`, mostrar además accesos directos al Santuario, a la Cueva de Zafiros y al Jardín Zen para visitas futuras.
3. **Ergonomía mobile-first (`js/maze-core.js`, `js/maze3d.js`, `index.html`)**:
   - Viewport `viewport-fit=cover` y ocultamiento automático de `<header>` en modo santuario sobre pantallas táctiles/compactas (`<= 850px` o *landscape* bajo), conservando `"🏠 Menú"` dentro del HUD con `safe-area-inset`.
   - Curva exponencial con zona muerta (`applyStickCurve`), amortiguación vertical en arrastre táctil (`computeTouchLookDelta`), botón de giro rápido `180°`, interruptor táctil de carrera, texturas `64×64` y `pixelRatio <= 1.35` en móvil con ajuste adaptativo si `dt > 0.042`.
4. **Ciclo de vida unificado y ducking `.mp3` (`js/app.js`, `js/ambient-music.js`)**:
   - Estandarizar `mount`/`show`/`dispose` en todas las escenas (incluyendo `sunset-bridge.js`, `hachiware.js` y `lakeside.js`), detener cualquier `<audio>` activo al cambiar de vista y enrutar música ambiental a través de `duckGain` + `limiterNode` para atenuar limpiamente ante efectos y cambios de subescena.

## Alternativas consideradas
- **Ocultar el botón de salto hasta fallar varios intentos**: descartado para evitar frustración si quien juega en móvil prefiere explorar directamente el santuario.
- **Un único elemento `<audio>` compartido por toda la web**: descartado para preservar las líneas de tiempo independientes y subtítulos de `hachiware`, `lakeside` y `bridge`, deteniendo explícitamente los elementos salientes en `app.js`.

## Consecuencias
- Quien visite por primera vez puede jugar el laberinto completo o saltar al santuario sin bloqueo, y tras completarlo la página recuerda su logro al recargar.
- Las escenas WebGL y `.mp3` se limpian determinísticamente al navegar entre vistas.
