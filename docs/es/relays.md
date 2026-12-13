# Relays

<sub>[English](../relays.md) · [Tiếng Việt](../vi/relays.md) · [简体中文](../zh-CN/relays.md) · [日本語](../ja/relays.md) · [한국어](../ko/relays.md) · **Español** · [Português (Brasil)](../pt-BR/relays.md) · [Deutsch](../de/relays.md) · [Français](../fr/relays.md)</sub>

El teléfono y la computadora se comunican sin abrir puertos de entrada. Ambos se conectan a un **relay**, un pequeño servidor que reenvía los mensajes cifrados. Cuando el teléfono está sin conexión, el relay guarda los mensajes por un tiempo en un buzón cifrado. El relay no puede leer lo que transporta: tus mensajes, la salida, los nombres de archivo y los títulos de sesión están cifrados de extremo a extremo ([Privacidad y seguridad](privacy-security.md)).

## Qué relay elegir

| Relay | Para quién | Costo | Guía |
| --- | --- | --- | --- |
| **En esta computadora con Tailscale Funnel** (recomendado) | Una persona que usa Afar a diario y no tiene servidor | Cuenta gratuita de Tailscale | [Usar Afar sin servidor](no-server.md) |
| **Tu propio relay en Cloudflare** | Quien no quiera mantener un servidor ni dejar nada en marcha en casa | Plan gratuito de Cloudflare | [Configurar Cloudflare](deploy.md#tu-cuenta-de-cloudflare-configurada-por-afar) |
| **En tu propio servidor**, privado o público (`afar-core relay serve --team`) | Un equipo, una oficina o alguien con una máquina siempre encendida | Tu servidor | [Relay en tu propio servidor](self-hosted-relay.md) |
| **Docker** en una computadora o un servidor | Quien ya ejecute servicios en Docker | Tu máquina | [Usar Docker](deploy.md#tu-propio-servidor-o-una-computadora-siempre-encendida) |
| **Relay compartido de Afar** (experimental) | Una prueba rápida | Gratuito y compartido | No requiere configuración |

Recomendamos ejecutar el relay en tu computadora con Tailscale Funnel. Es gratuito, no lo compartes con nadie más y se inicia cada vez que inicias sesión. Si no tienes servidor en casa, Afar puede configurar un relay en tu cuenta gratuita de Cloudflare. Para un equipo, basta con un relay en un servidor al que todos puedan acceder.

**Solo tus computadoras pueden crear salas.** El relay de esta computadora solo acepta solicitudes de programas que se ejecuten en ella y tengan su secreto local. El relay que Afar configura en Cloudflare tiene su propia clave de acceso, que se guarda en tu computadora. Un relay en un servidor con `--team` también exige una [clave de acceso](deploy.md#reserva-el-relay-para-tu-equipo-con-una-clave-de-acceso). Los teléfonos no necesitan la clave. Solo sirve para que una computadora cree su sala.

## El relay compartido

El relay compartido de Afar es una opción experimental para una prueba rápida. La vinculación lleva un minuto y no tienes que configurar nada. Todos usan el mismo plan gratuito, por lo que el relay puede ir lento, saturarse o dejar de responder durante un tiempo. Cada computadora tiene una cuota diaria. Si la agotas, el texto en vivo se pausa en los teléfonos con la app abierta, aunque los estados de las sesiones, las decisiones y tus mensajes siguen llegando. Para uso diario, cambia a un relay propio. Tus teléfonos pasan al nuevo relay sin volver a escanear el código.

## Elegir o cambiar de relay

- La primera vez que escribes `/afar`, Afar te pregunta qué relay usar antes de generar el código QR.
- Para cambiarlo después, escribe `/afar relay` o selecciona **Relay** en el panel de `/afar`. Elige otra opción. Afar pide confirmación antes de hacer cambios.
- Si ya tienes un relay en marcha, escribe `/afar relay use <url>`. Afar comprueba que un relay de Afar responde en esa dirección y pide su clave de acceso si la necesita. Guarda la clave en esta computadora y solo la envía a ese relay.
- Con `/afar relay reset` vuelves al relay predeterminado.

Los teléfonos que ya vinculaste pasan al nuevo relay de forma automática, sin volver a escanear el código.

## Varios relays a la vez

Puedes acceder a una computadora a través de varios relays. Por ejemplo, puedes usar el relay de la oficina desde la red interna y Tailscale Funnel desde fuera. Añade una ruta con `/afar relay add` o quítala con `/afar relay remove`. Si la ruta en uso deja de responder, el teléfono pasa a la siguiente que responda.

Para encontrar la ruta más rápida, el teléfono mide cuánto tardan las respuestas que ya recibe por cada una. Para cambiar a otra más rápida necesita al menos dos respuestas recientes que tarden como máximo la mitad que en la ruta actual, con una mejora de al menos 300 ms. Puede volver a una ruta anterior si la diferencia respecto a la actual es de 100 ms o menos. Cuando abandona una ruta por lenta, espera 10 minutos antes de probarla de nuevo y alarga la espera en cada intento para evitar cambios constantes. Al cambiar de ruta se conserva lo que aparece en pantalla, lo que está en cola y lo que espera tu respuesta. Mientras usa el enlace directo, el teléfono no cambia de ruta por velocidad. Para desarrolladores: [Rutas de conexión](../dev/relay-paths.md).

## Cuando la computadora está ocupada

El teléfono debería seguir conectado aunque falten recursos de CPU o memoria en la computadora, o una sesión de Claude Code tarde un minuto o más en responder.

- El programa auxiliar de Afar responde a los pings del relay y mantiene abierta la conexión si Claude Code se bloquea. Los mensajes del teléfono quedan a la espera hasta que Claude Code responde. En las pruebas de extremo a extremo con bloqueos de 30 y 60 segundos no se perdieron ni duplicaron mensajes.
- Si el teléfono espera una respuesta del relay y no llega, mantiene abierta la conexión mientras establece otra. Utiliza la primera que responda. Solo indica que se ha perdido la conexión si tampoco logra contactar con el relay por la segunda.
- En esta computadora, el relay se ejecuta con prioridad superior a la normal en Windows y como servicio estándar en macOS, sin la prioridad reducida de las tareas en segundo plano. Así, el trabajo habitual no deja al relay sin recursos. Si lo configuraste antes de este cambio, escribe `/afar relay update` una vez en la computadora ([Actualizar Afar](updating.md)).

## Tu relay también sirve la app

Si usas tu propio relay, este también sirve la app del teléfono. El código QR abre Afar en tu propia dirección (tu nombre `*.ts.net`, tu dirección de Cloudflare o tu dominio), sin depender de la app alojada por Afar. Los teléfonos que ya estaban vinculados siguen funcionando.

## El enlace directo

Cuando la red lo permite, el teléfono y la computadora abren además un enlace WebRTC directo, también cifrado de extremo a extremo. Lo usan en lugar del relay y vuelven al relay si el enlace se interrumpe. La pantalla de inicio indica **Directo** mientras está activo. Consulta [El enlace directo](direct-link.md) para desactivarlo.

## HTTP o HTTPS

Usa HTTPS en el día a día. Las notificaciones, la instalación en la pantalla de inicio, el escaneo desde la app y el bloqueo con Face ID o huella requieren HTTPS. En una red privada puedes hacer una prueba por HTTP sin esas funciones ([Dentro de una red de empresa](private-network.md)).
