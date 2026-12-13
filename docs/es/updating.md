# Actualizar Afar

<sub>[English](../updating.md) · [Tiếng Việt](../vi/updating.md) · [简体中文](../zh-CN/updating.md) · [日本語](../ja/updating.md) · [한국어](../ko/updating.md) · **Español** · [Português (Brasil)](../pt-BR/updating.md) · [Deutsch](../de/updating.md) · [Français](../fr/updating.md)</sub>

## Avisos de versiones nuevas

Afar busca actualizaciones una vez al día. Cuando hay una versión nueva, te avisa en la computadora y en la app del teléfono.

## Cómo actualizar

Elige la opción que prefieras:

- Escribe `/afar update` en Claude Code.
- Toca **Actualizar** en la app del teléfono.
- Pídele a Claude que actualice Afar.

A continuación, Afar:

1. Actualiza el plugin.
2. Recarga cada sesión abierta cuando queda inactiva para no interrumpir ningún turno.
3. Actualiza el programa auxiliar (`afar-core`) y el relay, si lo ejecutas en esta computadora.

## La extensión de Chrome

Afar Browser Link se carga en modo de desarrollador, así que Chrome no actualiza la extensión. Después de actualizar Afar, la siguiente sesión de Claude Code guarda la versión nueva en la carpeta de la extensión y le pide que se vuelva a cargar. Si Claude te avisa de que la extensión es demasiado antigua para volver a cargarse por sí sola, abre `chrome://extensions` en ese perfil y haz clic una vez en la flecha de recarga de **Afar Browser Link**.

## Qué se conserva

Se conservan tus vinculaciones, sesiones y ajustes. Los teléfonos vinculados se reconectan sin tener que volver a escanear el código.

## Reinicia el relay local después de actualizar Afar

Si el relay se ejecuta en esta computadora con Tailscale Funnel ([sin servidor](no-server.md)), escribe `/afar relay update` una vez en la computadora después de actualizar. El relay se reinicia con los nuevos ajustes de prioridad. En Windows se ejecuta con prioridad superior a la normal y en macOS como agente de inicio estándar en vez de uno de baja prioridad. Así, la conexión con los teléfonos sigue recibiendo recursos aunque la computadora esté ocupada. Los teléfonos con la app abierta se reconectan en unos segundos. Si Afar indica que el relay ya ejecuta la versión actual de los programas, vuelve a configurarlo desde `/afar relay` para aplicar los ajustes. Solo tú puedes ejecutar este comando desde la computadora. El teléfono, los plugins y Claude no pueden hacerlo.

## Relay en tu propio servidor

Afar actualiza el relay si se ejecuta en la misma computadora. Si está en un servidor, actualízalo allí. Descarga la nueva versión de `afar-core` y reinicia el relay ([relay en tu propio servidor](self-hosted-relay.md#1-descarga-afar-core)). También puedes volver a ejecutar el script de systemd ([relay para equipos](deploy.md#relay-de-equipo-en-tu-propio-servidor)): reemplaza solo lo que haya cambiado y conserva la clave y las salas.

## Si no aparece la actualización

- Ejecuta `/afar doctor` para ver la versión instalada y qué componentes están desactualizados.
- Si una sesión estaba abierta durante la actualización, puede seguir usando la versión anterior hasta que se recargue. Escribe `/reload-plugins` en esa sesión o abre una nueva.
