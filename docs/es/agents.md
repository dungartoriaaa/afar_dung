# Configurar Afar con un agente de IA

<sub>[English](../agents.md) · [Tiếng Việt](../vi/agents.md) · [简体中文](../zh-CN/agents.md) · [日本語](../ja/agents.md) · [한국어](../ko/agents.md) · **Español** · [Português (Brasil)](../pt-BR/agents.md) · [Deutsch](../de/agents.md) · [Français](../fr/agents.md)</sub>

Puedes pedir en tus propias palabras cada paso de la configuración. Claude Code instala Afar y, una vez cargado el plugin, usa las herramientas de Afar para completar cada paso. Codex, Cursor o cualquier agente que ejecute comandos de terminal también puede instalarlo. El agente te avisará cuando tengas que intervenir: reiniciar Claude Code, escanear el código QR con el teléfono, responder en la computadora, iniciar sesión en Cloudflare o cargar la extensión en Chrome con el modo de desarrollador.

Necesitas Claude Code 2.1.287 o posterior. Las herramientas de configuración de Afar (`afar_status`, `afar_doctor`, `afar_pair_phone`, `afar_keep_on`, `afar_keep_off`, `browser_connect` y `afar_dashboard`) están disponibles a partir de Claude Code 2.1.328, tanto en la terminal como en Claude Desktop. En versiones anteriores puedes completar cada paso escribiendo el comando `/afar` correspondiente.

## 1. Instala Afar

Pega estas instrucciones en Claude Code, Codex, Cursor u otro agente que pueda ejecutar comandos en esta computadora:

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

Si prefieres hacer la instalación a mano, ejecuta los mismos comandos:

**Windows (PowerShell)**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Si PowerShell no reconoce `claude`, puede que Claude Code no esté instalado para la terminal o que su carpeta no esté en PATH. Algunas instalaciones de Claude Desktop no incluyen el comando `claude`. En ese caso, escribe `/plugin install afar --marketplace nk-batman21/afar` dentro de una sesión de Claude Code.

**macOS y Linux (terminal)**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Si te conectas a un servidor por SSH, abre después Claude Code dentro de `tmux` o `screen` para que la sesión pueda seguir activa cuando cierres la ventana SSH.

## 2. Después de la instalación

Reinicia la sesión de terminal de Claude Code o la pestaña **Code** de Claude Desktop. Afar se carga al iniciar una sesión. Luego puedes pedirle a Claude lo que necesites o escribir el comando.

