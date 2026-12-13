# El enlace directo

<sub>[English](../direct-link.md) · [Tiếng Việt](../vi/direct-link.md) · [简体中文](../zh-CN/direct-link.md) · [日本語](../ja/direct-link.md) · [한국어](../ko/direct-link.md) · **Español** · [Português (Brasil)](../pt-BR/direct-link.md) · [Deutsch](../de/direct-link.md) · [Français](../fr/direct-link.md)</sub>

Cuando la red lo permite, el teléfono y la computadora se comunican directamente por un canal de datos WebRTC. El enlace está activado de forma predeterminada, es gratuito y no requiere cuenta, servidor ni abrir puertos en el router. Si deja de funcionar, Afar vuelve al relay automáticamente. Esta guía está dirigida tanto a quienes usan Afar como a los agentes que trabajan en el proyecto.

## Cómo funciona

- **Los mismos mensajes por una ruta más corta.** Por el canal viajan los mismos sobres cifrados de extremo a extremo que pasarían por el relay. El relay pone en contacto ambos dispositivos y conserva el buzón para cuando la app del teléfono está cerrada.
- **Sin otro servidor.** El teléfono propone la conexión por el canal cifrado de vinculación, con los nuevos tipos de mensaje `rtc.offer`, `rtc.answer`, `rtc.ice` y `rtc.bye`. El relay no necesita cambios. Sirve tanto el compartido como uno propio o el que se ejecuta en esta computadora (`afar-core relay serve`). Cada extremo obtiene sus direcciones locales (candidatos de host) y consulta la pública en un servidor STUN gratuito: `stun.cloudflare.com:3478` o, como alternativa, `stun.l.google.com:19302` de Google.
- **Ambos extremos inician la comunicación.** Ninguno tiene que abrir un puerto en el router ni necesita una VPN. Con ICE, cada extremo envía paquetes de comprobación al otro. Esto abre una ruta a través de la mayoría de los routers domésticos y de oficina.
- **En la computadora**, la sesión que tiene asignada la conexión al relay inicia `afar-core direct` al recibir la primera oferta. Es otro modo de ejecución del mismo programa auxiliar. Como el mod no tiene sockets propios, pasa las ofertas al programa auxiliar y lee los sobres del teléfono en su salida. El programa auxiliar se detiene en cuanto termina la sesión que lee esa salida (se cierra su stdout). También se detiene si pasan dos minutos sin que ninguna sesión se comunique con él. Así, una sesión cuyo motor está ocupado un minuto conserva sus enlaces.

## Cambio entre el enlace y el relay

La comunicación comienza por el relay. Afar usa el enlace en cuanto se abre y lo abandona en cuanto deja de funcionar. Al cambiar de ruta, ningún mensaje se pierde ni se entrega dos veces.

