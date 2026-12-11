# 0014 — Camarote 3D del Barco de los Mugiwara con Portgaz D. Ace

**Estado:** Aceptada
**Afecta:** js/obj-mtl-loader.js, js/ship-core.js, js/ship3d.js, js/sanctuary.js, js/shared-state.js, js/ambient-music.js, js/app.js, index.html, images/sprites/portgaz-d-ace/, scripts/test_sanctuary.mjs

## Contexto
El Santuario Celeste ya cuenta con **Luffy** (el perro capitán) sobre la cubierta del Barco de los Mugiwara en el lago. Se incorpora el modelo 3D de **Portgaz D. Ace** (`images/sprites/portgaz-d-ace/`) para que, al interactuar con Luffy, aparezca un diálogo con un botón para entrar al interior del barco en una escena 3D en primera persona y leer una dedicatoria especial de Ace.

## Decisión
1. **Cargador offline Wavefront OBJ+MTL (`js/obj-mtl-loader.js`)**:
   - Siguiendo el presupuesto estricto de `vendor/three/` (ADR-0007) y sin dependencias de red, se extrae únicamente `ace.obj` y `ace.mtl` desde `images/sprites/portgaz-d-ace/source/PlayStation 3 - One Piece Pirate Warriors - Portgaz D Ace.zip` hacia `images/sprites/portgaz-d-ace/model/` reutilizando las 6 texturas ya presentes en `images/sprites/portgaz-d-ace/textures/`.
   - El cargador parsea geometría triangular y materiales en ES Modules sobre `three.module.js`, asigna un tono oscuro a la superficie sin mapa difuso (`surface_15`), relaja suavemente los brazos desde la pose T original mediante deformación en hombros y codos, y registra geometrías, materiales y texturas para su liberación completa en `dispose()`.
2. **Núcleo puro + vista WebGL (`js/ship-core.js` + `js/ship3d.js`)**:
   - `js/ship-core.js` concentra sin dependencias de navegador las dimensiones del camarote, colisiones AABB con deslizamiento, detección de foco (`portgaz_ace`, `ace_scroll`, `meramera_brazier`, `luffy_hat_crate`, `exit_door`) y la constante `ACE_DEDICATION`.
   - `js/ship3d.js` se carga bajo demanda mediante `import()` dinámico desde `js/sanctuary.js`, recreando el camarote de madera con ojos de buey, estandarte Mugiwara, brasero *Mera Mera*, sombrero de paja sobre barriles, chispas flotantes y Portgaz D. Ace en 3D con iluminación acotada a 3 luces globales.
3. **Flujo con Luffy (perro capitán) y dedicatoria (`js/sanctuary.js`, `index.html`)**:
   - Al interactuar con Luffy en cubierta (`E` o toque/clic), Luffy ladra feliz y abre su diálogo con el botón **«🚪 Entrar al camarote»** (y un acceso contextual en el HUD sobre cubierta).
   - Al interactuar con Ace o con la bitácora dentro del camarote se abre `#ace-dedication-modal` con el mensaje dedicado, disparando `playDedicationSfx()` y persistiendo `shipCabin` (`aceMet`, `dedicationRead`) en `js/shared-state.js`.

## Consecuencias
- `vendor/three/` permanece limpio sin loaders externos y el archivo `.zip` fuente en `portgaz-d-ace/source/` se conserva intacto.
- Toda la experiencia del camarote 3D se carga únicamente cuando la usuaria decide entrar con Luffy y libera todos los recursos WebGL al volver a cubierta.

## Referencias
- [0007 — Auditoría de `vendor/three/` y presupuesto de carga diferida](0007-vendor-three-y-carga.md)
- [0011 — Invernadero / Cueva de Zafiros en primera persona 3D](0011-cueva-zafiros-primera-persona.md)
- [0013 — Vivero Acuático 3D de Ana](0013-vivero-3d-ana.md)
