# WAKALITO SOUND

En Windows, haz doble clic en **Abrir WAKALITO SOUND.exe**. El lanzador abre la aplicación en el navegador predeterminado y sirve los recursos desde la misma carpeta. Mantén abierta su ventana mientras lo usas. **Iniciar Wakalito.cmd** abre el mismo lanzador.

Para mover la aplicación a otra computadora, copia la carpeta completa. Conserva junto al ejecutable el modelo GLB, los WAV y las subcarpetas de recursos, incluidas `assets`, `fondos` y `vendor`. Para usar MIDI o capturar audio de otra pestaña, abre la URL que indica el lanzador en Chrome o Edge.

## Mando

Conecta el mando de PS4 y pulsa un botón para que el navegador lo detecte. En MIDI, el stick izquierdo mueve la cámara y envía CC 20 y 21 al mismo tiempo. El stick derecho envía CC 22 y 23. Puedes editar los cuatro números de CC, la inversión y la zona muerta. El envío del stick izquierdo se puede desactivar desde los ajustes. En MIDI, L3, X y R3 también seleccionan izquierda, centro y derecha sin interrumpir sus pads.

El visor arranca con el encuadre central. X orbita ±65° e Y ±34°, con zona muerta inicial del 14 %. Puedes ajustar la amplitud hasta ±85° en horizontal y ±55° en vertical. La cámara interpola desde el encuadre seleccionado, se mantiene dentro del arco frontal y vuelve a ese encuadre cuando sueltas el stick. Los tres controles de encuadre están en **Cámara y animación**. Allí también puedes regular el ojo de pez, la reacción al audio y la velocidad del rig, que empieza en 1.65×. El peso máximo de bighead es 4. Horns y bignose llegan a 2. Lil head, wow 1 y wow 2 llegan a 1.5. Todos parten de un sostén de 180 ms y una caída de 220 ms. **↓** activa `damage` y **OPTIONS + ↑** activa `idle`. Los botones frontales responden al instante. También puedes tocar los pads en pantalla, con Espacio o con Enter al enfocarlos.

## Ableton Live y loopMIDI

1. Crea en loopMIDI los puertos **Wakalito a Live** y **Live a Wakalito**. Pulsa **Activar MIDI** en la app y comprueba los selectores de salida y entrada respectivamente.
2. En las preferencias MIDI de Live, activa **Track** en la entrada **Wakalito a Live**. Selecciona esa entrada en una pista con Drum Rack y usa monitorización **In** o arma la pista con **Auto**. Activa **Remote** en esa entrada para usar MIDI Map. Selecciona el modo **MIDI** para usar MIDI Map con los cuatro ejes.
3. Para disparar los visuales desde Live, activa **Track** en la salida **Live a Wakalito**. En una pista MIDI independiente selecciona ese puerto como salida. Envía el clip desde esa pista. Mantén el retorno de las notas tocadas en directo fuera de ese puerto para evitar disparar cada reacción visual dos veces.
4. **Octava −/+** transpone las notas de salida cada 12 semitonos. Las notas MIDI que recibe la app conservan su asignación base. **Editar pads y CC de entrada** guarda las asignaciones en el navegador.

## Diagnóstico de salida

Selecciona en **Salida** el puerto que escucha Live, por ejemplo **loopMIDI Port 1**. Para probar solo la salida puedes dejar **Entrada** en **Sin entrada**. El botón **Enviar nota 60** envía en el canal 1 un Note On con velocidad 110 y lo libera a los 200 ms. Con el preset y octava 0, el pad **bighead** y el botón **X** también envían nota 60 con velocidad 110 y la liberan al soltar. Los toques de menos de 30 ms tienen una duración MIDI mínima para que el Note On y el Note Off no salgan juntos. El historial muestra el origen, puerto y canal de cada envío. Los CC tienen su propio historial.

Para verificar el recorrido hasta Live, arma una pista MIDI vacía, elige ese puerto y **All Channels**, pon el monitor en **Auto** y graba tres pulsaciones de X. El clip debe contener tres notas Do3 (MIDI 60). Si el historial de la web muestra los tres pares de Note On y Note Off, comprueba que Live esté grabando desde el mismo puerto que aparece en ese historial.

## Modo Jungle en el navegador