- Cada mensaje lleva el número de secuencia que le asigna el emisor. El receptor guarda el número más alto de cada bloque. Si un mensaje llega después de otro posterior del mismo bloque, lo descarta. Por eso importa el orden entre ambas rutas.
- **Paso al enlace directo.** Mientras el enlace se establece o está abierto, el emisor guarda lo que ha enviado por el relay hasta que el receptor confirma la recepción por el enlace. Cuando se abre el enlace, el emisor envía primero esos mensajes pendientes, en orden, y después los nuevos. Las copias del relay que llegan más tarde se descartan como duplicados. Se guardan como máximo 512 mensajes y 256 KiB. Si alguno de los más antiguos queda fuera de ese límite, el emisor espera la confirmación o deja pasar 60 segundos antes de cambiar de ruta. Si el enlace directo está desactivado o no se prevé abrir uno, no guarda copias.
- **Vuelta al relay.** El emisor también guarda los mensajes enviados por el enlace hasta recibir la confirmación. Si el enlace se cierra, pasa 8 segundos en silencio, acepta mensajes sin confirmar ninguno durante 10 segundos o falla una escritura, el emisor reenvía por el relay solo los mensajes pendientes, en orden y antes de los nuevos. Un enlace que falla no se reutiliza. El nuevo tiene otro identificador.
- **El emisor actúa aunque no haya mensajes nuevos.** Si quedan mensajes sin confirmar en el enlace, la computadora comprueba su estado cada 2 segundos. Así puede reenviarlos por el relay en cuanto detecta que el enlace se ha cerrado o bloqueado. Antes de darlo por bloqueado, lee en el programa auxiliar las últimas confirmaciones del teléfono. Una pausa entre mensajes no corta el enlace. Si el teléfono recupera su conexión al relay, deja en el enlace directo los mensajes que todavía esperan confirmación por esa vía.
- **Cambios de red.** Al pasar de Wi-Fi a datos móviles o cambiar de dirección, se reinicia ICE en el mismo enlace. Si hay otra ruta, el canal sigue abierto. Ambos extremos cuentan el reinicio como señal de actividad del otro. Tras 4 segundos sin noticias del teléfono, el programa auxiliar indica que no hay actividad. La computadora vuelve a consultar el relay con frecuencia para recibir a tiempo la nueva oferta del teléfono. El programa auxiliar cierra el enlace a los 15 segundos de silencio, y el teléfono abandona el intento a los 8. **Si la página deja de estar visible** al bloquear la pantalla, cambiar de app o pasar a segundo plano en iOS, el teléfono envía de inmediato un mensaje de cierre. Entonces vuelven a usarse las notificaciones push. Al volver a la app, si el teléfono ha tenido noticias de la computadora en los últimos 15 minutos, intenta conectar de nuevo en cuanto se restablece la conexión al relay, sin esperar la respuesta a su ping.
- **Establecimiento de la conexión.** El teléfono envía su oferta en cuanto obtiene el primer candidato que el programa auxiliar puede usar, o como máximo 1,5 segundos después de iniciar el intento. Puede usar un candidato STUN o TURN. El programa auxiliar omite los candidatos de host del teléfono porque son nombres mDNS. Los demás candidatos se envían después en mensajes `rtc.ice`. Los candidatos de un reinicio de ICE se incluyen en la oferta de reinicio y nunca se envían antes. El programa auxiliar contesta cuando recibe la respuesta STUN de IPv4, cuando han respondido todas las familias de direcciones o al cabo de 1,2 segundos. En un equipo que usa ambas familias, una respuesta IPv6 por sí sola no interrumpe la espera. Así el equipo puede ofrecer también su dirección IPv4 pública.
- **Reintentos.** Después de un fallo, el teléfono espera 10 segundos para volver a intentarlo, y después 1, 5 y 30 minutos. Si la computadora indica que el enlace está desactivado o que no hay programa auxiliar, el teléfono vuelve a preguntar a los 10 minutos. Si falta aceptar el programa auxiliar en la computadora (AFAR_CORE_BIN designa un programa que nadie ha aceptado en `/afar`), espera solo un minuto. Así, el enlace se abre alrededor de un minuto después de elegir **Use it**. El teléfono solo intenta establecer el enlace con una computadora que haya dado señales de actividad en el último minuto.
- **El buzón sigue en el relay.** Los mensajes para un teléfono con la app cerrada, las decisiones que esperan hasta una semana y todas las ofertas y respuestas siguen pasando por el relay. Las decisiones sobre permisos siempre pasan por él, incluso con el enlace abierto. Así se conservan en el buzón y mantienen su orden respecto a las actualizaciones de la sesión.
- **La computadora consulta el relay con menos frecuencia.** Mientras todos los teléfonos con la app abierta tengan un enlace activo, el mod mantiene el ritmo de menor actividad: una consulta cada 15 segundos mientras trabaja una sesión, en vez de cada 3. Recupera el ritmo rápido en cuanto un enlace deja de responder o se cierra. Cuando se abre uno, consulta el relay de inmediato. Si el programa auxiliar tiene un socket conectado al relay (lo habitual), o si el relay se ejecuta en esta computadora, no hacen falta consultas periódicas. La oferta del teléfono llega en cuanto se envía.
- **Mensajes grandes.** Se dividen en fragmentos de hasta 16 KiB. El texto del sobre se reparte en un máximo de 64 partes de 15 000 caracteres y se vuelve a unir en orden al llegar. Este tamaño funciona en los canales de datos de todos los navegadores.

La regla que aplican ambos emisores está en un solo lugar: `DirectPath` en `packages/protocol/src/direct.ts`. La usan el enlace del teléfono (`web/src/remote/direct.ts`) y la bandeja de salida de cada sesión en la computadora (`plugin/src/bridge/outbox.ts`).

## Privacidad

