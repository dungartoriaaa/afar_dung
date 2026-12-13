<div align="center">

<img src="../../design/brand/afar-app-icon.svg" width="84" alt="Icono de Afar">

# Afar

### Claude Code en tu teléfono. Claude en tu propio Chrome.

Sigue tus sesiones en vivo, aprueba llamadas a herramientas y envía mensajes desde cualquier lugar.<br>
Deja que Claude trabaje en los perfiles de Chrome en los que ya tienes sesión iniciada.<br>
No tienes que iniciar sesión en el teléfono ni volver a hacerlo en Chrome. Gratis y de código abierto, con cifrado de extremo a extremo.

[![Licencia MIT](https://img.shields.io/badge/license-MIT-0E7C6F)](../../LICENSE)
[![Claude Code 2.1.287+](https://img.shields.io/badge/Claude%20Code-2.1.287%2B-0E7C6F)](#preguntas-frecuentes)
[![Windows | macOS | Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0E7C6F)](#primeros-pasos)
[![9 idiomas](https://img.shields.io/badge/app-9%20languages-0E7C6F)](../es/phone-app.md)

<sub>[English](../../README.md) · [Tiếng Việt](README.vi.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Português (Brasil)](README.pt-BR.md) · [Deutsch](README.de.md) · [Français](README.fr.md)</sub>

<br>

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-tall.webp">
  <source srcset="../../docs/media/screens/hero.webp" type="image/webp">
  <img src="../../docs/media/screens/hero.png" width="100%" alt="Afar en un navegador de escritorio y en un teléfono. Ambos muestran la misma sesión de Claude Code en DEV-LAPTOP, con dos de cuatro tareas completadas, una edición en src/cart.ts y la pregunta ¿Ejecutar este comando? para npm run migrate:dev, con las opciones Sí, Sí y no volver a preguntar, y No.">
</picture>

**[Primeros pasos](#primeros-pasos)** · [Control remoto](#control-remoto-desde-tu-teléfono) · [Chrome](#claude-en-tu-propio-chrome) · [Privacidad](#privacidad-y-seguridad) · [Documentación](../es/README.md) · [Preguntas frecuentes](#preguntas-frecuentes) · [Sitio web](https://nk-batman21.github.io/afar/es/)

</div>

<br>

## Por qué Afar

- **En las sesiones que ya usas.** Afar es un plugin de Claude Code, así que no tienes que abrir otra app. Funciona dentro de las sesiones que ya abres en una terminal, en Claude Desktop o en un servidor por SSH.
- **No tienes que iniciar sesión en el teléfono ni volver a hacerlo en Chrome.** No necesitas una cuenta de Afar. Basta con vincular el teléfono a tu computadora. Claude Code mantiene su sesión abierta. Claude usa tu perfil de Chrome, así que puedes seguir usando los sitios donde ya iniciaste sesión. La extensión tampoco tiene cuenta propia.
- **Vinculado a tu computadora.** Escanea un código QR y escribe seis dígitos en la computadora. Solo los teléfonos y navegadores que apruebes pueden ver las sesiones de esa computadora.
- **Cifrado de extremo a extremo.** Los mensajes, la salida, los nombres de archivo y los títulos se cifran en tu computadora. El relay reenvía los datos cifrados.
- **Sin puertos abiertos ni VPN.** La computadora solo realiza conexiones salientes, así que puedes acceder a una portátil en casa o a un servidor detrás de NAT.
- **Tu navegador, en tu computadora.** Claude trabaja en tus perfiles de Chrome en esa computadora, en un grupo de pestañas propio y sin intermediarios en la nube.

## Control remoto desde tu teléfono

Empieza una tarea larga frente a la computadora y, cuando te vayas, sigue desde el teléfono. En el teléfono ves en tiempo real lo mismo que en la terminal y puedes responder a Claude Code con las mismas opciones.

<p align="center">
  <img src="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-wide.webp" width="100%" alt="Animación breve en bucle. Claude sigue trabajando en la computadora mientras el teléfono muestra la misma sesión en vivo. Un comando queda pendiente y se aprueba desde el teléfono.">
</p>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-home.webp" alt="La pantalla de inicio de DEV-LAPTOP muestra dos sesiones bajo Te necesita y cinco bajo Recientes. El proyecto site está desplegado y abajo hay un campo para iniciar una sesión."><br><b>Todas las sesiones en vivo.</b> En cada computadora vinculada, primero aparece lo que requiere tu atención y luego las sesiones recientes por proyecto.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-thread.webp" alt="Una sesión a mitad de turno, con un plan, un bloque de código, un archivo editado con +6 -4, una migración ejecutada, dos de cuatro tareas completadas y la respuesta de Claude llegando en vivo."><br><b>Mira cómo trabaja.</b> Las respuestas aparecen mientras Claude las escribe. Puedes ver qué hizo en cada paso y las diferencias en cada archivo editado.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-approve.webp" alt="Claude pide permiso para ejecutar npm run migrate:dev. Toca Sí para permitirlo una vez, mantén pulsada la segunda opción para guardar la regla en este proyecto o elige No."><br><b>Aprueba desde cualquier lugar.</b> Las opciones aparecen tal como las presenta Claude Code. Decide quien responda primero, desde el teléfono o la computadora.</td>
</tr>
<tr>
<td valign="top"><img src="../../docs/media/screens/phone-composer.webp" alt="El menú del botón más junto al campo de mensaje muestra Agregar foto, Añadir archivo (se guarda en uploads/ dentro del proyecto) y Comandos /."><br><b>Envía fotos y archivos.</b> Adjunta fotos y archivos de hasta 25 MB. Se guardan en <code>uploads/</code> dentro del proyecto. Escribe <code>/</code> para ver los comandos.</td>
<td valign="top"><img src="../../docs/media/screens/phone-model.webp" alt="El menú de modelos muestra Predeterminado (recomendado) Opus 5.5, Opus 5.5 marcado, Fable 5.2, Sonnet 5.5, Haiku 5.5 y, en Más modelos, Opus 5.5 1M y Opus en modo plan."><br><b>Los mismos controles.</b> Ajusta el modelo, el esfuerzo y el modo de permisos. Consulta el uso del contexto y cuándo se restablece cada límite del plan.</td>
<td valign="top"><img src="../../docs/media/screens/phone-new-session.webp" alt="En DEV-LAPTOP, la pantalla «Dónde empezar» permite elegir una carpeta, crear una con «Carpeta nueva» o seleccionar un proyecto de la lista, donde se muestra su ruta."><br><b>Inicia sesiones nuevas.</b> Elige un proyecto o una carpeta y un modo de permisos. Puedes adjuntar archivos al primer mensaje. Las sesiones inactivas de Claude Desktop se reactivan cuando escribes.</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/media/screens/desktop-dark.webp">
  <img src="../../docs/media/screens/desktop-light.webp" width="100%" alt="Afar en un navegador de escritorio. En la barra lateral aparecen las sesiones agrupadas por proyecto. En el centro, un comando espera aprobación en la sesión abierta. A la derecha, el panel Entorno muestra el contexto, los límites, las tareas, los archivos modificados y las acciones de la sesión.">
</picture>

<p align="center"><sub>En una pantalla grande, Afar tiene una vista de escritorio con las sesiones en una barra lateral, la conversación en el centro y el entorno y los archivos a la derecha.</sub></p>

### Qué puedes hacer

| | |
| --- | --- |
| **Seguir** | Consulta las sesiones en vivo de cada computadora, las respuestas a medida que llegan, los pasos de las herramientas, las diferencias, las listas de tareas, los agentes y comandos en segundo plano y los archivos modificados. Desplázate hacia arriba para cargar mensajes anteriores. |
| **Decidir** | Permite o rechaza llamadas a herramientas con las opciones de Claude Code, incluida la de no volver a preguntar. Responde sus preguntas y aprueba planes. Si se produce un error o se agota el tiempo de espera, la solicitud queda sin aprobar. |
| **Escribir** | Envía mensajes, fotos, archivos y comandos con barra. **Detener el turno actual** funciona como Esc en la terminal. Si envías un mensaje mientras Claude trabaja, queda en cola igual que al escribirlo en la terminal. También puedes dictar un mensaje, que tu propia computadora convierte en texto, y escuchar una respuesta en voz alta. |
| **Iniciar y gestionar** | Inicia sesiones en cualquier proyecto, en la terminal o en Claude Desktop. Fija, renombra, archiva, restaura y elimina sesiones. |
| **Recibir avisos** | Recibe notificaciones push cuando Claude te necesite o termine. Bloquea la app con Face ID, huella o código. |

Conoce cada pantalla en [La app del teléfono](../es/phone-app.md).

### Qué queda en la computadora

Afar se ajusta a lo que Claude Code y Claude Desktop permiten a un plugin.

- **Modo de una sesión activa en la terminal.** Desde el teléfono solo puedes cambiarla a Plan. Una sesión de Claude Desktop admite los modos que ofrece Desktop (Claude Code 2.1.335 o posterior). Antes de cambiar a un modo que pide menos confirmaciones, Desktop te pide que confirmes en la computadora.
- **Modos para una sesión nueva.** En la terminal, Automático y Omitir permisos están disponibles si ya los aceptaste una vez en Claude Code. Desde el teléfono, Claude Desktop inicia sesiones como máximo con el modo de la sesión en que se ejecuta Afar y excluye el modo No preguntar.
- **Configuración, plugins, servidores MCP e inicio de sesión.** Los comandos que los cambian y `/login` solo se ejecutan en la computadora. Lo mismo se aplica a borrar el contexto y a usar Ultraplan al aprobar un plan.
- **Los comandos que abren un panel en la terminal**, como `/usage`, `/cost` y `/stats`, no están disponibles en el teléfono. El teléfono tiene su propio panel de uso. Si escribes solo `/plan`, cambias al modo Plan.
- **Retirar un mensaje en cola.** En Claude Code 2.1.335 o posterior, un mensaje enviado a mitad de turno pasa a Claude Code de inmediato. **Editar** y **Quitar** solo aparecen mientras el mensaje siga en la cola de la computadora.
- **Archivar en una terminal.** Solo Claude Desktop permite archivar sesiones. Para eliminar desde el teléfono una sesión que está trabajando, primero termínala en la computadora.
- **Modo prudente de Chrome.** Solo puedes activarlo o desactivarlo en la computadora.

## Claude en tu propio Chrome

Pídele a Claude que revise una página, recorra un flujo o rellene un formulario. Trabaja en tu propio Chrome, en el perfil con sesión iniciada que elijas y en un grupo de pestañas propio. Puedes ver cada paso y captura en la sesión, desde la computadora o el teléfono.

<picture>
  <source srcset="../../docs/media/chrome/at-work.webp" type="image/webp">
  <img src="../../docs/media/chrome/at-work.png" width="100%" alt="A la izquierda, Chrome muestra un grupo azul llamado Revisar precios con dos pestañas de Claude, la página de precios abierta y el panel de Afar Browser Link con estado Conectado. A la derecha, la misma sesión de Claude Code en Afar lista cada paso en Chrome, desde el perfil elegido y la página abierta hasta el clic en Anual y dos capturas.">
</picture>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-chrome.webp" alt="Una sesión en el teléfono muestra cómo Claude elige el perfil Trabajo de Chrome, abre example.com/pricing, toma una captura, hace clic en Anual y toma otra captura."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/popup.png" alt="El panel de Afar Browser Link muestra Conectado, En el grupo de pestañas de Claude, los grupos por sesión, los controles Acceso completo a DevTools y Modo prudente, y Detener a Claude en este navegador."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/hand-over.png" alt="En el panel de una pestaña que abriste tú, elige la sesión Arreglar el proceso de pago y pulsa Dejar que Claude use esta pestaña."></td>
</tr>
<tr>
<td valign="top"><b>Cada paso en la sesión.</b> Puedes ver qué perfil eligió Claude, qué páginas abrió, dónde hizo clic, qué formularios usó y las capturas.</td>
<td valign="top"><b>Un panel en el navegador.</b> Consulta el grupo de Claude para cada sesión, activa el Acceso completo a DevTools o el Modo prudente y detén a Claude en este navegador con un botón.</td>
<td valign="top"><b>Cede una pestaña.</b> En una pestaña que ya tengas abierta, elige la sesión y haz clic una vez. La pestaña se añade al grupo de esa sesión.</td>
</tr>
</table>

- **Sin volver a iniciar sesión.** Tus sesiones en los sitios de ese perfil siguen abiertas. La extensión no tiene cuenta propia ni te pide que inicies sesión.
- **Claude elige el perfil y te dice cuál.** Si le dices «usa mi perfil Trabajo», ese perfil queda como predeterminado en esa computadora.
- **Tus pestañas siguen siendo tuyas.** Claude usa su propio grupo y no mueve tus pestañas. Si escribes en una pestaña que está usando, espera a que se la devuelvas.
- **Tú tienes el control.** Tú introduces las contraseñas, los códigos y los números de tarjeta. El Modo prudente, desactivado por defecto, pide confirmación antes de entrar en un sitio nuevo o de hacer clic para enviar, borrar o pagar.
- **Conexión local.** La extensión solo se comunica con Afar en la misma computadora. La conexión no pasa por servidores ni por intermediarios en la nube.

Consulta la configuración y las reglas en [Chrome](../es/chrome.md).

## Primeros pasos

### Instala Afar

Necesitas Claude Code 2.1.287 o posterior (`claude --version`). Claude Desktop ya incluye una versión posterior.

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Abre una sesión nueva de Claude Code o escribe `/reload-plugins` en una sesión ya abierta. También puedes decirle a Claude «instala el plugin Afar desde nk-batman21/afar». Para otros agentes y shells, consulta [Configurar Afar con un agente de IA](../es/agents.md) o pídele al agente que lea [llms.txt](../../llms.txt).

### Vincula tu teléfono

Escribe `/afar`. La primera vez, Afar te pregunta cómo se conectará el teléfono a esta computadora. Pulsa **Enter** para usar la opción recomendada ([¿cuál?](#cómo-se-conecta-tu-teléfono-a-la-computadora)). Escanea el código QR con el teléfono y escribe en la computadora el código de 6 dígitos que aparece en el teléfono.

En iPhone, añade Afar a la pantalla de inicio desde Compartir, **Añadir a pantalla de inicio**, y vincúlalo desde allí. En iPhone, las notificaciones solo funcionan en la app de la pantalla de inicio. Para un navegador de escritorio, `/afar pair link` muestra un enlace de un solo uso.

### Conecta Chrome

Este paso es opcional. Pídele a Claude «conecta mi Chrome». Claude configura el programa auxiliar y te indica qué carpeta cargar en `chrome://extensions` una vez por perfil ([pasos](../es/chrome.md#configuración-inicial-de-cada-perfil)).

Si algo falla, escribe `/afar doctor`. Comprueba la instalación, el programa auxiliar y el relay, y te dice qué corregir. Consulta [Primeros pasos](../es/getting-started.md).

## Cómo se conecta tu teléfono a la computadora

El teléfono y la computadora se conectan a través de un relay que solo ve mensajes cifrados. Si la red lo permite, establecen un [enlace directo](../es/direct-link.md) cifrado entre ambos.

| Relay | Para qué sirve | Configuración |
| --- | --- | --- |
| **En esta computadora con Tailscale Funnel** (recomendado) | Uso diario, sin servidor | `/afar relay`. Inicia sesión una vez con una cuenta gratuita de Tailscale. Afar se encarga del resto ([guía](../es/no-server.md)) |
| **Tu propio relay en Cloudflare** | Sin servidor, con el plan gratuito | `/afar relay`, elige Cloudflare e inicia sesión una vez ([guía](../es/deploy.md#tu-cuenta-de-cloudflare-configurada-por-afar)) |
| **Tu propio servidor**, privado o público | Un equipo o una máquina siempre encendida | `afar-core relay serve --team` con una clave de acceso, HTTP en una red local o HTTPS detrás de Caddy ([paso a paso](../es/self-hosted-relay.md)) |
| **Relay compartido de Afar** (experimental) | Una prueba rápida | No requiere configuración. Como lo usa todo el mundo, puede ir lento o dejar de estar disponible |

En un relay propio, solo tus computadoras pueden crear salas. El relay de esta computadora usa un secreto local. En Cloudflare y en tu servidor se usa una clave de acceso.

Para más detalles, consulta [Relays](../es/relays.md).

## Privacidad y seguridad

- **El relay no puede leer tus sesiones.** Solo ve direcciones IP, tiempos, tamaños de mensajes y qué teléfono se comunica con qué computadora. El contenido va cifrado.
- **Se guarda poco.** Un buzón cifrado conserva mensajes para los teléfonos sin conexión, un día para la mayoría y una semana si hay una decisión pendiente.
- **Tú apruebas cada dispositivo.** Para vincularlo necesitas el código QR y escribir el código de 6 dígitos en la computadora. Puedes quitar un teléfono desde cualquiera de los dos dispositivos cuando quieras.
- **Sin acceso a tus credenciales de Claude.** Afar nunca lee, envía ni retransmite tus tokens OAuth o claves de API, y tampoco llama a un modelo por su cuenta.
- **El teléfono ofrece las opciones de la computadora.** Si una opción de no volver a preguntar guarda una regla permanente, tienes que mantenerla pulsada un momento. Para cambiar a un modo que pide menos confirmaciones, confirma en la computadora.

Consulta [Privacidad y seguridad](../es/privacy-security.md). Para informar de una vulnerabilidad, sigue [SECURITY.md](../../SECURITY.md).

## Actualizar Afar

Afar busca actualizaciones una vez al día. Cuando hay una versión nueva, te avisa en la computadora y en la app del teléfono. Escribe `/afar update`, toca **Actualizar** en el teléfono o dile a Claude «Actualiza Afar». Afar actualiza el plugin y recarga cada sesión abierta cuando queda inactiva. También actualiza el programa auxiliar, el relay que se ejecuta en esta computadora y la extensión de Chrome. Tus vinculaciones, sesiones y ajustes se conservan. Para más detalles, consulta [Actualizar Afar](../es/updating.md).

## Comandos

| Comando | Qué hace |
| --- | --- |
| `/afar` | Abre el panel de Afar con el código QR y el código de vinculación, los dispositivos, la configuración y las cuentas |
| `/afar pair link` | Muestra un enlace de vinculación de un solo uso para un navegador |
| `/afar doctor` | Comprueba la configuración y te dice qué corregir |
| `/afar relay` | Elige o cambia el relay. Con `/afar relay update` actualizas el relay de esta computadora en el momento |
| `/afar keep-on` / `keep-off` | Mantiene esta computadora accesible con todas las ventanas de Claude Code cerradas, o desactiva esa opción |
| `/afar chrome connect` | Permite que Claude use tus perfiles de Chrome |
| `/afar account` | Lista y añade cuentas de Claude Code y cambia entre ellas |
| `/afar hide` / `show` | Oculta una sesión en tus teléfonos o vuelve a mostrarla |
| `/afar update` | Actualiza Afar en el momento |
| `/afar voice on` | Escribir con la voz en la app del teléfono; esta computadora la pasa a texto. `/afar voice off` la elimina |

Casi nunca tienes que escribirlos. Basta con decir «vincula mi teléfono», «conecta mi Chrome» o «deja esto en marcha mientras estoy fuera».

## Preguntas frecuentes

### ¿Cuánto cuesta?

Nada. Afar tiene licencia MIT y no llama a modelos por su cuenta. Un mensaje desde el teléfono usa Claude igual que si lo escribieras en la computadora.

### ¿Necesito una cuenta?

No necesitas una cuenta de Afar ni tienes que iniciar sesión en el teléfono o en la extensión de Chrome. Claude Code mantiene su sesión abierta y Claude usa tu perfil de Chrome, con las sesiones que ya tienes abiertas en tus sitios. Solo necesitas una cuenta de Tailscale o Cloudflare si eliges su relay.

### ¿Qué versiones de Claude Code admite?

La 2.1.287 o posterior, tanto en la terminal como en Claude Desktop. El control de Chrome requiere la 2.1.328 o posterior. Para cambiar el modo de una sesión de Claude Desktop desde el teléfono y usar **Enviar ya**, necesitas la 2.1.335 o posterior.

### ¿En qué se diferencia de Remote Control?

Remote Control de Claude Code usa tu cuenta de Claude y muestra las sesiones en todos los dispositivos en los que has iniciado sesión. Afar vincula cada computadora con los dispositivos que apruebes, te permite acceder desde el teléfono sin iniciar sesión y añade control de Chrome en esa computadora.

### ¿Qué pasa si mi computadora entra en suspensión?

Claude Code se pausa. Los mensajes que envíes mientras tanto quedan en espera, cifrados, y llegan cuando la computadora se reactiva.

### ¿Puedo dejar una computadora encendida durante días y usar solo el teléfono?

Sí. Escribe `/afar keep-on` para que la computadora siga accesible con todas las ventanas de Claude Code cerradas, mantenla activa y contrólala desde el teléfono. En un servidor, ejecuta Claude Code en `tmux`. Consulta [Servidores por SSH](../es/server.md).

### ¿Tengo que aprenderme los comandos de Afar?

No. Afar incluye skills, así que puedes decir «vincula mi teléfono», «conecta mi Chrome» o «me voy a casa, deja esto en marcha». Claude te pide confirmación en la computadora antes de cambiar un ajuste como el relay. Tú te encargas de lo que requiere tu intervención, como escanear el código QR o añadir la extensión de Chrome.

### ¿El teléfono recibe mi código?

El teléfono muestra lo que ves en la sesión, incluidas las respuestas, los pasos de las herramientas y su salida, las diferencias, las imágenes y los archivos del proyecto en el panel de archivos. Todo va cifrado de extremo a extremo.

### ¿Qué se prueba y en qué entornos?

Las pruebas del plugin se ejecutan en Claude Code 2.1.287 y 2.1.335, junto con las de la app del teléfono, el protocolo, el relay, el programa auxiliar y la extensión. La app del teléfono se prueba en Chromium y WebKit sin interfaz gráfica, con tamaños de pantalla de teléfono y de escritorio, en los nueve idiomas. Las sesiones en vivo se comprobaron en Claude Code 2.1.341 en Linux con un relay propio. Las pruebas de herramientas de sesión de Claude Desktop usan implementaciones simuladas. Los últimos cambios quedan por comprobar en un iPhone físico y en macOS.

Encontrarás más respuestas en [Preguntas frecuentes](../es/faq.md). Si tienes problemas, consulta [Solución de problemas](../es/troubleshooting.md) o ejecuta `/afar doctor`.

## Documentación

- **Guías** · [Primeros pasos](../es/getting-started.md) · [La app del teléfono](../es/phone-app.md) · [Chrome](../es/chrome.md) · [Relays](../es/relays.md) · [Cuentas](../es/accounts.md) · [Servidores por SSH](../es/server.md) · [Actualizar](../es/updating.md) · [Preguntas frecuentes](../es/faq.md) · [Solución de problemas](../es/troubleshooting.md) · [Privacidad y seguridad](../es/privacy-security.md)
- **Para desarrolladores** · [Arquitectura](../dev/architecture.md) · [Protocolo](../dev/architecture.md#protocol) · [Pruebas](../dev/testing.md) · [Publicar versiones](../dev/releasing.md)
- **Toda la documentación en 9 idiomas** · [docs/README.md](../es/README.md)

## Contribuir

Los informes de errores, las correcciones y las pruebas son las aportaciones más útiles. Si quieres proponer una función nueva, abre primero un issue. Afar limita su alcance deliberadamente. Para informar de problemas de seguridad, sigue el proceso en [SECURITY.md](../../SECURITY.md).

```sh
pnpm install
pnpm typecheck
pnpm test
```

Lee [CONTRIBUTING.md](../../CONTRIBUTING.md) y [Pruebas](../dev/testing.md) antes de abrir un pull request.

## Licencia

[MIT](../../LICENSE). Afar es un proyecto independiente. Anthropic no lo ha creado ni lo respalda.

El autor pide, por cortesía y sin que sean condiciones de la licencia, que le consultes antes de usar Afar en tu producto o servicio y que evites descompilar o hacer ingeniería inversa de sus compilaciones con herramientas de IA. Puedes consultar aquí todo el código fuente.
