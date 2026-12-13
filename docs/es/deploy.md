# Despliegue del relay y de la app del teléfono

<sub>[English](../deploy.md) · [Tiếng Việt](../vi/deploy.md) · [简体中文](../zh-CN/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · **Español** · [Português (Brasil)](../pt-BR/deploy.md) · [Deutsch](../de/deploy.md) · [Français](../fr/deploy.md)</sub>

Solo se publican dos componentes en Internet, ambos en los planes gratuitos de Cloudflare: el relay, un Worker con Durable Objects, y la app del teléfono, un conjunto de archivos estáticos que sirve un segundo Worker desde su propio origen. No se ejecuta nada más en ningún otro sitio.

La primera parte explica cómo desplegar tu propio relay a mano o con un agente de IA. El resto describe cómo mantener el relay compartido y la app del teléfono.

## Tu propio relay

El relay compartido de Afar es una opción experimental para una prueba rápida. La vinculación lleva un minuto y no tienes que instalar nada. Como lo usa todo el mundo, puede ir lento o dejar de estar disponible. Usa el plan gratuito de Cloudflare y reparte su cuota diaria entre las computadoras. Si una agota su parte, se pausan las actualizaciones en vivo en los teléfonos que tienen la app abierta. Los estados de sesión, las decisiones, las respuestas y los mensajes que envías desde el teléfono siguen llegando. **Para usar Afar más allá de una prueba, ejecuta tu propio relay.** También es gratuito, solo tus computadoras pueden usarlo y se configura en un paso.

Hay dos opciones recomendadas que solo requieren esta computadora y una cuenta gratuita. **Relay en esta computadora, sin servidor.** La computadora hace de relay y Tailscale Funnel lo publica. Es la opción más duradera y no consume cuota de Cloudflare. Solo necesitas una cuenta gratuita de Tailscale y Tailscale en la computadora, sin instalar nada en el teléfono. La computadora debe permanecer sin suspender, como con cualquier relay. Consulta los pasos para cada sistema, los límites de Funnel y las instrucciones para delegar la configuración en un agente en [no-server.md](no-server.md). **Relay gratuito en tu cuenta de Cloudflare.** Afar lo despliega en unos dos minutos, como se explica más abajo. Para un equipo o una máquina siempre encendida también puedes usar un servidor con Docker.

### Opción recomendada: un solo paso desde Afar

Si aún no has vinculado un teléfono, `/afar` muestra la pregunta **How should your phone reach this computer?** antes del código QR. La primera opción es un relay en esta computadora con Tailscale Funnel si se puede usar aquí. En caso contrario, la primera opción es un relay en tu cuenta de Cloudflare. El relay compartido experimental de Afar aparece al final. Elijas la opción que elijas, se realiza el paso correspondiente de la tabla y se genera el QR en ese relay. Si ya tienes un teléfono vinculado, pulsa **Make it unlimited** en la fila **Relay** del panel `/afar` (visible tras la vinculación y en la pestaña **Setup**), escribe `/afar relay` o pídeselo a Claude: «Configura mi propio relay de Afar». Claude usa la herramienta `relay_setup` del mod. Afar muestra el relay actual y cuánta cuota diaria ha consumido. Después te hace una pregunta. Nada se ejecuta hasta que confirmes:

| Opción | Qué ocurre |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** (siempre la primera) | Si has iniciado sesión en Tailscale, al confirmar, Afar inicia `afar-core relay serve` en esta computadora, lo configura para que arranque cada vez que inicies sesión, lo publica con `tailscale funnel --bg 8788` y traslada tus teléfonos a `https://<machine>.<tailnet>.ts.net`. Si falta Tailscale, muestra el comando de instalación para tu sistema. Si no has iniciado sesión, te indica cómo hacerlo. Si Funnel está desactivado, te da el enlace para activarlo ([no-server.md](no-server.md)). |
| **Run my own relay here, reachable through my Tailscale** (si encuentra Docker y Tailscale en ejecución) | Para usar una clave de acceso en Docker, sigue los [pasos para el servidor](#tu-propio-servidor-o-una-computadora-siempre-encendida) con el archivo privado de variables de entorno y elige Tailscale Funnel para obtener una dirección HTTPS. |
| **Run my own relay here** (si encuentra Docker pero no Tailscale) | Sigue los [pasos para el servidor](#tu-propio-servidor-o-una-computadora-siempre-encendida) para iniciar el contenedor con su archivo de clave. Después escribe la dirección HTTPS en **Other**. |
| **My own Cloudflare relay (free, about 2 minutes)** | Al confirmar, Cloudflare se abre en tu navegador para que inicies sesión. Afar despliega el relay en tu cuenta, configura su clave de acceso, comprueba que funciona y traslada tus teléfonos, como se explica más abajo. |
| **My own server or always-on computer** (si no encuentra Docker en esta máquina) | Te indica los pasos que debes seguir en el servidor y luego pide la dirección (ver más abajo). |
| Ya tienes una dirección | Escríbela en **Other**. |
| **Keep the shared relay** | Sigues usando el relay compartido. |

A continuación, Afar comprueba con `GET /v1/info` que la dirección corresponda a un relay de Afar que admita la app del teléfono. Después traslada los teléfonos: cambian de relay la próxima vez que abras Afar, sin volver a escanear el código ([cómo funciona](../dev/architecture.md#self-hosting)). Si no abres la app en 7 días, tendrás que volver a vincular ese teléfono. `/afar relay use <https address>` y `/afar relay reset` (para volver al relay compartido) hacen lo mismo sin pasar por la pregunta. En cuanto tus teléfonos usen el relay indicado por `AFAR_RELAY_URL`, esa variable tendrá prioridad sobre las demás opciones (ver más abajo).

### La app del teléfono en tu dominio

Tu relay también sirve la app del teléfono. El QR la abre desde la dirección del relay (`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, el dominio de tu servidor o `https://<machine>.<tailnet>.ts.net`), por lo que no dependes de la app alojada por Afar. Es la misma compilación y se despliega junto con el relay, sin ajustar nada. Consulta [cómo funciona](../dev/architecture.md#the-app-on-a-relay-of-your-own).

1. Configura el relay con cualquiera de los métodos anteriores: en un paso desde Afar, con `pnpm deploy:own-relay --access-key` o con la imagen de Docker y su archivo de clave.
2. Escribe `/afar` o pulsa **New code**. Debajo del QR aparece **The app now loads from your own address: &lt;host&gt;**.
3. Escanea el código y vincula el teléfono. En iPhone, añade Afar a la pantalla de inicio desde esa dirección.

En los teléfonos vinculados previamente, la app conserva la dirección desde la que se instaló y cambia de relay como siempre. Si quieres instalarla desde la nueva dirección, ábrela en el teléfono, añádela a la pantalla de inicio y vincúlala con un código nuevo. Los relays que configures con Afar a partir de entonces también admitirán esos teléfonos.

Si tienes problemas:

- **El QR sigue abriendo la app alojada por Afar.** Comprueba que `curl <relay>/v1/info` muestre `"app"`. Si no aparece, puede que el programa auxiliar no estuviera disponible y Afar desplegara el relay de Cloudflare sin la app (en ese caso muestra un aviso: repite la configuración). También puede que la imagen de Docker sea antigua (vuelve a descargarla) o que un proxy sirva el relay bajo una ruta (la app necesita la raíz de una dirección). Si has definido `AFAR_APP_ORIGIN`, tiene prioridad.
- **La app muestra `origin-refused` en un servidor detrás de un proxy.** El proxy debe reenviar la cabecera `Host` original o definir `X-Forwarded-Host`. Caddy hace ambas cosas. En nginx, añade `proxy_set_header Host $host;`.
- **El traslado a un relay que ejecutas a mano falla con el mensaje «does not let the phone app in».** Define `ALLOWED_APP_ORIGINS` en ese relay con la lista que indica Afar: la app alojada por Afar y todas las direcciones desde las que se vincularon teléfonos, separadas por comas. Vuelve a intentarlo.

### Tu cuenta de Cloudflare, configurada por Afar

Afar copia el relay que incluye en la carpeta de datos del plugin. Es el mismo Worker que el del relay compartido. Viene en `relay-bundle/` con su `wrangler.toml`, los dos Durable Objects y su migración, sin cuota por computadora. En la carpeta de datos ejecuta Wrangler, la herramienta de Cloudflare, con `npx --yes --ignore-scripts wrangler@4.164.0`. Es la versión exacta fijada en `relay/package.json`. Se descarga sin ejecutar scripts de instalación de paquetes, ya que el despliegue no los necesita:

1. Afar ejecuta `wrangler deploy` con un nombre propio: `afar-relay-` seguido de seis letras o dígitos. Junto al Worker publica los archivos estáticos de la app del teléfono que escribe el programa auxiliar de Afar, por lo que usa la compilación que incluye el programa auxiliar. Si no has iniciado sesión en Wrangler, `wrangler login` abre Cloudflare en el navegador. Inicia sesión o crea una cuenta gratuita y se repetirá el despliegue. Wrangler conserva sus credenciales. Afar nunca las lee, muestra ni almacena.
2. Si tienes varias cuentas de Cloudflare, Afar te pregunta cuál usar. Si la cuenta todavía no ha desplegado un Worker, primero necesita un nombre gratuito de `workers.dev`. Afar te indica en qué página de Cloudflare elegirlo y repite el despliegue.
3. Afar lee la dirección que devuelve Wrangler, `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, espera a que responda (un nombre nuevo de `workers.dev` puede tardar unos minutos) y comprueba la clave de acceso. La primera vez, Afar genera la clave, la configura como secreto `RELAY_ACCESS_KEY` del Worker y espera a que `/v1/info` devuelva `"keyRequired": true`. Después guarda la clave en esta computadora y traslada tus teléfonos. Al actualizar, conserva la clave si el relay la exige y Afar ya la tiene guardada. Las salas existentes conservan sus propios tokens.
4. Las credenciales de Wrangler pueden gestionar toda tu cuenta de Cloudflare y permanecen en esta computadora. Afar solo las necesita de nuevo para actualizar el relay. Al terminar te indica cómo cerrar la sesión de Wrangler: `npx --yes --ignore-scripts wrangler@4.164.0 logout`.

Necesitas Node 22 o posterior. Si no lo tienes, Afar te lo indica y ofrece dos alternativas: el botón [**Deploy to Cloudflare**](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) (funciona cuando el repositorio es público) y la opción con Docker. Si repites la configuración, se actualiza el mismo Worker a la versión del relay incluida en Afar.

La cuota diaria del plan gratuito de Cloudflare se restablece a las 00:00 UTC. Incluye 100 000 solicitudes a Workers ([límites de Workers](https://developers.cloudflare.com/workers/platform/limits/)). Para Durable Objects incluye 100 000 solicitudes, 13 000 GB-s de duración, 5 millones de filas leídas, 100 000 filas escritas y 5 GB de almacenamiento ([precios de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Si llegas a un límite, las solicitudes fallan hasta el siguiente restablecimiento, sin cargos. Tienes toda la cuota diaria para ti, unas tres veces la parte que corresponde a una computadora en el relay compartido. El plan Workers Paid no tiene topes diarios e incluye cuotas mensuales mayores (consulta las mismas páginas). En un servidor propio no se aplican los límites de Cloudflare. El relay lleva la cuenta de su cuota diaria con `DAILY_REQUEST_BUDGET` y avisa a partir del 80 %.

### Tu propio servidor o una computadora siempre encendida

La configuración se hace en dos sitios.

**En el servidor** (cualquier máquina siempre encendida con Docker):

1. Crea una sola vez el archivo privado que contendrá la clave en un directorio que controles. Consérvalo para las actualizaciones.

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   Inicia el relay con ese archivo. Solo escucha en el puerto 8787 de esa máquina, conserva los datos en un volumen y arranca de nuevo tras reiniciar:

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   La imagen se publica con cada versión del relay (ver más abajo). Antes de la primera publicación, puedes compilarla desde una copia del repositorio con `docker build -f relay/Dockerfile -t afar-relay .`.

2. Dale una dirección https fija con una de estas opciones:

   - **Caddy**, con un dominio cuyo DNS apunte al servidor y los puertos 80 y 443 abiertos. Caddy obtiene el certificado: `caddy reverse-proxy --from relay.example.com --to localhost:8787`. También sirve cualquier proxy inverso que admita WebSockets.
   - **Un túnel de Cloudflare con nombre** en tu propio dominio, que debe estar en Cloudflare. En el panel, crea un túnel con un nombre de host público que apunte a `http://localhost:8787` y ejecuta el comando `cloudflared tunnel run --token <token>` que aparece ([crear un túnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)).
   - **Tailscale Funnel**, con un nombre fijo `*.ts.net` y sin dominio propio: `tailscale funnel --bg 8787`. En tu tailnet deben estar activados HTTPS y el atributo `funnel` ([Tailscale Funnel](https://tailscale.com/kb/1223/funnel)).

   Evita los túneles rápidos (`cloudflared tunnel --url`, con una dirección `trycloudflare.com`): la dirección cambia cada vez que arrancan y los teléfonos perderían el relay al reiniciar ([túneles rápidos](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)).

3. Comprueba que `/v1/info` en la dirección HTTPS devuelva `"keyRequired": true`. Copia la dirección, por ejemplo `https://relay.example.com` o `https://<machine>.<tailnet>.ts.net`.

**En la computadora con Afar**, abre `/afar relay` y escribe la dirección en **Other**. Cuando Afar te pida la clave, introduce el valor que aparece después de `RELAY_ACCESS_KEY=` en el archivo `relay.env` del servidor. Los teléfonos cambian de relay automáticamente.

En tu servidor no se aplican los límites de Cloudflare. La imagen desactiva la cuota diaria del relay y la de cada computadora (`DAILY_REQUEST_BUDGET=0`, `ROOM_DAILY_BUDGET=0`), de modo que el contador no retrasa las solicitudes. Para un equipo con un solo servidor, [afar-core](#relay-de-equipo-en-tu-propio-servidor) consume menos recursos.

### En una red de empresa sin dominio

Para una prueba piloto puedes usar un relay en un servidor interno en `http://<private-ip>:<port>`, sin dominio ni certificado. Los servidores de trabajo apuntan al relay y los teléfonos y las computadoras portátiles de la red abren la app que sirve. Los mensajes siguen cifrados de extremo a extremo, pero la página no está protegida. Las notificaciones, la instalación, el escaneo con la cámara desde la app, el bloqueo con clave de acceso y el uso sin conexión necesitan https. Consulta los pasos, la lista exacta de direcciones privadas que Afar acepta por http y cómo pasar a https en [private-network.md](private-network.md).

### Reserva el relay para tu equipo con una clave de acceso

Todos los relays propios exigen una clave para crear salas. Los teléfonos usan sus tickets de vinculación y sus tokens de sala. Las salas creadas antes de configurar la clave siguen funcionando.

- **En esta computadora con Tailscale Funnel**, Afar crea un secreto local. Solo puede crear una sala un programa que presente ese secreto directamente en el puerto de la interfaz de loopback. El relay rechaza las solicitudes de creación que llegan a través de Funnel.
- **En tu cuenta de Cloudflare**, Afar configura y guarda el secreto del Worker durante la instalación. Si haces el primer despliegue desde un clon del repositorio, usa `pnpm deploy:own-relay --access-key`. El comando muestra la clave una sola vez en tu terminal. Si has desplegado el Worker a mano, configura `RELAY_ACCESS_KEY` con `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>` en la cuenta a la que pertenece.
- **En tu servidor**, Docker lee la clave del archivo privado de variables de entorno que creaste antes. `afar-core relay serve --team` exige `RELAY_ACCESS_KEY` para arrancar. El instalador para equipos genera la clave por ti.

Si usas un servidor o un Worker que desplegaste a mano, abre `/afar relay` en cada computadora e introduce la dirección en **Other**. El relay devuelve `"keyRequired": true` en `GET /v1/info` y Afar te pide la clave en la computadora. Si usas `relay_setup`, introduce la clave en el cuadro de diálogo de Afar. Para una configuración desatendida, define `AFAR_RELAY_URL` y `AFAR_RELAY_KEY` en el entorno privado de la computadora.

**`AFAR_RELAY_KEY`** es la clave de acceso del relay indicado en `AFAR_RELAY_URL` y solo se envía a ese relay. Si al configurar un servidor usas `--relay <url> --relay-key <key>`, la configuración pasa esos valores a Claude Code mediante las dos variables. Afar guarda la clave introducida en `/afar relay` en su propio almacén, junto al token de la sala y asociada a la dirección del relay. Solo la envía cuando esta computadora crea una sala en ese relay (al vincularse por primera vez allí, al trasladarse o al recuperarse). Nunca aparece en un enlace o QR de vinculación, en el teléfono, en la transcripción ni en los registros.

Si el relay rechaza la clave, se detiene la creación de la sala. Afar descarta la clave guardada y te indica cómo volver a introducirla. El relay compara las claves en tiempo constante y responde `401` con `relay-key-required` si falta la clave o con `relay-key-wrong` si es incorrecta. Al superar el número de creaciones por dirección en una hora, devuelve `429 rate-limited` hasta que termine esa hora. En un relay con clave, el límite predeterminado es de 600 creaciones por hora para que todo el equipo pueda usar una misma dirección de oficina. Puedes cambiarlo con `RELAY_ROOMS_PER_HOUR` (0 indica que no hay límite). El Worker también cuenta los intentos con claves incorrectas. `afar-core relay serve` bloquea además una dirección tras 12 claves incorrectas en una hora. Para cambiar la clave, define la nueva en el relay y dásela a cada computadora. Las salas existentes siguen funcionando con sus tokens.

### Relay de equipo en tu propio servidor

Para un equipo con un servidor interno, usa `afar-core relay serve --team`: es un solo programa de 5 MB que no necesita Docker ni un entorno de ejecución adicional. Guarda las salas en una carpeta e incluye la app del teléfono, que sirve desde la dirección del relay. En una prueba piloto puedes acceder a `http://<private IP>:<port>` desde la red de la oficina. Más adelante puedes poner el mismo relay detrás de Caddy con un dominio y https. Los teléfonos cambian automáticamente.

1. **Elige el tamaño de la máquina.** En una prueba con una computadora portátil ([arquitectura](../dev/architecture.md#many-computers-on-one-relay)), 200 computadoras que transmitían a la vez a 3 teléfonos cada una consumieron 0,34 núcleos y 21 MB de memoria (29 MB de pico). Con 50 computadoras, el consumo fue de 0,09 núcleos y 12 MB. Cada socket abierto necesita unos 15 KB y un descriptor de archivo. Cada sala activa usa otro descriptor. Para 30 a 40 usuarios intensivos basta una VM pequeña con 1 vCPU, 512 MB de memoria y 2 GB de disco. El buzón de cada sala tiene un límite de 20 MB y apenas almacena nada mientras los teléfonos estén siguiendo las sesiones. Usa Linux con systemd en x86-64 o ARM64.
2. **Consigue afar-core para Linux.** El script siguiente descarga la versión que tiene fijada y verifica su SHA-256. Hasta que haya una primera versión `core-v*` fijada, compílala con la app incluida e indica su ruta al script. Ejecuta `pnpm -C packages/protocol build && pnpm -C web build` y luego `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl` (o usa `aarch64-unknown-linux-musl`). Copia `target/<target>/release/afar-core` al servidor.
3. **Ejecuta el script** como root en una copia del repositorio en el servidor. Para la prueba piloto, usa la dirección privada del servidor:

   ```sh
   sudo ./scripts/afar-team-relay.sh --binary ./afar-core --bind 10.0.0.5 --port 8787
   ```

   Sin `--bind`, el script usa la dirección privada de salida del servidor. Con `--bind 0.0.0.0`, escucha en todas las direcciones, pero sigue anunciando esa dirección privada. Instala el programa en `/usr/local/bin`, crea el usuario de sistema `afar-relay` sin inicio de sesión y escribe la clave de acceso una sola vez en `/etc/afar-relay/relay.env` (creado con `umask 077`, modo 0600, solo para root). Después inicia `afar-relay.service` con `--team`, las salas en `/var/lib/afar-relay` (`StateDirectory`), `LimitNOFILE=65536`, sin capacidades adicionales, con un sistema de archivos de solo lectura, su propio `/tmp` y un filtro de llamadas al sistema (`systemd-analyze security` le da una puntuación de 1,4, OK). Espera a que responda `GET /v1/health` y muestra con la clave las dos configuraciones listas para usar: http sin cifrar o Caddy con https. Si ejecutas el script otra vez, conserva la clave y las salas. Solo cambia lo que sea distinto y reinicia el relay si hubo cambios.
4. **La clave** permite que una computadora cree una sala. Los teléfonos nunca la necesitan. Puedes consultarla de nuevo con `sudo cat /etc/afar-relay/relay.env`. Para cambiarla, elimina esa línea, vuelve a ejecutar el script y entrega la clave nueva a cada computadora. Las salas existentes siguen funcionando.
5. **Configura cada computadora una vez.** En el bloque `env` de `~/.claude/settings.json`, añade `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"`. También puedes usar `/afar relay`, elegir **Other**, escribir la dirección y luego la clave cuando Afar la pida. Si configuras un servidor, puedes pasar `--relay http://10.0.0.5:8787 --relay-key <key>`. Los teléfonos de la red de la oficina abren la app desde la misma dirección. Consulta qué admite el http sin cifrar en una dirección privada y qué necesitan el teléfono y el mod en [private-network.md](private-network.md).
6. **Más adelante, usa https en un dominio.** Apunta `relay.example.com` al servidor, instala Caddy y ejecuta `sudo ./scripts/afar-team-relay.sh --domain relay.example.com`. El relay solo escucha en 127.0.0.1 y confía en el valor de `X-Forwarded-For` que recibe de Caddy (`--trusted-proxy 127.0.0.1`). Así aplica los límites por dirección a cada cliente. Añade lo siguiente a `/etc/caddy/Caddyfile`:

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   Ejecuta `sudo systemctl reload caddy`. Cambia las computadoras con `/afar relay use https://relay.example.com` (o con el nuevo valor de `AFAR_RELAY_URL`). Los teléfonos las seguirán sin otro escaneo.
7. **Comprueba el servicio.** `curl http://10.0.0.5:8787/v1/health` responde `ok` e indica cuántas salas y conexiones hay respecto de sus límites. `journalctl -u afar-relay` muestra las pocas líneas del registro. Al reiniciar con `systemctl restart afar-relay` (por ejemplo, tras una actualización o un reinicio del sistema), el relay guarda el contenido de la memoria, pide a los sockets que se reconecten (código de cierre 1012) y arranca con todas las salas. Teléfonos y computadoras se reconectan en segundos.

| Opción | Variable de entorno | Valor predeterminado | Efecto |
| --- | --- | --- | --- |
| `--team` | | Desactivada | Las computadoras remotas necesitan la clave de acceso para crear salas. |
| `--bind <IP>` | | `127.0.0.1` | `0.0.0.0` o `::` para escuchar en todas las direcciones. |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64, 2000 en modo de equipo | Al superarlo devuelve `409 room-cap`. |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256, 10 000 en modo de equipo | Al arrancar eleva el límite de archivos abiertos al máximo permitido (10 240 si macOS lo impide). Si las salas y conexiones superan el límite, reduce primero las salas para conservar 256 conexiones y lo indica en un mensaje. Si caben menos de 16 conexiones, se detiene con un error que menciona `ulimit -n` y `LimitNOFILE`. |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12, 600 con clave | Por dirección de origen. 0 indica que no hay límite. |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | Ninguno | Solo acepta `X-Forwarded-For` de estos pares para identificar al cliente. |
| | `RELAY_ACCESS_KEY` | Ninguna | Obligatoria al iniciar con `--team`. |

**afar-core o el relay de TypeScript.** Para un servidor propio, elige `afar-core relay serve --team`. La latencia desde que Claude Code emitió texto hasta que un teléfono lo recibió fue de 145/267 ms (p50/p95) con 50 computadoras y 3 teléfonos por computadora, y de 148/271 ms con 200 y 3. Usó entre 0,1 y 0,34 núcleos y entre 12 y 29 MB. El relay de TypeScript en `workerd` (la imagen de Docker) usa el mismo código que el compartido. Con 50 computadoras y 3 teléfonos por computadora, midió 221/1082 ms, usó 0,64 núcleos y 211 MB, y requiere Docker ([arquitectura](../dev/architecture.md#many-computers-on-one-relay)). Usa el relay de TypeScript para Cloudflare (plan gratuito, sin servidor) o si tu equipo ya ejecuta sus servicios en Docker.

### Configuración con un agente de IA

Puedes pedirle a un agente que haga todo lo anterior con una instrucción en lenguaje natural.

**Claude Code con Afar instalado.** El mod proporciona tres herramientas: `relay_status` muestra el relay actual, el consumo del día y la parte que corresponde a esta computadora. `relay_setup` abre la misma configuración que el botón del panel. `relay_setup_here` configura el relay en esta computadora sin servidor ([no-server.md](no-server.md#configuración-con-un-agente-de-ia)). Cada herramienta de configuración pide tu aprobación en la computadora antes de hacer cambios. Pega una de estas instrucciones:

```text
Run Afar's relay on this computer with no server, using Tailscale Funnel, and move my phones to it.
```

```text
Set up my own Afar relay on my free Cloudflare account and move my phones to it.
```

```text
Is Afar's shared relay busy today? If it is, set up my own relay.
```

```text
I run an Afar relay on my server at https://relay.example.com. Move Afar and my phones to it.
```

**Desde un clon del repositorio sin las herramientas del mod.** Ejecuta `pnpm install` y luego `pnpm deploy:own-relay --access-key` en tu propia terminal. Wrangler puede abrir el navegador para que inicies sesión. El comando muestra la dirección del relay y su clave una sola vez. Pégalas en el cuadro de diálogo del relay en Afar, o define `AFAR_RELAY_URL` y `AFAR_RELAY_KEY` en el entorno privado de la computadora y reinicia Claude Code. Mantén la clave fuera del chat. Para actualizar el Worker sin cambiar su secreto, usa `pnpm deploy:own-relay --name=afar-relay-xxxxxx` con el mismo nombre del Worker.

Al iniciarse, Afar detecta que `AFAR_RELAY_URL` apunta a un relay que los teléfonos aún no usan. Muestra la dirección en la computadora y pregunta si debe trasladarlos allí. El archivo `.claude/settings.json` incluido en un proyecto también puede definir la variable, así que el traslado exige confirmación. Mientras no la reciba, o si nadie puede responder (`claude -p`, un programa con el SDK o el host en segundo plano), la computadora sigue en el relay de sus teléfonos y `/afar status` muestra por separado el relay de la variable. Al confirmar, Afar verifica con `GET /v1/info` que el relay sea de Afar y admita la app. Traslada los teléfonos vinculados con el mismo mecanismo cifrado, lo indica en una línea de la transcripción y guarda la elección para no volver a preguntar. Si rechazas el cambio, lo recuerda para esa dirección. Siempre puedes usar `/afar relay use <address>` más adelante. Este mecanismo no actúa con el relay compartido ni con una dirección `http://` local. Si el relay todavía no responde, Afar mantiene el actual, te avisa y lo pregunta en el siguiente inicio.

## El relay compartido y la app del teléfono (mantenimiento)

### 1. Inicia sesión en Cloudflare

```sh
pnpm --filter @afar/relay exec wrangler login
```

Una ventana del navegador pide que autorices a Wrangler a usar la cuenta de Cloudflare. No hace falta añadir un método de pago.

### 2. Despliega el relay

```sh
pnpm deploy:shared-relay
```

Equivale a `pnpm deploy:relay` con una cuota diaria por computadora (`ROOM_DAILY_BUDGET=30000`, con la estimación en [relay/README.md](../../relay/README.md#budget-and-storage)). En tu relay propio esa cuota está desactivada. Wrangler muestra la dirección, por ejemplo `https://afar-relay.<account>.workers.dev`. Ábrela en un navegador para ver una página breve que confirma que es un relay de Afar y que está funcionando.

### 3. Publica la app del teléfono

Compila y publica la app cada vez que modifiques `web/`. Se despliega `web/dist` como archivos estáticos con `web/wrangler.toml`. Cloudflare ahora sirve los sitios estáticos nuevos desde Workers en lugar de Pages. No ejecutes `wrangler pages project create` desde `relay/`: desplegarías el relay por segunda vez con el nombre de la app. Usa:

```sh
pnpm deploy:web
```

Wrangler muestra la dirección de la app, `https://afar-app.<account>.workers.dev`. Al navegar a cualquier ruta, el navegador recibe `index.html` (`not_found_handling`), así que `/settings` y los enlaces a sesiones funcionan incluso después de recargar la página. La compilación incluye `_headers` con la política de seguridad de contenido. Los teléfonos pueden usar la dirección sin más ajustes.

**El origen de la app es permanente.** Ahí se guardan las claves de cada teléfono. Si más adelante cambias la app de dirección, habrá que volver a vincular todos los teléfonos. Si vas a usar un dominio, asígnalo al Worker `afar-app` antes de vincular el primer teléfono.

### 4. Permite que la app acceda al relay

El relay solo acepta solicitudes de navegadores que provengan de los orígenes de app permitidos. Vuelve a desplegarlo con la dirección de la app:

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

Para conservar el valor, añádelo a `[vars]` en `relay/wrangler.toml` y guárdalo en un commit.

### 5. Configura las direcciones en el plugin

Para probar los componentes desplegados antes de incorporar las direcciones al plugin, inicia Claude Code con ambas:

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

En Windows PowerShell, defínelas primero con `$env:AFAR_RELAY_URL = "..."` y `$env:AFAR_APP_ORIGIN = "..."`. Después, `/afar` mostrará un QR que abre la app desplegada.

Una vez comprobadas, escribe las dos direcciones en `PUBLIC`, en `plugin/src/config.ts`, para que el plugin instalado las use sin configuración adicional.

## Publicar la imagen del relay

El flujo **Release the relay image** ([release-relay.yml](../../.github/workflows/release-relay.yml)) publica a partir de una etiqueta la imagen que usan `/afar relay` y los pasos anteriores:

1. Define `version` en `relay/package.json` (el relay muestra la versión en `/v1/info`), crea un commit y sube `main`.
2. Ejecuta `git tag relay-v0.1.0` y `git push origin relay-v0.1.0`. El flujo rechaza una etiqueta que no coincida con `relay/package.json`.
3. El flujo compila la imagen en un ejecutor x86-64 y otro ARM, comprueba que ambas respondan en `/v1/info` y publica `ghcr.io/nk-batman21/afar-relay:0.1.0` y `:latest` para las dos arquitecturas.
4. Solo la primera vez: abre los ajustes del paquete en GitHub y hazlo público. De lo contrario, `docker run` no podrá descargarlo sin iniciar sesión.

## Publicar afar-core

El programa auxiliar de Chrome se distribuye como una versión de GitHub que el mod descarga y verifica ([chrome-link.md](../dev/chrome-link.md#distribution)).

1. Indica la nueva versión en `version` de `core/Cargo.toml`, crea un commit y sube `main`.
2. Etiqueta ese commit y sube la etiqueta. El flujo rechaza una etiqueta que no coincida con `core/Cargo.toml`:

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. Espera a que termine **Release afar-core** en la pestaña **Actions** del repositorio. Publica la versión `core-v0.2.0` con seis archivos `afar-core-<target>` y `SHA256SUMS`.
4. Fija la versión en el mod y vuelve a compilarlo:

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. Incluye `plugin/src/browser/core-release.ts` y `plugin/hooks/register.js` en el mismo commit. Desde ese momento, `/afar chrome connect` descargará esa versión.
6. Fija la misma versión en `scripts/afar-team-relay.sh`: `PIN_VERSION`, `PIN_BASE_URL` (la dirección de descarga de la versión, terminada en `/`) y los SHA-256 de `afar-core-x86_64-unknown-linux-musl` y `afar-core-aarch64-unknown-linux-musl` que aparecen en `SHA256SUMS`. A partir de ahí, el script la instalará sin `--binary`.

Para probar las compilaciones sin publicar una versión, ejecuta el flujo manualmente con **Run workflow**. Los mismos archivos quedarán disponibles como artefactos del flujo.

La instalación de una compilación de prueba es idéntica en todos los sistemas. Los programas auxiliares van dentro del plugin ([chrome-link.md](../dev/chrome-link.md#distribution)). Reúne los archivos `afar-core-<target>[.exe]` y `afar-net-<target>[.exe]` en una carpeta. Desde `plugin/` ejecuta `node scripts/pin-bundle.mjs <that folder>` y `node scripts/build.mjs`, y copia los mismos archivos a `bin/` en el plugin empaquetado. Quienes lo prueben deben ejecutar `claude plugin marketplace add <folder>/afar` y `claude plugin install afar@afar`. No incluyas esta fijación de versión de prueba en un commit: `pin-core.mjs` la sustituye por la de la versión publicada.

## Opcional: TURN para teléfonos sin ruta directa

Solo hará falta cuando se publique el enlace directo. El README del relay enumera las variables y secretos de TURN ([relay/README.md](../../relay/README.md#cloudflare-setup)). Cloudflare puede pedir un método de pago antes de activar TURN. El relay comprueba el consumo y deja de entregar credenciales mucho antes de alcanzar los 1000 GB mensuales gratuitos.