- **El relay solo ve la señalización cifrada.** Las ofertas, respuestas y candidatos se cifran con la clave de vinculación como cualquier otro mensaje. El relay solo ve el tamaño y el momento del envío. No puede distinguirlos de los demás mensajes.
- **Sin intermediarios en la conexión.** La huella DTLS que protege el canal solo se transmite dentro del canal autenticado de extremo a extremo. Así, el relay no puede interponerse entre ambos dispositivos.
- **Dos capas de cifrado.** El canal de datos usa DTLS y cada sobre que transporta sigue cifrado con la clave de vinculación, igual que en el relay.
- **Qué cambia.** Los candidatos revelan al teléfono y a la computadora las direcciones IP locales y públicas del otro dispositivo. Antes solo las veía el relay. Cuando un extremo consulta su dirección pública al servidor STUN, ese servidor solo ve esa dirección. Si activas TURN, el servidor TURN transporta el tráfico cifrado.
- Si desactivas el enlace directo en cualquiera de los extremos, todo lo anterior deja de ocurrir.

## Firewall de Windows

La primera vez que un teléfono intenta conectarse, el programa auxiliar abre un puerto UDP en la dirección de red de la computadora. Windows puede mostrar el aviso **Windows Defender Firewall has blocked some features of this app** para `afar-core`, con las opciones **Permitir** y **Cancelar**. Ambas permiten usar Afar:

- **Permitir** deja pasar directamente los primeros paquetes del teléfono.
- **Cancelar** (o cerrar la ventana) mantiene el bloqueo del tráfico entrante no solicitado. En la mayoría de las redes, las comprobaciones salientes del programa auxiliar abren una ruta para las respuestas del teléfono y el enlace se establece igualmente. Si no se puede establecer, el relay sigue transportando todo el tráfico.

Windows recuerda la respuesta para ese archivo y no vuelve a mostrar la ventana. Afar nunca pide permisos de administrador ni añade reglas al firewall por su cuenta. Si el firewall de aplicaciones está activado en un Mac, puede aparecer una pregunta similar. Las dos opciones tienen el mismo efecto que en Windows, aunque no se ha comprobado en un Mac.

## Cómo desactivarlo

- **En el teléfono**, abre **Configuración** > **Conexión** y desactiva **Conexión directa**. El teléfono cierra el enlace y deja de intentar abrirlo.
- **En la computadora**, ejecuta `/afar direct off`. La computadora rechaza las solicitudes de los teléfonos, que vuelven a preguntar pasados 10 minutos. El programa auxiliar se detiene en unos segundos y envía un mensaje de cierre por sus enlaces. Los teléfonos vuelven enseguida al relay. Para reactivarlo, ejecuta `/afar direct on`.

## Cómo saber qué ruta se está usando

- **En el teléfono**, el estado de la conexión muestra «En vivo · Directo» o «En vivo · Por el relay», en el idioma de la app. Si falta aceptar el programa auxiliar, también indica dónde hacerlo: elige **Use it** en `/afar` en la computadora.
- **En la computadora**, `/afar status` incluye una línea **Direct**. Por ejemplo, **Direct: on. iPhone direct, Pixel via relay now.** También indica si el enlace está desactivado o por qué no se puede usar en esa computadora (por ejemplo, porque todavía no hay programa auxiliar). En esos casos todo pasa por el relay.

## TURN (opcional)

