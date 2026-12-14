# Usa Claude Code en un servidor desde el navegador

<sub>[English](../server.md) · [Tiếng Việt](../vi/server.md) · [简体中文](../zh-CN/server.md) · [日本語](../ja/server.md) · [한국어](../ko/server.md) · **Español** · [Português (Brasil)](../pt-BR/server.md) · [Deutsch](../de/server.md) · [Français](../fr/server.md)</sub>

Cada persona tiene su propio servidor Linux e inicia sesión allí con su cuenta de Claude mediante el inicio de sesión de Claude Code. Con Afar puedes usar Claude Code en ese servidor desde un navegador o un teléfono, con una interfaz similar a Claude Desktop. Solo necesitas la terminal para la configuración inicial. Las sesiones siguen ejecutándose en el servidor aunque cierres la laptop.

Usa tu propia cuenta de Claude en tu propio servidor. No compartas los datos de acceso. Afar nunca ve, almacena ni transmite códigos de inicio de sesión, tokens ni contraseñas de Claude. Tampoco modifica Claude Code.

Claude Desktop también permite conectarse a un servidor mediante sus entornos SSH. Con Afar basta un navegador, incluso en un Chromebook, una laptop con restricciones o un teléfono. Las sesiones siguen activas aunque la laptop entre en suspensión.

## Inicio rápido con SSH y tmux

Si ya usas Claude Code en un servidor por SSH, solo necesitas el plugin. Inicia Claude Code dentro de `tmux` para que la sesión siga abierta al cerrar la ventana SSH:

```sh
tmux new -s afar
claude
```

Instala Afar allí ([primeros pasos](getting-started.md)), escribe `/afar` y escanea el código QR que aparece en la terminal. También puedes ejecutar `/afar pair link` y abrir el enlace en un navegador. Ya puedes cerrar la ventana SSH y seguir usando la sesión desde el teléfono. Para volver a la terminal, ejecuta `tmux attach -t afar`.

Si la persona solo usará el servidor desde un navegador y necesita que Claude Code siga disponible después de cerrar sesión o reiniciar el servidor, sigue estos pasos.

## Para quien administra el servidor

1. Crea un servidor con Ubuntu 22.04, Ubuntu 24.04 o Debian 12 y una cuenta de usuario sin privilegios de root para la persona que vaya a usarlo. 2 GB de memoria bastan para varias sesiones simultáneas.
2. Conéctate por SSH con esa cuenta o ejecuta `sudo -iu <their user>` desde la tuya. Después ejecuta este comando:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   Esa dirección sigue la rama `main`. Úsala solo para hacer pruebas. Cuando Afar publique versiones, descarga el script de la etiqueta de la versión y comprueba su suma de verificación antes de ejecutarlo. Así sabrás que ejecutas exactamente el script publicado. Encontrarás `<tag>` y `<sha256>` en la página de la versión:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/<tag>/scripts/afar-server.sh -o afar-server.sh &&
     echo '<sha256>  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   Si tu equipo tiene un relay propio, añade `--relay https://relay.example.com` ([varios servidores con un relay](#varios-servidores-con-un-relay)).

   Puedes volver a ejecutar el script. Comprueba cada paso y repara solo lo que falta:
   1. Instala `curl` y `tmux` con apt si faltan. Si hace falta, te pide la contraseña de sudo.
   2. Instala Claude Code con el instalador de Anthropic (`https://claude.ai/install.sh`).
   3. Instala el plugin de Afar desde su marketplace (`nk-batman21/afar`). La primera vez que se conecta un navegador, se instala también el programa auxiliar de Afar y se comprueba que coincida con la versión fijada por el plugin.
   4. Mantiene Claude Code en segundo plano para Afar mediante el servicio de usuario de systemd `afar-host.service`, el mismo que crea `/afar keep-on`. Activa la persistencia del servicio tras cerrar sesión para que se inicie al arrancar el servidor. Sin systemd, lo inicia en el momento y añade una línea `@reboot` al crontab del usuario.
   5. Comprueba si la persona ya inició sesión en Claude Code. Si aún no lo hizo, abre `claude` para que inicie sesión una vez con su propia cuenta, como se explica más abajo.
   6. Muestra un enlace de vinculación de un solo uso.
