# WAKALITO SOUND

Aplicación web estática con Jungle, MIDI y VJ Game. No necesita compilación ni servidor de aplicaciones.

## Publicar en GitHub Pages

1. Sube el contenido de esta carpeta a la raíz de un repositorio.
2. En Settings > Pages selecciona Deploy from a branch, rama main y carpeta / (root).
3. Abre la dirección HTTPS publicada. Se incluye .nojekyll para servir todos los archivos estáticos.

No abras index.html con file://: los módulos, el AudioWorklet y los permisos de audio necesitan un servidor.
Para uso local en Windows puedes ejecutar el lanzador incluido o python servir.py.

## iOS y Android

En móvil solo se habilita Jungle para finger drumming. El título y los pads están compactados; el visor tiene proporción 1.12:1 para reducir su altura. Los pads se muestran en una rejilla 4×4. Pulsa Activar audio para empezar. Junto a Wakalito hay cuatro faders verticales: Reverb y Delay a la izquierda, Filtro y Feedback a la derecha. El botón inferior derecho pausa y reanuda el audio conservando la posición; no hay botón de golpe en Jungle. Desliza en la parte central del visor para mover el encuadre; la cámara vuelve al movimiento automático tras 1.8 segundos sin swipe.

Se reduce la densidad de render a un máximo de 1x en pantallas táctiles. Los controles Resolución de render y Glow wire siguen disponibles. La pantalla completa tiene una alternativa dentro de la página. AudioWorklet necesita HTTPS o localhost en el mismo dispositivo.

VJ Game y MIDI solo están disponibles en escritorio por ahora. VJ permite micrófono, compartir audio cuando el navegador lo soporta o cargar un archivo. La integración con playlists de Bandcamp queda pendiente para otra versión.

## MIDI

En Jungle o MIDI selecciona Mando PS4 o MIDI pad/teclado. Activa MIDI, elige la entrada y ajusta el octavador. La cuadrícula MIDI muestra notas altas arriba y bajas abajo.
Mapear CC permite pulsar el nombre del control y mover una perilla; Salir del mapeo restaura su uso normal.
Los controles incluyen Reverb, Delay, Filtro, Feedback, Bitcrusher, Tempo y Volumen.

## Archivos

Se incluyen los scripts, modelo GLB, WAV, recursos, librería Three.js y lanzadores del proyecto.
Los MP4 de esta copia se comprimen a H.264/yuv420p con faststart y resolución máxima de 640 px, 24 FPS, duración máxima de 20 segundos y sin audio. Los originales del proyecto principal se conservan.
README-original.md conserva la documentación anterior; algunas instrucciones allí corresponden a versiones previas.
El contenido de work/ y las carpetas de Git no se incluyen en la entrega.

## Validación

Se comprueban sintaxis JavaScript, referencias locales y reproducción web en el entorno disponible. Las verificaciones con tamaños de pantalla móviles no sustituyen una prueba física en iPhone y Android.

La forma de onda usa mezcla screen. La perilla inferior izquierda del visor controla Tempo (90–220 BPM); desliza para girarla. Bitcrusher sustituye al segundo control de reverb: el eje Y del touchpad y su CC conservan la asignación, ahora con reducción de bits y de frecuencia de muestreo. El slider Bitcrusher del panel Jungle controla el mismo efecto. Al 0 % queda desactivado.

El control Bitcrusher muestra 0–100 %, con intensidad interna limitada al 75 % del efecto original en su valor máximo.