En redes sin ruta directa, TURN transporta los paquetes cifrados del canal a través de un servidor. Está desactivado de forma predeterminada y no añade ningún servidor de Afar. Si activas **Usar un servidor TURN** en **Configuración** > **Conexión**, debajo de **Conexión directa**, el teléfono solicita credenciales TURN temporales al relay. Si el relay tiene configurada su propia clave de Cloudflare TURN, la usa para generar las credenciales. El teléfono las espera un máximo de 5 segundos y hace un solo intento de conexión. El relay solo entrega credenciales cuando la computadora está conectada a él por WebSocket. En caso contrario, responde `computer-offline`. El programa auxiliar mantiene abierto ese WebSocket mientras se ejecuta ([arquitectura](../dev/architecture.md#connection-modes)), por lo que el teléfono puede obtener las credenciales. Si la computadora solo hace consultas periódicas (sin programa auxiliar), el teléfono continúa sin TURN. Ocurre lo mismo con el relay en esta computadora, que carece de servicio TURN y responde `turn-unavailable`. El relay transporta el tráfico como siempre.

## Mediciones

Prueba en una computadora con Windows: Chromium sin interfaz gráfica ejecutó el código real del teléfono (`web/src/remote/direct.ts`) frente a una compilación de distribución de `afar-core direct`. Todos los sockets usaron 127.0.0.1. Un sustituto del relay dentro del proceso gestionó la señalización y no se desplegó nada. Se comprobó que todos los mensajes llegaban una sola vez y en orden en ambos sentidos.

| | Tráfico constante (un mensaje cada 200 ms en cada sentido durante 30 s) | Prueba de carga (un mensaje cada 30 ms aproximadamente en cada sentido, 11 mensajes de 150 KB en cada sentido, cierre del enlace y finalización forzada del programa auxiliar durante el envío) |
| --- | --- | --- |
| Mensajes en cada sentido | 154, todos una sola vez y en orden | 1649, todos una sola vez y en orden |
| Enviados por el enlace directo | 147 de 154 (los otros 7 se enviaron antes de abrirse el enlace) | 580 en un sentido y 579 en el otro, todos los enviados con el enlace abierto |
| Tiempo hasta la apertura del enlace | 1,9 s | 2,0 s |
| Ida y vuelta por el enlace (loopback) | Mediana de 2,0 ms, percentil 95 de 3,6 ms | Mediana de 1,6 ms, percentil 95 de 2,4 ms |
| Mensajes por el relay | 18 en vez de 370 (un 95 % menos) | 2478 en vez de 3800 (un 35 % menos, con el enlace interrumpido a propósito unos 32 de los 50 segundos) |
| La computadora cierra el enlace | | Vuelta al relay en 31 ms y al enlace directo tras 10,7 s (espera del primer reintento) |
| Se fuerza la salida del programa auxiliar | | Vuelta al relay tras 10,1 s (el teléfono detectó el fallo después de dar 8 segundos completos al reinicio de ICE) y al enlace directo tras 21 s |

También se probó el tráfico intermitente durante la revisión: solo enviaba la computadora, un mensaje cada 12 segundos durante 50 segundos, con una decisión de permisos cada dos mensajes. Los 5 mensajes llegaron una sola vez y en orden, 4 por el enlace directo. Las dos decisiones pasaron por el relay. El enlace siguió abierto durante todas las pausas y no se notificó inactividad. Con los nombres mDNS de Chromium activados (los dos candidatos ofrecidos eran `.local`), la prueba con tráfico constante dio los mismos resultados. El enlace se abrió tras 1,9 s.

¿Qué supone para la cuota diaria gratuita del relay? El relay ya no almacena los mensajes que envía en vivo a un teléfono con la app abierta. Sin enlace directo, seguir una hora en vivo consume unas 7000 a 10 000 unidades. Casi todas corresponden a solicitudes: la computadora envía datos cada segundo mientras la sesión transmite y consulta el relay cada 3 segundos mientras la app está abierta. Con el enlace directo, el mod pasa los mensajes destinados al teléfono al programa auxiliar en la propia computadora y consulta el relay cada 15 segundos. Las consultas bajan de 1200 a 240 por hora, de 2400 a 480 unidades. A esto se suman una oferta y una respuesta por cada apertura del enlace, más el tráfico que pasa por el relay mientras no hay enlace. El total estimado es de unas 500 unidades por hora de seguimiento. La cifra se calculó a partir del código y de las proporciones medidas en la prueba, sin medir el consumo en un relay real.

## Para agentes y desarrolladores

**Código**

| Componente | Ubicación |
| --- | --- |
| Regla compartida, tramas, confirmaciones y constantes | `packages/protocol/src/direct.ts` y los lectores de `rtc.*` en `packages/protocol/src/messages.ts` |
| Enlace y configuración del teléfono | `web/src/remote/direct.ts` y `web/src/remote/direct-prefs.ts`, integrados en `web/src/remote/live.ts`. Configuración en `web/src/screens/Settings.tsx` |
| Programa auxiliar | `core/src/direct/` (`mod.rs` para sockets, STUN y salida, `api.rs` para la API de loopback, `peer.rs` para el enlace de cada teléfono con str0m, `frames.rs` y `stun.rs`) |
| Mod | `plugin/src/bridge/direct.ts` (inicio del programa auxiliar, respuesta a las ofertas y API), `plugin/src/bridge/outbox.ts` (ruta de cada emisor), `plugin/src/mirror/transport.ts` (señalización y tramas) y `plugin/src/route.ts` (`/afar status` y `/afar direct`) |

**Formato de transmisión.** Los mensajes de señalización son mensajes cifrados normales: `rtc.offer {linkId, sdp}`, `rtc.answer {linkId, sdp}`, `rtc.ice {linkId, candidates}` (entre 1 y 32 líneas de candidatos) y `rtc.bye {linkId?, reason, detail?}`. Los motivos posibles son `off`, `unavailable`, `failed` y `closed`. Mientras falta aceptar el programa auxiliar, a `unavailable` se añade `detail: unaccepted` (un teléfono que desconoce ese detalle sigue esperando 10 minutos). Usan sus propios bloques de secuencia y siempre pasan por el relay. El canal lleva la etiqueta `afar` y garantiza la entrega en orden. Cada mensaje del canal tiene una de estas formas:

- El JSON de un sobre cifrado.
- `{"t":"ack","marks":[[block,seq],...]}`, con los 32 bloques más recientes del receptor.
- `{"t":"hb"}`, que se envía al menos una vez cada 2 segundos.
- `{"t":"bye"}`.
- Un fragmento `{"t":"p","id","i","n","d"}`.

**Programa auxiliar.** `afar-core direct --room <id> --parent-pid <pid> [--bind <ip>]... [--stun none|host:port]`. Abre un puerto UDP en la dirección de la ruta predeterminada (IPv4 e IPv6) o solo en las direcciones especificadas con `--bind`. La primera línea de salida es `{"type":"ready","port","token","helperVersion","direct":1}`. Después escribe `{"type":"link","peer","linkId","state":"open"|"quiet"|"closed","reason"}` y `{"type":"frame","peer","envelope"}`. Cada 5 segundos escribe además una línea vacía que los lectores omiten. Si esa escritura falla, la sesión que leía la salida ha terminado y el programa auxiliar se detiene de inmediato. El enlace se considera inactivo tras 4 segundos sin noticias del teléfono, que envía señales de actividad con un intervalo máximo de 3 segundos. Vuelve al estado abierto cuando responde el teléfono y se cierra tras 15 segundos de silencio. La API de loopback (token de portador, solo en 127.0.0.1) ofrece estas operaciones:

- `POST /v1/rtc/offer`, `/v1/rtc/ice`, `/v1/rtc/close`. Si se rechaza una oferta, el enlace abierto se mantiene. `ice` omite los candidatos que no puede usar, como los nombres `.local` del teléfono. Solo devuelve 400 si no puede usar ninguno.
- `POST /v1/rtc/send` devuelve las últimas marcas de secuencia del teléfono, o 409 si el enlace no está abierto.
- `POST /v1/rtc/ack`.
- `GET /v1/rtc/peers`.
- `POST /v1/heartbeat` (cada 5 segundos, el programa auxiliar se detiene después de dos minutos sin recibir ninguna señal, pero un solo fallo no basta para detenerlo) y `/v1/shutdown`.

**Por qué str0m.** El programa auxiliar usa [str0m](https://github.com/algesten/str0m) 0.26 (sin E/S propia, canales de datos sobre SCTP e ICE con reinicios). En Windows (CNG) y macOS usa la criptografía del sistema. En Linux utiliza el backend de str0m escrito íntegramente en Rust. Las compilaciones para musl se pueden generar desde otro sistema con cargo-zigbuild, sin herramientas de compilación de C. Su diseño sin E/S propia encaja con la ejecución en un solo hilo del programa auxiliar, permite conservar `#![forbid(unsafe_code)]` en nuestro crate y probar el enlace en memoria contra otro nodo str0m. webrtc-rs incorpora su propia infraestructura asíncrona y funciones multimedia que no usaríamos. str0m añade unos 2,1 MB al programa auxiliar de Windows (4,6 MB en total al compilar str0m y sus crates SCTP y DTLS para reducir el tamaño). La criptografía íntegramente en Rust añade unos 1,5 MB más. Con ella, el programa auxiliar de Windows ocupa 6,1 MB. Se espera que el de Linux ronde el objetivo de 6 MB, aunque no se ha medido en Linux.

**Pruebas**

- `cargo test -p afar-core`: tramas, STUN, enlace con un teléfono simulado en memoria (apertura, señales de actividad y silencio, cierre, tiempo de espera y reinicio de ICE) y pruebas del proceso por loopback (`core/tests/direct.rs`).
- `packages/protocol/test/direct.test.ts`: tramas y regla de cambio de ruta.
- `web/src/remote/direct.test.ts`: enlace del teléfono con un RTCPeerConnection simulado.
- `plugin/tests/direct-link.test.ts`: ofertas, desactivación, tramas, vuelta al relay desde la bandeja de salida, reenvío, comprobaciones y pausas, decisiones por el relay, recepción de una trama directa durante un cambio de relay y detección de enlaces inactivos.

La prueba con Chromium descrita arriba se ejecutó fuera del repositorio. Un script de Node inició el programa auxiliar con `--bind 127.0.0.1 --stun none`, empaquetó el código del teléfono en una página servida mediante interceptación de solicitudes y controló Chromium sin interfaz gráfica con `--allow-loopback-in-peer-connection`.
