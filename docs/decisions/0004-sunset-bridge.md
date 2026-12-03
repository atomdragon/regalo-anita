# 0004 — Escena interactiva «Sunset Bridge» en trama halftone

**Estado:** Aceptada
**Afecta:** sunset_bridge.py, menu.py, js/sunset-bridge.js, js/app.js, index.html

## Contexto
Se partió de un prototipo independiente (`test.py`) que renderiza en Pygame + NumPy un puente colgante al atardecer mediante trama de puntos *halftone*. A diferencia de Hachiware y Spread Your Wings, esta escena es completamente procedural e interactiva en tiempo real (arrastre del sol, tamaño de celda, glow, tráfico y lancha), sin video pregrabado. La pista provista (`music/Under Pressure - Queen, David Bowie.flac`) pesa 49.3 MB e incluye portada incrustada de 1417×1417.

## Decisión
Reemplazar `test.py` por `sunset_bridge.py` con física desacoplada del renderizado (`step_world`), vectorización del reflejo acuático y caché de malla *halftone* (`HalftoneCache`), e integrarlo en `menu.py` bajo `main(standalone=False)`. En la versión web se implementa como motor Canvas 2D independiente en `js/sunset-bridge.js` usando máscaras *halftone* cuantizadas sobre `ImageData` y composición aditiva ligera para el *glow*, enlazado como cuarta vista (`Tecla 4`). Para el audio se convierte el FLAC a `music/under-pressure.mp3` sin portada incrustada (5.6 MB), sincronizado con la pausa/reinicio/silencio en Pygame (`pygame.mixer.music`) y mediante `<audio id="bridge-audio">` en Web, ignorando el FLAC original en `.gitignore`.

## Consecuencias
Ambas versiones comparten la misma geometría, paleta dinámica según elevación del sol, pista musical en bucle y controles interactivos sin añadir archivos de video ni dependencias externas. La cuadrícula de tarjetas del inicio Web se ajusta a 2×2 en escritorio para equilibrar las cuatro escenas.
