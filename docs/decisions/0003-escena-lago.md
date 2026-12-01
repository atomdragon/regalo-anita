# 0003 — Tercera escena «Spread Your Wings» y reproductor ASCII compartido

**Estado:** Aceptada
**Afecta:** js/ascii-player.js, js/hachiware.js, js/lakeside.js, js/app.js, index.html

## Contexto
Se añade una tercera escena web usando `video/30278.mp4` (720×1280, 30 fps, 21 s), cuyo arte ASCII ocupa los 864 px superiores mientras que la barra del editor y el código comienzan en `y = 864`. La música provista (`music/Spread Your Wings - Queen.flac`) pesa 101 MB y supera el límite de archivo de GitHub.

## Decisión
Extraer el motor de video silenciado sobre Canvas 2D sincronizado con `<audio>` a `js/ascii-player.js` para reutilizarlo entre Hachiware (recorte `720×800` desde `y = 24`, bucle de 25 s con karaoke) y la escena del lago (recorte `720×864` desde `y = 0`, bucle de 21 s sin subtítulos). Convertir el FLAC a `music/spread-your-wings.mp3` sin portada incrustada e ignorar el FLAC original en `.gitignore`.

## Consecuencias
No se duplica lógica de reproducción, carga diferida ni control de pestaña oculta. El código fuente dentro del MP4 queda fuera del lienzo. El repositorio se mantiene apto para GitHub Pages.