1. La app abre en **Jungle** a 175 BPM. Pulsa **Activar audio** para empezar con el chop de dance o toca un pad para elegir el sonido inicial. Se carga `669926__harrisonlace__break_venetian_175bpm.wav`. Puedes elegir otro WAV de 175 BPM en el selector. El nombre del archivo cargado aparece junto al estado del banco.
2. Los diez pads de animación lanzan un chop en bucle. Otro chop entra en el próximo límite de compás o al final de la frase, lo que ocurra primero. Repetir el pad activo lo reinicia al instante. **Stop** o **START/OPTIONS** sin combinación detiene la frase. Las colas de reverb y delay siguen sonando. Los seis pads de shape keys disparan kick o tarola encima del loop. El editor permite cambiar el sonido, el botón y la nota MIDI.
3. La rejilla de origen es de 175 BPM. El audio arranca a 175 BPM. Los diez clips de animación arrancan a 1.65×, se reproducen en bucle y tienen un control independiente de velocidad. BPM controla el loop y el delay a corcheas con puntillo. Desliza horizontalmente para cambiar entre 80 y 220 BPM y verticalmente para cambiar la reverb en Jungle. X + arriba dispara el chop 09 y X + abajo el 10. En Jungle, el clic del touchpad o R3 inicia una vuelta de cámara. El stick izquierdo controla la reverb en X y la cantidad de delay en Y. La reverb toma el mayor valor entre el stick y el touchpad. El stick derecho controla el filtro en X y el feedback en Y. El diagnóstico del touchpad indica por separado si se recibió el clic y si se recibieron coordenadas. El stick derecho controla la interferencia visual en X y el retardo RGB en Y, además de sus efectos de audio. El botón Tap de la interfaz sigue disponible. **Conectar touchpad PS4** permite leer la posición del dedo por WebHID en navegadores compatibles.
4. **OPTIONS + ↑/↓** dispara idle/fall. **OPTIONS + L1/R1** mueve la cámara. En Jungle, los graves desplazan el encuadre a la izquierda y los agudos a la derecha. El centro se recupera con una mezcla equilibrada o un silencio sostenido. El selector permite desactivar esta respuesta. R1 muestra la malla normal. L1 infla y deforma la malla en 3D mientras está pulsado. En Jungle, el ruido de ola se sostiene y se desvanece durante medio segundo después de soltar L1. Los transientes muy graves producen un desenfoque breve. En Jungle y MIDI, los videos se alternan durante un destello de 100 ms por secuencia de estrobo. El fondo vuelve a negro al acabar el destello. Tras cuatro segundos sin tocar los pads, el rig alterna `running final` y `dance` cada ocho segundos mientras el chop sigue sonando.
5. El estrobo de MIDI y Jungle alterna gris, negro, gris y negro, a 100 ms por fase. El umbral inicial es de cuatro pulsaciones en 600 ms. En Jungle también puede dispararlo la saturación de la mezcla. Hay al menos 1.35 s entre comienzos de secuencia y se puede apagar desde **Controles**.

## Prueba jungle

Programa un compás a 170 BPM en una cuadrícula de semicorcheas. Selecciona `dance` con el pad o envía MIDI 68 antes de iniciar el bucle. Usa el mismo patrón para el Drum Rack y para la pista de visuales. Las posiciones cuentan de 1 a 16.

| Pasos | Nota MIDI | Acción |
| --- | ---: | --- |
| 1, 7, 11 | 60 | Kick y bighead |
| 5, 13 | 61 | Tarola y horns |
| 4, 12 | 62 | bignose |
| 8 | 63 | lil head |
| 14, 16 | 64 | wow 1 |
| 15 | 65 | wow 2 |

El GLB original incluye los seis morphs y los diez clips del preset. También exporta `death_dark wakalito`, `idle 1_dark wakalito` y `walk_dark wakalito`. El encuadre se calcula una vez a partir de `idle` con los morphs en cero.


## Modo VJ Game

Selecciona VJ Game y pulsa **Compartir audio**. Para usar YouTube Music en la misma laptop, abre la música en otra pestaña, elige esa pestaña en el selector del navegador y activa la casilla de compartir audio. Si el navegador ofrece audio del sistema, también puedes compartir la pantalla con esa opción. **Micrófono o entrada de línea** usa la entrada predeterminada del equipo. El audio se analiza localmente y no se duplica en el visor. **Detener captura** o cambiar de modo libera la fuente.

El recorrido alámbrico avanza automáticamente. Usa las flechas para cambiar de carril y Espacio dos veces para el doble salto. El tempo estimado influye en la velocidad, y la malla y los destellos de video responden a la música. Cada 16 kicks detectados la cámara gira alrededor de Wakalito. Al caer, la cámara completa dos vueltas en cuatro segundos y la carrera continúa en otra pista. Puedes recoger chakanas y rodar con Círculo. L1 activa la malla deformada y R1 la malla normal. Ajusta Sensibilidad del audio para entradas débiles o fuertes.
