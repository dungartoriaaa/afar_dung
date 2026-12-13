# Primeros pasos

<sub>[English](../getting-started.md) · [Tiếng Việt](../vi/getting-started.md) · [简体中文](../zh-CN/getting-started.md) · [日本語](../ja/getting-started.md) · [한국어](../ko/getting-started.md) · **Español** · [Português (Brasil)](../pt-BR/getting-started.md) · [Deutsch](../de/getting-started.md) · [Français](../fr/getting-started.md)</sub>

Con Afar puedes seguir y controlar las sesiones de Claude Code de tu computadora desde un teléfono, una tablet o un navegador de escritorio. En unos minutos tendrás Afar instalado y el teléfono vinculado.

## Qué necesitas

- Claude Code 2.1.287 o posterior en una terminal o en Claude Desktop. Puedes comprobar la versión con `claude --version`. Claude Desktop ya incluye una versión más reciente.
- Windows, macOS o Linux.
- Un teléfono o un navegador con el que puedas escanear un código QR o abrir un enlace.

## 1. Instala Afar

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Para cargar Afar en las sesiones que ya estaban abiertas, escribe `/reload-plugins` en cada una. También puedes abrir una sesión nueva.

Otra opción es pedírselo a Claude: «Instala el plugin Afar desde nk-batman21/afar». Si usas Codex, Cursor o una terminal sin agente, consulta [Configurar Afar con un agente de IA](agents.md).

## 2. Elige cómo se conectará el teléfono a la computadora

Escribe `/afar`. La primera vez, el panel de Afar te pregunta cómo se conectará el teléfono a esta computadora. Pulsa **Enter** para aceptar la primera opción, que es la recomendada.

| Opción del panel | Qué hace |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** | Es la opción recomendada si tu red lo permite. Si se te pide, inicia sesión una vez en Tailscale. Afar se encarga del resto ([guía](no-server.md)). |
| **Your own free Cloudflare relay (about 2 minutes)** | Inicia sesión en Cloudflare desde el navegador. Afar despliega un relay en tu cuenta con una clave de acceso para que solo lo usen tus computadoras. Es la opción recomendada si no has configurado Tailscale en esta computadora. |
| **Your own server (an https address)** | Escribe la dirección y la clave de acceso de tu relay ([relay en tu propio servidor](self-hosted-relay.md)). |
| **Afar's shared relay (experimental)** | Para una prueba rápida. Funciona de inmediato, sin configurar nada. Como lo usa todo el mundo, puede ir lento o dejar de estar disponible. |

Puedes cambiar de relay más adelante con `/afar relay`. Los teléfonos vinculados cambian de forma automática. Consulta [Relays](relays.md).

## 3. Vincula el teléfono

1. Escanea el código QR del panel con la cámara del teléfono. Si ya tienes Afar abierto en el teléfono, toca **Escanear código**.
2. El teléfono muestra un código de 6 dígitos. Escríbelo en el panel de la computadora.
3. Si quieres, activa el bloqueo de la app y las notificaciones en el teléfono. A continuación verás las sesiones de esta computadora.

Solo tienes que vincular el teléfono una vez. La vinculación se conserva después de reiniciar o actualizar cualquiera de los dos dispositivos.

### iPhone

En Safari, toca **Compartir** y luego **Añadir a pantalla de inicio**. Abre Afar desde su nuevo icono y vuelve a vincular el teléfono una vez: la app de la pantalla de inicio guarda su propia vinculación. En iPhone, las notificaciones requieren esta app e iOS 16.4 o posterior.

### Navegador de escritorio

Escribe `/afar pair link`. Afar muestra un enlace de un solo uso que vincula el primer navegador que lo abra en los siguientes 10 minutos. No tienes que escribir ningún código. En una pantalla ancha verás una barra lateral con tus sesiones y un panel de archivos ([vista de escritorio](phone-app.md#en-un-navegador-de-escritorio)).

## 4. Prueba Afar

- Pídele algo a Claude Code y sigue la sesión desde el teléfono.
- Pídele a Claude que ejecute un comando y apruébalo desde el teléfono.
- Inicia una sesión nueva desde la pantalla de inicio del teléfono.
- Bloquea la pantalla de la computadora y sigue trabajando desde el teléfono.

Si usas Claude Desktop, deja abierta la app. Las sesiones en reposo se reactivan cuando les envías un mensaje desde el teléfono.

## Mantén la computadora accesible

El teléfono puede conectarse mientras Claude Code esté abierto en la computadora. Para poder conectarte incluso con todas las ventanas de Claude Code cerradas, elige **Turn on** cuando Afar lo pregunte después de vincular el teléfono, o escribe `/afar keep-on` más tarde. Afar añade un elemento de inicio para tu usuario, sin permisos de administrador. Al iniciar sesión, se abre una instancia de Claude Code en segundo plano, sin iniciar turnos ni hacer llamadas al modelo. Puedes quitar ese elemento de inicio con `/afar keep-off`. Si la computadora se suspende, Claude Code también se pausa.

## Si algo falla

Escribe `/afar doctor`. Revisa el plugin, el programa auxiliar y el relay e indica cómo resolver los problemas que encuentre. Consulta también [Solución de problemas](troubleshooting.md).

## Desinstala Afar

1. Si activaste `/afar keep-on`, escribe primero `/afar keep-off`.
2. Ejecuta `claude plugin uninstall afar@afar` y después `claude plugin marketplace remove afar`.
3. Elimina la carpeta de datos de Afar, `~/.claude/plugins/data/afar-afar`, para borrar las vinculaciones y los ajustes.
