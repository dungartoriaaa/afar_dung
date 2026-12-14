# Sin servidor: el relay en tu computadora

<sub>[English](../no-server.md) · [Tiếng Việt](../vi/no-server.md) · [简体中文](../zh-CN/no-server.md) · [日本語](../ja/no-server.md) · [한국어](../ko/no-server.md) · **Español** · [Português (Brasil)](../pt-BR/no-server.md) · [Deutsch](../de/no-server.md) · [Français](../fr/no-server.md)</sub>

La opción más duradera para usar Afar es que tu computadora haga de relay. No necesitas un servidor de Afar, una cuenta de Cloudflare ni un servidor propio. Tampoco tienes que instalar nada en el teléfono. Basta con una cuenta gratuita de Tailscale, Tailscale en la computadora y unos minutos para configurarlo. Después, el relay se inicia cada vez que inicias sesión.

Así funciona: `afar-core relay serve` se ejecuta en segundo plano en `127.0.0.1:8788` y ofrece la misma API que el relay compartido de Afar ([core/README.md](../../core/README.md#home-relay)). [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) le asigna una dirección pública fija, `https://<machine>.<tailnet>.ts.net`, con un certificado válido. La app del teléfono puede acceder desde cualquier lugar, como a cualquier sitio https. Afar traslada los teléfonos vinculados a esa dirección sin que tengas que volver a escanear el código. Los mensajes siguen cifrados de extremo a extremo, como en todos los relays. También es la opción más rápida si no usas el socket del programa auxiliar: Afar lee el relay en `127.0.0.1` y envía los mensajes a esa misma dirección. El relay mantiene la consulta abierta hasta que llega un mensaje del teléfono. Así no hay que esperar a un temporizador ni dar una vuelta por Funnel.

Qué necesitas:

- Una [cuenta gratuita de Tailscale](https://login.tailscale.com/start) y Tailscale solo en esta computadora. En el teléfono no necesitas la app de Tailscale ni una VPN.
- Mantener la computadora encendida y sin suspender, como con cualquier relay: ahí se ejecutan tus sesiones.
- Claude Code con Afar ([primeros pasos](getting-started.md#1-instala-afar)).

¿No tienes la app de Tailscale? Afar también puede publicar el relay con su nodo de Tailscale integrado. Solo tienes que iniciar sesión una vez en el navegador, sin instalar nada. Si eliges **On this computer, no server** y no tienes la app, Afar usa ese nodo. Consulta [no-server-embedded.md](../dev/no-server-embedded.md).

## Configuración manual

### 1. Instala Tailscale con un comando

| Sistema | Comando | Cómo iniciar sesión |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e` ([Tailscale en Windows](https://tailscale.com/kb/1022/install-windows)) | Haz clic en el icono de Tailscale de la barra de tareas, elige **Log in** e inicia sesión en el navegador. |
| macOS | `brew install tailscale && sudo brew services start tailscale` ([Tailscale con Homebrew](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)) | Ejecuta `sudo tailscale up --operator=$USER` e inicia sesión en el navegador que se abre. |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh` ([Tailscale en Linux](https://tailscale.com/kb/1031/install-linux)) | Ejecuta `sudo tailscale up --operator=$USER` e inicia sesión en el navegador que se abre. |

En Mac, la [tabla de variantes de Tailscale](https://tailscale.com/kb/1065/macos-variants) solo indica que Funnel es compatible con `tailscaled`, la versión de código abierto que instala Homebrew. No incluye la app del App Store ni la independiente. Tailscale advierte que esa variante ha pasado menos pruebas. Si ya usas la app de Tailscale y Funnel funciona, Afar la aprovecha tal cual. Con `--operator=$USER` tu usuario puede publicar un puerto sin `sudo` ([referencia de la CLI](https://tailscale.com/kb/1080/cli)).

### 2. Deja el resto en manos de Afar

En Claude Code, escribe `/afar relay` y elige **On this computer, no server (Tailscale Funnel)**. También puedes pulsar **Make it unlimited** en la fila **Relay** del panel `/afar` (**Change** si ya usas un relay propio) o pedirle a Claude que ejecute el relay en esta computadora. Si aún no has vinculado un teléfono, la primera vez que abras `/afar` se te preguntará cómo quieres conectar el teléfono antes de mostrar el código QR. Elige la misma opción, que aparece como recomendada si está disponible. En ese caso, elegirla ya cuenta como confirmación. Si entras por `/afar relay`, confirma una vez. Afar hace lo siguiente:

1. Comprueba que hayas iniciado sesión en Tailscale y lee la dirección de la computadora. Si falta Tailscale, la sesión está cerrada o el servicio está detenido, te indica qué hacer: instalarlo, iniciar sesión o conectarte desde su icono. En cuanto te conectes, Afar continuará solo.
2. Copia su programa auxiliar a una carpeta privada e inicia allí el relay. Para que se ejecute cada vez que inicies sesión, crea una tarea programada en Windows (se ejecuta fuera de Claude Desktop y sigue activa aunque cierres Claude Code), un LaunchAgent en macOS o un servicio de usuario de systemd con *lingering* en Linux. En Linux así se inicia también al arrancar el sistema, antes de que alguien inicie sesión.
3. Ejecuta `tailscale funnel --bg 8788`. La configuración se conserva aunque reinicies la computadora.
4. Espera a que responda la dirección pública y traslada allí tus teléfonos. Cada uno cambia la próxima vez que abras Afar en él.

### 3. Autoriza Funnel una vez

La primera vez, Tailscale puede generar un enlace para activar Funnel en tu tailnet. Afar te lo muestra. Ábrelo y autoriza el cambio. Es el único clic que necesitas en la consola de administración de Tailscale y también activa los certificados HTTPS de tu tailnet. Afar vuelve a consultar Funnel cada pocos segundos y continúa automáticamente en cuanto esté activo. Un certificado nuevo puede tardar un minuto.

Si elegiste esta opción la primera vez que abriste `/afar`, aparecerá el código QR en cuanto responda el relay. Si configuraste el relay con `/afar relay` antes de vincular el teléfono, escribe `/afar` y escanea el código QR. En ambos casos, el teléfono se vincula directamente a tu relay.

## Configuración con un agente de IA

Pega estas instrucciones en Claude Code o en otro agente con acceso a un shell, como Codex o Cursor. Indican qué pasos requieren tu intervención.

```text
Set up Afar's "no server" relay on this computer, following
https://github.com/nk-batman21/afar/blob/main/docs/no-server.md.

1. Find the OS. Check Tailscale with `tailscale status --json` (on Windows also
   "C:\Program Files\Tailscale\tailscale.exe"; on a Mac also /opt/homebrew/bin/tailscale).
2. If Tailscale is missing, tell me the one install command for this OS from the
   guide and run it once I agree. Do not add flags.
3. If BackendState is not "Running", stop and ask me to sign in: on Windows from the
   Tailscale icon in the taskbar, on macOS and Linux with `sudo tailscale up --operator=$USER`.
   I sign in myself; never type a password or code for me.
4. If Afar is not installed in Claude Code, run `claude plugin marketplace add nk-batman21/afar`
   then `claude plugin install afar@afar`, and tell me to restart Claude Code.
5. In Claude Code with Afar loaded, call the tool relay_setup_here. It asks me before it
   changes anything. In another agent, tell me to type /afar relay in Claude Code and choose
   "On this computer, no server (Tailscale Funnel)".
6. If it answers with a login.tailscale.com link, give me the link: I approve Funnel there
   once. Then call relay_setup_here again (or ask me to choose it again).
7. When it says "Afar now uses https://...ts.net", tell me to open Afar on my phone once
   so it switches. If no phone is paired yet, tell me to type /afar and scan the QR code.
```

Tú debes iniciar sesión en Tailscale, autorizar Funnel una vez, confirmar la pregunta de Afar y escanear el código QR si todavía no has vinculado ningún teléfono.

## Actualizaciones

El servicio ejecuta copias de `afar-core` y, si usas el nodo integrado, de `afar-net` desde la carpeta del relay. Así, descargar otra versión no interfiere con el programa en ejecución. Tras una actualización de Afar, la primera sesión que abras en Claude Code compara cada copia con el programa que usa Afar: la versión fijada o la indicada en `AFAR_CORE_BIN` o `AFAR_NET_BIN`. Si son distintas, reemplaza la copia y reinicia el servicio, conserva las salas en `data` y muestra este mensaje en la transcripción: **Updated the relay on this computer to afar-core &lt;version&gt;.** Puedes ver la última actualización en la fila **Relay update** de `/afar doctor`. La actualización se ejecuta en segundo plano sin bloquear ningún turno. Una recarga en caliente de Afar no inicia una actualización.

- **Una sesión a la vez.** Si se inician varias sesiones a la vez, solo una se encarga de actualizar. Para ello adquiere un bloqueo temporal en el almacén de Afar y lo renueva mientras espera. Si termina en mitad de una actualización, otra sesión se hace cargo cinco minutos después.
- **Un intento por programa.** Si no se puede reemplazar la copia, vuelve a arrancar la anterior. Afar solo lo vuelve a intentar cuando cambia el programa, por ejemplo con la siguiente actualización o al recompilarlo en la ruta de `AFAR_CORE_BIN`. Para repetir la configuración de inmediato, usa `/afar relay`.
- **En un momento de inactividad.** El reinicio solo obliga a los teléfonos con Afar abierto a reconectarse durante unos segundos. En la computadora no se interrumpe nada. Afar espera a que ninguna sesión esté ejecutando su turno principal (transmitiendo al teléfono) y a que no queden decisiones ni preguntas pendientes. Los agentes y comandos en segundo plano no retrasan la actualización. Si en 30 minutos no hay ningún momento así, basta con que no haya decisiones ni preguntas pendientes. Los teléfonos con Afar abierto muestran «Afar está actualizando el relay de tu computadora; vuelve en unos segundos». A continuación se detiene el relay, se copia el nuevo programa y se inicia. En Windows puede haber que reintentar la copia durante unos segundos hasta que el programa libere su archivo. Si la sesión termina antes, otra lo hará más tarde.
- **Actualización inmediata desde la computadora.** Cuando hay una versión pendiente, aparece en la fila **Relay update** de `/afar doctor`. Si escribes `/afar relay update` en esta computadora, Afar actualiza sin esperar, todavía desde una sola sesión, y vuelve a intentar instalar un programa si antes falló. Solo puedes ejecutar el comando en la computadora, nunca desde un teléfono, un plugin ni mediante Claude. Ejecútalo una vez después de la actualización que aumentó la prioridad del relay (superior a la normal en Windows, un LaunchAgent estándar en macOS) para que el servicio arranque con la nueva prioridad ([actualizaciones](updating.md#reinicia-el-relay-local-después-de-actualizar-afar)).
- **Comprobación tras el reinicio.** Afar comprueba el puerto local y la dirección pública del relay. Si vuelve a responder en un minuto aproximadamente, aparece una línea de confirmación. Si tarda más, Afar indica que los teléfonos están intentando reconectarse y vuelve a avisar cuando pueden hacerlo. Si a los cuatro minutos sigue sin responder, explica el problema y la solución, también en `/afar doctor`.
- **Programas que Afar no verifica.** Si `AFAR_CORE_BIN` o `AFAR_NET_BIN` indica un programa, Afar solo lo ejecuta sin preguntar cuando está en la misma ruta que aprobaste durante la configuración. Recompilarlo en esa ruta no requiere una nueva confirmación, ya que para cambiar ese archivo hace falta acceso a la cuenta. El SHA-256 de cada copia se guarda a título informativo. Si la ruta cambia, se te pregunta una vez en la computadora. El teléfono puede mostrar la pregunta pero solo puedes responder desde la computadora. Si respondes que no o si se ejecuta en el host en segundo plano de keep-on, donde nadie puede responder, el relay conserva la copia anterior y `/afar doctor` explica el motivo.
- **Solo el servicio de Afar.** La actualización solo se ejecuta si Afar configuró el relay en esta computadora y los archivos del servicio siguen donde los dejó. Los relays de Docker se mantienen al margen.

## Tu propio dominio: carga la app desde tu computadora

Si ejecutas el relay en esta computadora, la app del teléfono también carga desde tu dirección. El QR abre `https://<machine>.<tailnet>.ts.net/`, que sirve el mismo programa auxiliar que el relay. No dependes de la app alojada por Afar ni tienes que activar nada.

1. Configura el relay como se indica arriba si todavía no está en marcha.
2. Escribe `/afar` y selecciona **New code** si ya se ve un QR. El panel muestra este mensaje debajo del código: **The app now loads from your own address:** `<machine>.<tailnet>.ts.net`.
3. Escanea el código con la cámara del teléfono y vincúlalo como de costumbre. Para recibir notificaciones en iPhone, añade Afar a la pantalla de inicio desde esa dirección: toca **Compartir** y luego **Añadir a pantalla de inicio**.

Los teléfonos que ya habías vinculado desde la app alojada por Afar han cambiado de relay automáticamente y seguirán funcionando. Si prefieres añadir Afar desde tu propia dirección, ábrela en el teléfono, añade la app a la pantalla de inicio y vincúlala con un código nuevo. Después elimina la entrada anterior en **Devices** en `/afar`.

Si tienes problemas:

- **El QR todavía abre `afar-app.afarhq.workers.dev`.** El programa auxiliar que ejecuta el relay es anterior a este cambio. Abre una sesión nueva de Claude Code para que Afar actualice el relay automáticamente (ver «Actualizaciones») o vuelve a configurarlo con `/afar relay`. Si has definido `AFAR_APP_ORIGIN`, tiene prioridad.
- **La página se abre pero indica que no puede contactar con el relay.** Comprueba que la dirección responda desde fuera: `curl https://<machine>.<tailnet>.ts.net/v1/info` debería mostrar `"app"`. Si Funnel está desactivado, `/afar relay` muestra el enlace para activarlo.
- **La página aparece en blanco o muestra una advertencia de certificado justo después de configurarla.** El certificado nuevo de Funnel puede tardar un minuto. Vuelve a cargar la página.
- **Más adelante cambias de relay.** La app instalada desde esta dirección sigue funcionando mientras la computadora la sirva. Si desactivas el relay local, el teléfono usará la copia que guardó, sin actualizaciones, hasta que lo vuelvas a vincular desde la nueva dirección.

## Límites

- **La computadora debe estar encendida y sin suspender.** Una computadora en suspensión no puede ejecutar sesiones ni responder al teléfono, con independencia del relay. Las decisiones esperan en la computadora hasta que se reactive.
- **Condiciones de Funnel.** Todos los planes de Tailscale incluyen Funnel, también el plan Personal gratuito para uso no comercial ([precios](https://tailscale.com/pricing)). El tráfico tiene un límite de ancho de banda que no se puede configurar ([Funnel](https://tailscale.com/kb/1223/funnel)). Tailscale no publica la cifra. Afar consume poco: unos pocos MB de texto cifrado por hora de seguimiento. Funnel solo funciona con TLS y en los puertos 443, 8443 o 10000.
- **Equipos.** El plan gratuito de Tailscale es de uso personal. Los equipos y empresas necesitan un plan de pago o bien otro relay, ya sea en su cuenta de Cloudflare o en un servidor ([deploy.md](deploy.md#tu-propio-relay)).
- **La dirección es pública.** El certificado de Funnel hace que `<machine>.<tailnet>.ts.net` aparezca en los registros públicos de transparencia de certificados ([HTTPS en Tailscale](https://tailscale.com/kb/1153/enabling-https)). El relay solo almacena texto cifrado y hashes de tokens. Solo los programas de esta computadora pueden crear salas porque pueden leer el secreto de su carpeta de datos. Las peticiones que llegan por Funnel u otro punto de entrada no pueden leerlo. Así, alguien que descubra la dirección no puede almacenar nada allí.
- **Un relay por computadora.** Atiende a los teléfonos vinculados a esa computadora. Si tienes otra, ejecuta su propio relay.
- **Sin TURN.** El relay no entrega credenciales de TURN. Todo el tráfico pasa por él, igual que con el relay compartido.

## Desactivar el relay

Escribe `/afar relay off` o pídele a Claude que desactive el relay de Afar en esta computadora (la herramienta `net_setup` con `way: "off"` te pide confirmación primero). La operación se rechaza mientras tus teléfonos usen el relay. En caso contrario, Afar detiene el relay y su nodo de Tailscale integrado, elimina su inicio automático y retira únicamente la ruta de Funnel que creó. Después te pregunta si quieres cerrar la sesión de Tailscale del nodo integrado. Las salas permanecen en `~/.claude/afar-relay/data` hasta que elimines la carpeta.

Si trasladas tus teléfonos a otro relay (con `/afar relay` y **Go back to the shared relay**, con `/afar relay reset` o eligiendo cualquier otro relay), el anterior se desactiva solo. Si ningún teléfono tiene que recibir el aviso del cambio, se desactiva enseguida. Si no, espera a que todos hayan abierto Afar y cambiado de relay, hasta un máximo de 7 días. Pasado ese plazo, los teléfonos que no hayan abierto la app tendrán que volver a vincularse. `/afar relay off` no espera.

También puedes hacerlo a mano una vez que tus teléfonos usen otro relay. Aquí, `dir` indica la carpeta `afar-relay` dentro de la carpeta de configuración de Claude Code, que por defecto es `~/.claude` salvo que hayas definido `CLAUDE_CONFIG_DIR`.

**Windows (PowerShell).** Detener una tarea deja en ejecución el programa que inició. Por eso también hay que terminar esos procesos:

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS.** `launchctl bootout` por sí solo deja el archivo del LaunchAgent en su sitio y el relay vuelve a arrancar la próxima vez que inicies sesión:

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux (unidades de usuario de systemd):**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

Al configurar el relay se activó el *lingering* (`loginctl enable-linger`), si no estaba ya activo, para que los servicios sigan funcionando al cerrar sesión. Puedes desactivarlo con `loginctl disable-linger "$USER"` salvo que ya lo usaras o lo necesite otro servicio, como keep-on de Afar (`afar-host.service`).

**Funnel con la app de Tailscale.** `tailscale serve status` muestra la ruta de Afar, que reenvía `https://<machine>.<tailnet>.ts.net` a `http://127.0.0.1:8788`. Elimina solo esa ruta, la que creó Afar al ejecutar `tailscale funnel --bg 8788`:

```sh
tailscale funnel --https=443 off
```

Evita `tailscale funnel reset`: también borra todos los demás ajustes de Serve y de Funnel en esta computadora ([CLI](https://tailscale.com/kb/1311/tailscale-funnel)). Con el nodo integrado no hay que eliminar nada. Al detenerlo se cierra su Funnel.

**Cerrar la sesión del nodo integrado.** Este paso es opcional. Si lo haces, tendrás que volver a iniciar sesión la próxima vez que lo configures. Después de los pasos anteriores, ejecuta `afar-net logout --state <dir>/net` desde la carpeta del relay como se indica en [no-server-embedded.md](../dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell). El comando se rechaza si el nodo sigue en ejecución.
