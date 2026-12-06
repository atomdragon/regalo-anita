# 0005 — Escena interactiva «El Jardín de Mew y Caramelo»

**Estado:** Aceptada
**Afecta:** scripts/build_sprites.py, js/sprite-data.js, js/ambient-music.js, js/sanctuary.js, js/app.js, index.html

## Contexto
Se dispone de las hojas de sprites en `sprite/` (Sailor Venus, Mew, Caramelo, cerezo animado GIF de 17 cuadros, casita pixel-art y flores/pétalos sakura). Se requiere una experiencia a pantalla completa con pantalla inicial de controles antes de comenzar, laberinto encantado con Mew esperando en la salida y un Santuario Celeste con colisión clara y modular.

## Decisión
1. **Pipeline de sprites (`scripts/build_sprites.py`)**: preprocesa todas las hojas e imágenes de `sprite/` hacia PNGs transparentes bajo `images/sprites/` (`sailor_venus.png`, `mew.png`, `puppy.png`, `sakura_tree.png` sin etiqueta `"NEW"`, `doghouse_caramelo.png` sustituyendo `"DOG"` por `"CARAMELO"`, y `sakura_petals.png` sin barra inferior ni marcas) con metadatos en `js/sprite-data.js`.
2. **Pantalla completa y controles iniciales**: `#view-sanctuary` ocupa todo el viewport mediante `ResizeObserver` en `js/sanctuary.js`, presentando un overlay inicial (`#sanctuary-start-overlay`) con los controles antes de iniciar la aventura y dejando solo un HUD mínimo translúcido en las esquinas al comenzar.
3. **Arquitectura de doble capa en el Santuario**:
   - **Capa 1 (Visual)**: cielo, lago con textura animada (`water_ripples.png`) y efecto de salpicadura (`water_splash.png`), muelle, **Barco de los Mugiwara** animado (`mugiwara_ship.png`) con **Luffy** (`luffy_atlas.png`) en cubierta, cerezos animados, casita de Caramelo, isla secreta con la nueva casita celeste de **Cielo** (`doghouse_cielo.png`), flores/pétalos sakura y personajes ordenados por profundidad `Y`.
   - **Capa 2 (Colisión invisible por secciones pequeñas)**: grilla `Uint8Array` de celdas `24×24 px` (`60×45` secciones sobre `1440×1080 px`) diferenciando libre (`0`), sólido (`1`), muelle o cubierta abordable del barco (`2`) y agua nadable (`3`), con opción de depuración visual (`Tecla G`). Al nadar hasta la isla se descubre a **Cielo** («gorda»), y al nadar hacia el barco se puede subir a cubierta junto a **Luffy**.
4. **Audio offline**: síntesis procedural tranquila mediante Web Audio API en `js/ambient-music.js`.
