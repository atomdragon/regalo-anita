# 0007 — Auditoría de `vendor/three/` y presupuesto de carga diferida

**Estado:** Aceptada
**Afecta:** vendor/three/, js/app.js, js/tree.js, js/ascii-player.js, js/maze3d.js, index.html

## Contexto
El proyecto es una aplicación web estática para GitHub Pages y servidor local Python sin bundler ni CDN externo. Al incorporar una segunda escena WebGL en primera persona (el laberinto difícil previo al Santuario Celeste), es crítico mantener `vendor/three/` libre de peso muerto, limitar el costo de GPU en escritorio y móvil, y evitar que escenas secundarias, videos `.mp4` o pistas `.mp3` pesadas bloqueen la entrada inicial en `#view-home`.

## Decisión
1. **Auditoría de `vendor/three/`**:
   - Se conserva únicamente el núcleo necesario (`three.module.js`, `three.core.js`), el control de órbita (`OrbitControls.js` usado por `js/tree.js`) y la cadena de postprocesado efectivamente importada (`EffectComposer.js`, `RenderPass.js`, `UnrealBloomPass.js`, `OutputPass.js`, más sus dependencias transitivas `Pass.js`, `ShaderPass.js`, `MaskPass.js`, `CopyShader.js`, `LuminosityHighPassShader.js`, `OutputShader.js`).
   - Se verifica ausencia de librerías WASM o shaders huérfanos (tras la depuración iniciada en `0006`).
2. **Presupuesto de renderizado 3D**:
   - `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))` en escenas Three.js (`js/tree.js` y `js/maze3d.js`).
   - Desactivar mapas de sombras en mallas estáticas del laberinto y reutilizar geometrías, materiales y mallas instanciadas (`InstancedMesh`) por tipo de pared, suelo y techo.
3. **Carga diferida (*lazy load*) y contrato de ciclo de vida**:
   - `js/app.js` reemplaza las importaciones estáticas de cada escena por carga dinámica `import()` al navegar a la vista correspondiente.
   - `index.html` cambia los `<audio>` secundarios (`#hachiware-audio`, `#lakeside-audio`, `#bridge-audio`) a `preload="none"`.
   - `js/ascii-player.js` difiere la asignación de `clip.src` y descarga de `.mp4` hasta el primer `show(true)` / `load()`.
   - Todas las escenas convergen hacia el contrato `mount(container, sharedState)`, `update(dt, sharedState)`, `dispose()` asegurando limpieza total de listeners, `requestAnimationFrame`, geometrías, materiales, texturas y nodos de audio al desmontar.

## Consecuencias
La carga inicial de `#view-home` evita descargar `Three.js`, videos `.mp4` y pistas `.mp3` de otras vistas, manteniendo compatibilidad total offline y en dispositivos móviles.

## Validación
- Inspección de importaciones transitivas en `vendor/three/addons/`.
- Verificación automatizada en `scripts/test_sanctuary.mjs` (`preload="none"` y cero importaciones estáticas de escenas en `js/app.js`) y comprobación HTTP `200 OK` local de todos los recursos.
- Pendiente verificación manual en navegador interactivo (DevTools Network y ciclos repetidos de montaje/desmontaje WebGL), ya que `chrome_devtools` MCP no estuvo disponible en la sesión.
