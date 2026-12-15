# Privacidad y seguridad

<sub>[English](../privacy-security.md) · [Tiếng Việt](../vi/privacy-security.md) · [简体中文](../zh-CN/privacy-security.md) · [日本語](../ja/privacy-security.md) · [한국어](../ko/privacy-security.md) · **Español** · [Português (Brasil)](../pt-BR/privacy-security.md) · [Deutsch](../de/privacy-security.md) · [Français](../fr/privacy-security.md)</sub>

El relay de Afar no puede leer tus sesiones. El teléfono solo puede hacer lo que tú podrías hacer con el teclado y tus credenciales de Claude nunca salen de Claude Code.

## Cifrado de extremo a extremo

Cada mensaje que intercambian la computadora y un dispositivo vinculado se cifra antes de salir y solo se descifra al llegar al otro dispositivo. El relay nunca ve tus mensajes, las respuestas de Claude, los nombres de archivo, los títulos de sesión ni las imágenes. Con el relay compartido de Afar, los archivos estáticos de la app del teléfono se sirven desde otra dirección. Así, el relay compartido no puede enviar código al teléfono. Si usas tu propio relay, este también sirve la app incluida en la versión de Afar que utilizaste para configurarlo.

## Qué ve el relay

- Las direcciones IP, el momento de cada intercambio y el tamaño de los mensajes.
- Qué dispositivo se comunica con qué computadora.
- Los mensajes cifrados que esperan a un dispositivo sin conexión. Se guardan hasta que se leen, con un máximo de un día para la mayoría de los mensajes y una semana para una decisión pendiente. Cada computadora tiene un límite de almacenamiento.

El relay nunca ve las claves ni el contenido sin cifrar. Si también quieres controlar el relay, puedes usar uno propio ([Relays](relays.md)).

## Cómo confirmas la vinculación

Al escanear el código QR, los dispositivos inician un intercambio de claves. El teléfono muestra un código de 6 dígitos derivado de ese intercambio y tú lo escribes en la computadora. Si un dispositivo se interpusiera entre los dos, el código sería distinto. El intento termina tras tres códigos incorrectos, un segundo escaneo o tres minutos de espera. Los enlaces de vinculación que genera `/afar pair link` solo se pueden usar una vez y caducan a los 10 minutos.

## Qué puede hacer un dispositivo vinculado

- Puedes hacer lo mismo que harías con el teclado en esa sesión, dentro de sus permisos actuales: leer la conversación, enviar mensajes y archivos, aprobar solicitudes, responder preguntas y cambiar el modelo y el nivel de esfuerzo.
- **Aprobaciones.** El teléfono muestra las mismas opciones que ofrece Claude Code para esa solicitud. Si Claude Code sugiere una regla para no volver a preguntar, el teléfono muestra esa opción tal como aparece en la computadora y aplica exactamente esa regla. Si la regla se guarda de forma permanente en los ajustes de Claude Code, tienes que mantener pulsada la opción un momento.
- **Modos de permisos.** El teléfono ofrece solo los modos disponibles en la computadora. En Claude Desktop, un cambio a un modo que pide menos confirmaciones requiere aprobación en la computadora. En una terminal, el teléfono solo puede activar el modo Plan. Al crear una sesión, los modos que no se pueden iniciar desde el teléfono aparecen desactivados y se indica el motivo.
- Fuera de estos casos, el dispositivo no puede cambiar los ajustes, las reglas de permisos, los plugins ni los servidores MCP de Claude Code.

## Un fallo nunca concede permiso

Si se produce un error, se agota el tiempo de espera o se pierde la conexión, la solicitud de Claude Code sigue en la computadora. Un fallo puede retrasar la decisión, pero nunca aprobar una solicitud.

## Tus credenciales de Claude

Afar nunca lee, envía ni reenvía tus tokens OAuth ni tus claves de API. Tampoco llama a un modelo por su cuenta. Claude Code procesa los mensajes que envías desde el teléfono igual que si los escribieras en la computadora.

## Notificaciones

La computadora envía las notificaciones directamente al servicio push del navegador. No pasan por el relay. La pantalla de bloqueo solo muestra un texto genérico, salvo que actives los detalles.

## Si pierdes el teléfono

Activa el bloqueo de la app para que Afar pida Face ID, la huella o el código del dispositivo cuando vuelvas después de cinco minutos. Puedes quitar el teléfono en cualquier momento desde el panel de `/afar` de la computadora. Los dispositivos que pasan 30 días sin usarse se eliminan automáticamente.

## Qué descarga Afar

Al instalar el plugin, Claude Code descarga este repositorio de GitHub, como con cualquier plugin, y nada de ningún otro sitio. Su `hooks/register.js` se compila desde `plugin/src`, y la CI falla si no coinciden. Después, Afar solo descarga esto, cada cosa en una versión fija:

| Qué | Cuándo | Cómo se comprueba |
| --- | --- | --- |
| afar-core, el programa auxiliar para Chrome y el relay en este ordenador | La primera vez que Afar lo necesita | Del release `core-v0.1.0` de este repositorio. El SHA-256 de cada build está fijado en el plugin (`plugin/src/browser/core-release.ts`) y se comprueba antes de la primera ejecución y cada vez que arranca; un archivo que no coincide nunca se ejecuta |
| afar-net, el nodo de Tailscale integrado en Afar | Solo si lo eliges para un relay sin servidor | El mismo release, con su propio SHA-256 fijado |
| Wrangler 4.164.0 | Solo si despliegas tu propio relay en Cloudflare | Esa versión exacta, con `npx --ignore-scripts`, así que no se ejecuta ningún script de instalación de paquetes |

Una vez al día, y cuando abres `/afar`, también lee en GitHub el número de la última versión desde este repositorio para avisarte si hay una actualización. La petición no lleva nada sobre ti ni sobre tus sesiones.

Afar nunca instala por su cuenta Tailscale, Node ni Claude Code. Si falta alguno, muestra el comando de instalación oficial del proveedor, como el script de Tailscale en Linux, para que tú decidas si ejecutarlo.

## Más información

- [SECURITY.md](../../SECURITY.md): qué ve cada componente y cómo informar de una vulnerabilidad en privado.
- [PRIVACY.md](../../PRIVACY.md): política de privacidad, incluida la extensión de Chrome y el programa auxiliar.
- [Arquitectura: modelo de amenazas](../dev/architecture.md#threat-model).