3. Envía el enlace a la persona en un mensaje privado. Funciona una sola vez y caduca a los 10 minutos. Si caduca, ejecuta `sh afar-server.sh pair-link` en una terminal para generar otro. En una conexión SSH sin terminal (`ssh` sin `-t`), el instalador indica que necesita una terminal y omite el enlace. En esas condiciones, `pair-link` también rechaza la solicitud.

Para configurar varios servidores, ejecuta el mismo comando en cada uno con la cuenta de usuario correspondiente. Solo hace falta que intervenga la persona para iniciar sesión.

## Varios servidores con un relay

Tu equipo puede conectar todos los servidores a un mismo relay de Afar bajo su dominio ([cómo alojar tu propio relay](deploy.md#tu-propio-relay)), por ejemplo `https://relay.example.com`. Pasa la dirección al instalador:

```sh
sh afar-server.sh --relay https://relay.example.com
```

También puedes definir `AFAR_RELAY_URL` en lugar de usar la opción del comando. Para un relay interno se admite HTTP sin TLS, por ejemplo `--relay http://10.0.0.5:8787`. Las sesiones y la vinculación siguen cifradas de extremo a extremo, pero la clave de acceso del relay viaja sin cifrar por esa red. Usa esta opción solo en una red de confianza.

Si el relay tiene una clave de acceso (`RELAY_ACCESS_KEY`, [cómo configurar la clave](deploy.md#reserva-el-relay-para-tu-equipo-con-una-clave-de-acceso)), proporciónala también. Tanto el Worker como `afar-core relay serve` comprueban la clave solo al crear una sala (`POST /v1/rooms` con `Authorization: Bearer <key>`). En ese caso, `/v1/info` indica `"keyRequired": true`. Si falta la clave, devuelven `relay-key-required`. Si es incorrecta, devuelven `relay-key-wrong`. El relay limita por hora los intentos desde una dirección que envía claves incorrectas repetidamente. La vinculación, la conexión de teléfonos y las llamadas posteriores usan los tokens de la sala. Las salas creadas antes de configurar la clave siguen funcionando. La clave impide que personas desconocidas empiecen a usar el relay, pero las computadoras que ya tienen una sala conservan el acceso.

Guarda la clave en un archivo que solo tú puedas leer y pasa `--relay-key-file <file>`, o define primero `AFAR_RELAY_KEY=<key>` en tu shell. También funciona `--relay-key <key>`, aunque otros usuarios podrían ver el comando en la lista de procesos del servidor. El instalador rechaza las claves que contienen un salto de línea u otro carácter de control. La clave solo se incorpora al entorno del servicio en segundo plano, en un archivo de unidad que solo puede leer ese usuario. Sin systemd la guarda en `~/.claude/afar-host/host.env` con los mismos permisos, nunca en el crontab. El instalador nunca muestra la clave ni la pasa como argumento, y el enlace de vinculación tampoco la incluye. Las sesiones que Claude Code abre en segundo plano a petición del navegador se inician sin esa clave en su entorno. La herramienta Bash de Claude no puede verla. Afar la guarda en su propio almacén junto al token de la sala.

El instalador comprueba que la dirección use HTTPS. También acepta `http://` sin cifrar si el destino solo es accesible desde una red privada: una dirección de loopback, una IPv4 de los rangos 10/8, 172.16/12, 192.168/16, 100.64/10 o 169.254/16, una IPv6 de los rangos fc00::/7 o fe80::/10, un nombre de una sola etiqueta o un nombre que termine en .local, .lan, .internal, .intranet, .corp, .home.arpa o .localhost. Comprueba además que `<relay>/v1/info` responda como relay de Afar. Si algo falla, indica en una línea qué comprobación falló y se detiene antes de instalar Claude Code o configurar el servicio.

El servidor usa ese relay desde el principio. No hay que confirmar nada ni migrar desde el relay compartido. Si el relay también sirve la app, el enlace de vinculación la abre en ese dominio. Al ejecutar el instalador de nuevo sin `--relay`, se conservan el relay y la clave. El comando `/afar keep-on` vuelve a escribir el mismo servicio a partir del entorno de la sesión. Ejecútalo solo en una sesión con los mismos valores de `AFAR_RELAY_URL` y `AFAR_RELAY_KEY`, o vuelve a ejecutar este script después.

Desde tu computadora puedes configurar una lista de servidores con sus respectivos usuarios:

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

La clave viaja por la entrada cifrada de SSH y se guarda en un archivo que solo ese usuario puede leer. No aparece en la línea de comandos de ninguna de las dos computadoras.

Cada ejecución termina mostrando el enlace del servidor. Envíalo a la persona correspondiente. Si no hay una terminal (`ssh` sin `-t`), el instalador muestra cómo iniciar sesión y no genera un enlace. Más tarde, la persona puede iniciar sesión con `claude` y ejecutar `sh afar-server.sh pair-link` en una terminal para obtener un enlace nuevo.

## Relay en la oficina y Tailscale desde fuera

Puedes acceder al mismo servidor por dos vías a la vez. Los dispositivos de la oficina usan el relay de la empresa en una dirección privada. Desde fuera se usa Tailscale Funnel en `https://<name>.<tailnet>.ts.net`, sin VPN. Puedes publicar el relay con una o varias cuentas de Tailscale. Cada cuenta es una identidad con su propia dirección. Todas las vías dan acceso a las mismas sesiones. Si un dispositivo conoce varias y una deja de responder, cambia a la siguiente en unos segundos ([rutas del relay](../dev/relay-paths.md)).

1. Guarda la clave de acceso del relay de la empresa en un archivo que solo tú puedas leer. Desde una terminal (`ssh -t`), ejecuta el instalador con el relay y una opción `--tailscale` por cuenta:

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. El instalador muestra una página de inicio de sesión de Tailscale por identidad. Abre cada página tú mismo e inicia sesión con la cuenta correspondiente. Sirve una cuenta gratuita. Quien abra una página primero se queda con ese nodo, así que no la compartas con nadie. Si Tailscale te lo pide, activa HTTPS y Funnel con el botón que ofrece. Afar continúa por su cuenta y cada dirección queda disponible para todos los dispositivos vinculados.
3. Puedes consultar el estado de cada identidad y volver a mostrar su página de inicio de sesión:

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. Genera un enlace de vinculación por dispositivo:

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   Un dispositivo vinculado por cualquiera de las vías recibe también las demás. Así, una laptop de la oficina sigue funcionando desde casa.
5. Para añadir otro relay más tarde, sin una sesión abierta, usa `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>`. Para eliminarlo o ver la lista, usa `path remove <address>` o `path list`. Desde una sesión, ejecuta `/afar relay add <address>` o pulsa **Add a path** en la fila **Relay** del panel.

Puedes repetir la configuración sin alterar lo que ya funciona. Los nombres solo admiten letras minúsculas, dígitos y guiones. Son públicos en la dirección y en los registros de certificados, así que evita los nombres reales de personas y del servidor. Cada identidad se ejecuta en su propio servicio de usuario de systemd: `afar-net.service` para la primera y `afar-net-<name>.service` para las demás. Todas publican el mismo relay en el puerto de loopback del servidor. El comando `/afar doctor` muestra sus direcciones y la fecha de vencimiento de cada clave.

## Instalar desde el código fuente

Si el servidor no tiene acceso a GitHub o prefieres usar tu propia compilación, prepara estos componentes una vez y cópialos a los servidores:

- `afar-src.tar.gz`: genera el archivo del código fuente con `git archive --format=tar.gz -o afar-src.tar.gz HEAD`. Incluye `plugin/hooks/register.js` ya compilado.
- `afar-core` para Linux, con la app del teléfono y la extensión incluidas: ejecuta `pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build` y luego `cargo build --release -p afar-core --target x86_64-unknown-linux-musl`, o usa `cargo zigbuild` como se hace para la versión publicada.
- `afar-net` para Linux: desde `net/`, ejecuta `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .`.

En cada servidor, inicia sesión como la persona que lo usará. Guarda los archivos en una carpeta de su cuenta en la que nadie más pueda escribir. Ejecuta el instalador desde el código fuente extraído:

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>` (o `AFAR_SERVER_MARKETPLACE`) instala el plugin desde una carpeta que contenga `.claude-plugin/marketplace.json`. Claude Code carga el plugin directamente desde allí, así que conserva la carpeta. Para actualizarlo, extrae una versión más reciente encima de la anterior o en otra carpeta y vuelve a ejecutar el instalador con esa carpeta. También puedes indicar `owner/repo` si el servidor tiene acceso al repositorio.
- `--core-bin <path>` y `--net-bin <path>` (o `AFAR_CORE_BIN` y `AFAR_NET_BIN`) indican a Claude Code, que se ejecuta en segundo plano, las rutas absolutas del programa auxiliar de Afar y del nodo de Tailscale. El instalador rechaza un programa que el usuario no pueda ejecutar o que otros puedan modificar o sustituir. Ninguno de los dos tiene una versión fijada con la que contrastarlo. En una computadora con pantalla, Afar solo ejecuta el programa auxiliar indicado por `AFAR_CORE_BIN` cuando la persona pulsa **Use it** en el panel de Afar. En un servidor sin panel, la opción `--core-bin` en la línea de comandos del instalador da esa confirmación. El instalador pide al proceso de Claude Code en segundo plano que registre la confirmación a través de su carpeta privada (`~/.claude/afar-host/links`, igual que `pair-link`). El proceso solo la registra para la ruta indicada por su propio servicio. Después, el instalador lo reinicia una vez para que use el programa auxiliar enseguida. Si la ruta procede solo del entorno, el servicio la recibe, pero eso no autoriza su ejecución. Las identidades creadas con `--tailscale` y el relay que publican en el servidor usan los programas indicados por esas rutas.
- Si ejecutas el instalador sin estas opciones, conserva las rutas que ya figuran en el servicio. Al ejecutar `/afar keep-on`, el servicio se vuelve a crear a partir del entorno de la sesión y pierde esas rutas. En este tipo de servidor, vuelve a ejecutar el script.

## Para quien usa el servidor

1. **Inicia sesión una vez.** Si el instalador te lo pide, ejecuta `claude` en el servidor. Quien administra el servidor puede abrir la sesión SSH por ti. Sigue los pasos de las primeras pantallas, inicia sesión con tu propia cuenta de Claude y escribe `/exit`. El inicio de sesión se hace en Claude Code, sin intervención de Afar. Si más adelante solo necesitas volver a iniciar sesión, usa `claude auth login`.
2. **Abre el enlace** en el navegador que vayas a usar (Chrome, Edge, Safari o Firefox). Comprueba que aparezcan el nombre de tu servidor y la clave que mostró el instalador. Ponle un nombre al navegador y pulsa **Vincular este navegador**.
3. **Abre una sesión.** Pulsa **Nueva sesión**, elige o crea una carpeta de proyecto y escribe tu mensaje. Las preguntas de Claude Code antes de ejecutar comandos o editar archivos aparecen en el navegador. Puedes cerrar la laptop cuando quieras. Las sesiones siguen en el servidor y puedes retomarlas desde cualquier navegador o teléfono vinculado.

Para usar también el teléfono, pide otro enlace y ábrelo en el teléfono. Cada enlace vincula un solo navegador o teléfono.

## Quitar un navegador

En la app del navegador, abre **Configuración**. En **Dispositivos vinculados con *nombre del servidor***, elimina el navegador que ya no uses. Si se vinculó mediante un enlace, figurará como **Vinculado por enlace**. También puedes ver esa información con `/afar` en el servidor. Quien lo administra puede ejecutar `claude`, escribir `/afar` y abrir **Devices**.

## Cómo se protege el enlace

- **El enlace es secreto.** La primera persona que lo abra antes de que caduque puede vincular un navegador y usar Claude Code en el servidor. Por eso debes enviarlo en privado y no hace falta escribir un código en el servidor.
- **Es de un solo uso.** El relay acepta un único saludo inicial y el servidor cierra la vinculación después del primer navegador. Si una segunda persona abre el enlace, se le indica que ya se usó. Si la persona destinataria ve ese aviso, alguien más abrió el enlace: quita el navegador desconocido como se explica arriba y pide otro enlace.
- **Caduca pronto.** A los 10 minutos desaparece tanto del relay como del servidor. Si el relay es anterior a la función de enlaces, concede 5 minutos y el enlace indica 4.
- **Hay límites de uso.** Un servidor puede tener dos enlaces abiertos a la vez y el relay admite hasta tres tickets de vinculación de cualquier tipo por servidor. También limita los intentos por dirección.
- **Abrir la página no vincula el dispositivo.** Ni la vista previa de una app de chat ni un escáner de seguridad envían una solicitud de vinculación al cargar la página. El navegador muestra primero el nombre del servidor, la clave y el relay. Solo se vincula cuando la persona pulsa el botón. El secreto queda en la parte `#` del enlace, que los navegadores nunca envían al servidor.
- **Solo puede pedirlo la cuenta de esa persona, desde una terminal.** El comando `pair-link` escribe la solicitud en una carpeta que solo ese usuario puede abrir (`~/.claude/afar-host/links`, modo 700). Claude Code lo comprueba en segundo plano antes de responder. El comando exige una terminal tanto en la entrada como en la salida. Así, un proceso que se ejecute con esa cuenta sin terminal, incluida la herramienta Bash de Claude, no puede limitarse a ejecutar el comando.
- **Cada vinculación por enlace deja constancia.** Un proceso que se ejecute con esa cuenta aún podría pedir un enlace al proceso de Claude Code, por ejemplo tras una inyección de instrucciones en una sesión. Por eso, cada vinculación por enlace añade una línea a `~/.claude/afar-host/paired-by-link.log` en el servidor y un aviso en la sesión que generó el enlace (`/afar pair link`). Todos los navegadores y teléfonos ya vinculados muestran «Se vinculó un dispositivo nuevo por enlace: *nombre del dispositivo*» hasta que se cierra el aviso. Si no reconoces el nombre, quita ese dispositivo.
- Después de la vinculación, todo se cifra de extremo a extremo, igual que al vincular un teléfono mediante QR ([arquitectura](../dev/architecture.md#crypto-and-pairing)).

## Solución de problemas

| Qué ves | Qué hacer |
| --- | --- |
| `Afar's background Claude Code did not answer` | Consulta `systemctl --user status afar-host` y `journalctl --user -u afar-host -n 50`. Vuelve a ejecutar `sh afar-server.sh` para reparar la instalación. |
| El navegador indica que el enlace caducó o ya se usó | Solicita otro con `sh afar-server.sh pair-link`. Si tú no usaste el anterior, quita el navegador desconocido. |
| El navegador indica que la clave no coincide | El enlace se modificó o corresponde a otro servidor. Cancela la vinculación y pide un enlace nuevo a quien administra el servidor. |
| El servidor aparece sin conexión en el navegador | El servidor está apagado o Claude Code dejó de ejecutarse en segundo plano. Reinicia el servicio con `systemctl --user restart afar-host`. |
| Una sesión nueva no llega a iniciarse | El navegador indica el motivo. Quizá debas iniciar sesión en Claude Code (ejecuta `claude` y luego `/login`), responder las preguntas iniciales (ejecuta `claude` y respóndelas) o actualizar una versión antigua (`claude update`). |
| Tras reiniciar el servidor, nada responde hasta que alguien inicia sesión | Activa la persistencia de los servicios de usuario con `sudo loginctl enable-linger <user>`. |
| Las sesiones se cierran tras 30 minutos de inactividad | Falta tmux y las sesiones se ejecutan sin terminal. Instálalo con `sudo apt-get install tmux`. |
| `could not start afar-host.service` al usar `sudo -iu` | Esa cuenta aún no tiene un gestor de servicios de usuario. Ejecuta `sudo loginctl enable-linger <user>` y después vuelve a ejecutar el script. |

Para desactivarlo, ejecuta `/afar keep-off` en una sesión de Claude Code en el servidor. El comando detiene el proceso de Claude Code en segundo plano y elimina su servicio. Las sesiones ya abiertas desde el navegador siguen en marcha. El servicio solo detiene su propio proceso (`KillMode=process`), así que puedes reiniciarlo sin interrumpir el trabajo de nadie o ejecutar keep-off desde una de esas sesiones. Las sesiones continúan en tmux: `tmux ls` las muestra con nombres del tipo `afar-...` y `tmux kill-session -t afar-...` cierra una de ellas. Las que no tienen ventana terminan a los 30 minutos de inactividad. Con el servicio detenido, los teléfonos y navegadores ya no pueden acceder a ellas.

En servidores macOS, ejecuta `/afar keep-on` desde una sesión de Claude Code en lugar del script. Instala un LaunchAgent que arranca al iniciar sesión. En otras distribuciones Linux, el script funciona si `curl` y `tmux` ya están instalados, ya que solo instala paquetes con apt. Sin systemd, el servicio se inicia desde cron. El comando `/afar keep-off` deja esa línea en el crontab. Elimínala con `crontab -e`.