| Para qué | Qué pedirle a Claude | Comando equivalente | Qué debes hacer tú |
| --- | --- | --- | --- |
| Vincular el teléfono | «Vincula mi teléfono». Claude llama a `afar_pair_phone` para abrir el panel de Afar con un código QR. Si nunca has vinculado un teléfono a esa computadora, el panel te pregunta primero cómo quieres conectarte. Tú eliges la opción. | `/afar` | La primera vez, elige cómo se conectará el teléfono (pulsa **Enter** para aceptar la opción recomendada de inicio rápido). Escanea el código QR con la cámara o toca **Escanear código** en la app de Afar. Escribe en el panel de la computadora los 6 dígitos que muestra el teléfono. Claude nunca ve el código. |
| Comprobar que funciona | «¿Funciona Afar?». Claude llama a `afar_status` para consultar los teléfonos, la función de acceso con las ventanas cerradas, el relay, Chrome y los pasos pendientes. | `/afar status` | Nada. |
| Diagnosticar un problema | «No me llegan notificaciones al teléfono». Claude llama a `afar_doctor`. Hay una línea por componente que indica si funciona o explica el problema y cómo corregirlo. También comprueba Remote Control y si estás usando SSH fuera de tmux. El resultado no contiene secretos y puedes pegarlo en un issue. | `/afar doctor` | Nada. |
| Conectarte a la computadora con todas las sesiones cerradas | «Quiero poder conectarme a mi computadora mientras estoy fuera». Claude llama a `afar_keep_on`. | `/afar keep-on` | Confirma en la computadora. Déjala enchufada y evita que se suspenda: Afar no impide el reposo. Para desactivarlo, dile «Desactiva eso» (`afar_keep_off`, `/afar keep-off`). |
| Gestionar Afar desde un navegador | «Abre el panel de control de Afar». Claude llama a `afar_dashboard`. | `/afar dashboard` | El navegador predeterminado abre una página local, solo en 127.0.0.1, con un enlace válido durante un minuto y para un solo uso. La página te pide que confirmes cada cambio, incluso al vincular un teléfono. Desde allí puedes configurar el relay con los mismos pasos del panel (incluidos el enlace y el QR para iniciar sesión en Tailscale), traer una sesión de otra cuenta, ver el control de DevTools de cada perfil de Chrome y leer las últimas líneas de Afar de esta sesión. El panel se detiene al cerrar la página, tras 15 minutos sin actividad o con `/afar dashboard stop`. Claude solo recibe **opened** y sus herramientas de navegador no pueden abrir la página del panel. |
| Dejar que Claude use tu Chrome | «Conecta mi Chrome». Claude llama a `browser_connect`. | `/afar chrome connect` | Tu petición basta para continuar. Añade Afar Browser Link al perfil que quieras usar: abre `chrome://extensions`, activa **Modo de desarrollador**, elige **Cargar descomprimida** y selecciona la carpeta que indica Afar. |
| Configurar un relay propio | «Configura mi propio relay de Afar». | `/afar relay` | Para usar Cloudflare, inicia sesión allí desde el navegador. Si alojas el relay en tu servidor, ejecuta el comando indicado en ese servidor. Consulta [Relays](relays.md) y [Tu propio relay](deploy.md#tu-propio-relay). |
| Usar Afar sin servidor propio | Sigue la [guía sin servidor](no-server.md). El relay se ejecuta en esta computadora y se publica con Tailscale Funnel. | | |
| Usar Afar sin servidor ni app de Tailscale | «Configura Afar sin servidor». Claude llama a `net_setup`. El relay se ejecuta en esta computadora y el nodo de Tailscale integrado en Afar lo publica. Con `net_status` se puede seguir el progreso. | `/afar relay` y luego **On this computer, no server** | Confirma en la computadora e inicia sesión en Tailscale una vez desde el navegador. El panel te muestra la página como enlace y código QR. Si Tailscale te lo pide, autoriza HTTPS y Funnel allí. Detalles: [Tailscale integrado](../dev/no-server-embedded.md). |

Puedes pegar estos mensajes en Claude Code después de reiniciarlo:

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## Cuándo piden confirmación las herramientas

- `afar_keep_on` y `afar_keep_off` te piden confirmación en el cuadro de diálogo de Claude Code en la computadora antes de añadir o quitar nada. Un teléfono no puede responder a esas preguntas. `browser_connect` no pide confirmación: Claude lo usa cuando tu petición requiere Chrome, y la herramienta comprueba el SHA-256 esperado del programa auxiliar antes de ejecutarlo. `afar_status` y `afar_doctor` solo consultan información.
- Una vez conectado Chrome, Claude puede usar `browser_act` para realizar un paso o `browser_fill` para rellenar varios campos de texto sin enviar el formulario. Claude tiene instrucciones de no rellenar contraseñas, códigos de un solo uso ni números de tarjeta. En el modo prudente, Afar además lo impide. Con `browser_upload` puede adjuntar un archivo de esta computadora al campo correspondiente de una página. Nunca sube archivos secretos, como los `.env` o los de claves. `browser_batch` ejecuta hasta 10 pasos de `browser_act` en orden y se detiene al primer fallo o después de cualquier paso que haya requerido tu decisión. Por defecto, Afar no hace preguntas. Claude decide y te pide confirmación en el chat antes de una acción irreversible que no le hayas pedido, como enviar, pagar o eliminar. Si activas el modo prudente del perfil ([Chrome](chrome.md)), Afar te pregunta en la computadora o en un teléfono vinculado antes de abrir un sitio nuevo y antes de un clic que parezca iniciar una compra, un pago, un envío, una publicación, una eliminación, el envío de un formulario o un cambio en una cuenta. También pregunta antes de subir un archivo, indicando su nombre, y vuelve a preguntar si la página intenta enviar algo, por ejemplo, un formulario, un pago, una carga o una descarga. Claude no repite la pregunta en el chat. Si rechazas la acción, no intenta hacerla por otra vía.
- Para vincular el teléfono siempre tienes que usarlo. Claude solo sabe si se está mostrando el código QR. No ve el enlace que contiene ni el código de confirmación.
- Las reglas de permisos de Claude Code siguen vigentes. Por ejemplo, una regla que deniegue `mcp__afar__afar_keep_on` impide el uso de esa herramienta.
- Si nadie puede responder, por ejemplo, al usar `claude -p` o una app que controle Claude Code mediante el SDK, las herramientas que requieren tu intervención no se ejecutan e indican qué comando puedes escribir. `afar_status` y `afar_doctor` siguen respondiendo.

## Agentes que no cargan Afar

Codex, Cursor y otros agentes con acceso a la terminal pueden instalar Afar con los pasos anteriores y comprobar la instalación con `claude plugin list`. Las herramientas de Afar se ejecutan dentro de las sesiones de Claude Code. Para completar la configuración, abre Claude Code en la computadora, en una terminal o en Claude Desktop, y pide allí lo que necesites o escribe los comandos de la tabla. Ejecutar `claude -p "pair my phone"` no vincula ningún teléfono: no hay nadie que pueda escanear el código.
