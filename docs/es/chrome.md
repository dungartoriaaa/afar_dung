# Chrome

<sub>[English](../chrome.md) · [Tiếng Việt](../vi/chrome.md) · [简体中文](../zh-CN/chrome.md) · [日本語](../ja/chrome.md) · [한국어](../ko/chrome.md) · **Español** · [Português (Brasil)](../pt-BR/chrome.md) · [Deutsch](../de/chrome.md) · [Français](../fr/chrome.md)</sub>

Claude Code puede trabajar en el Chrome de tu computadora usando el perfil que elijas y las sesiones que ya tienes abiertas en tus sitios. Puede leer una pestaña abierta, hacer clic para avanzar por una página, rellenar un formulario, tomar capturas de pantalla o consultar los errores de consola y las solicitudes de red. Pídeselo desde la computadora o el teléfono. Cada paso aparece en la sesión junto a sus capturas.

Necesitas Claude Code 2.1.328 o posterior, en una terminal o en Claude Desktop.

<picture>
  <source srcset="../media/chrome/at-work.webp" type="image/webp">
  <img src="../media/chrome/at-work.png" width="100%" alt="A la izquierda, Chrome muestra la página de precios y el grupo azul Check pricing con las dos pestañas de Claude. La ventana de Afar Browser Link indica Conectado. A la derecha, la misma sesión en Afar muestra el perfil que eligió Claude, la página que abrió, el clic en la opción de precio anual y dos capturas de pantalla.">
</picture>

## Qué verás

<table>
<tr>
<td width="33%" valign="top"><img src="../media/screens/phone-chrome.webp" alt="En la sesión del teléfono, Claude elige el perfil Work de Chrome, abre example.com/pricing, toma una captura de pantalla, elige el precio anual y toma otra captura."></td>
<td width="33%" valign="top"><img src="../media/chrome/popup.png" alt="La ventana de Afar Browser Link muestra Conectado, indica que la pestaña está en el grupo de Claude y enumera los grupos por sesión. Incluye Acceso completo a DevTools, Modo prudente y Detener a Claude en este navegador."></td>
<td width="33%" valign="top"><img src="../media/chrome/hand-over.png" alt="En la ventana de la extensión de una pestaña que abriste tú, eliges la sesión Fix checkout flow y haces clic en Dejar que Claude use esta pestaña."></td>
</tr>
<tr>
<td valign="top"><b>Cada paso queda en la sesión.</b> Puedes ver el perfil que eligió Claude, cada página, clic y formulario, y las capturas de pantalla, tanto en la computadora como en el teléfono.</td>
<td valign="top"><b>La ventana de la extensión.</b> Muestra el grupo de pestañas de cada sesión, los controles Acceso completo a DevTools y Modo prudente y un botón para detener a Claude en este navegador.</td>
<td valign="top"><b>Presta una pestaña a Claude.</b> En una pestaña que ya tengas abierta, elige la sesión y haz clic en el botón. La pestaña pasa al grupo de esa sesión.</td>
</tr>
</table>

## Configuración inicial de cada perfil

1. Dile a Claude «Conecta mi Chrome» o escribe `/afar chrome connect`. Tu petición basta para empezar. Afar descarga el programa auxiliar, lo comprueba con el SHA-256 esperado e indica en qué carpeta está la extensión Afar Browser Link:
   - Windows: `%LOCALAPPDATA%\Afar\extension`
   - macOS: `~/Library/Application Support/Afar/extension`
   - Linux: `~/.local/state/afar/extension`
2. En el perfil de Chrome que quieras usar, abre `chrome://extensions` y activa **Modo de desarrollador**.
3. Haz clic en **Cargar descomprimida** y selecciona esa carpeta.
4. Pídele algo a Claude, por ejemplo: «Abre example.com y lee el título de la página» o «¿Por qué está en blanco mi pestaña de localhost:3000?».

## Cuando se actualiza Afar

Chrome no actualiza las extensiones que se cargan en modo de desarrollador, así que Afar se encarga de hacerlo. Después de actualizar Afar, la siguiente sesión de Claude Code guarda la versión nueva en la carpeta de la extensión y le pide que se vuelva a cargar. No tienes que hacer nada. Si Claude te avisa de que la extensión es demasiado antigua para volver a cargarse por sí sola, abre `chrome://extensions` en ese perfil y haz clic una vez en la flecha de recarga de **Afar Browser Link**.

## Qué perfil usa Claude

Claude elige el perfil sin preguntarte. Primero usa el que le indiques («Usa mi perfil Trabajo»). Si no indicas ninguno, usa el predeterminado de esta computadora. Si no hay uno predeterminado, elige el perfil conectado cuya pestaña visitaste por última vez o, en su defecto, el último perfil que se conectó. Cuando hay varios conectados, Claude te dice cuál usó y cómo cambiarlo. El perfil que le indiques queda como predeterminado para las siguientes sesiones de esa computadora. Claude puede usar las pestañas de todos los perfiles conectados en una misma sesión. Por ejemplo, puede leer una página en un perfil y rellenar un formulario en otro.

## Qué control conservas

- **Por defecto, Claude decide.** Afar no añade preguntas. Antes de hacer algo irreversible que no le hayas pedido, como enviar, pagar o eliminar, Claude te pide confirmación.
- **Modo prudente.** Es opcional, se configura por perfil y está desactivado de forma predeterminada. Puedes activarlo con `/afar chrome careful on`, desde el panel de control o desde la ventana de la extensión, siempre en la computadora. A partir de entonces, Afar pregunta antes de que Claude abra un sitio nuevo o haga clic para enviar, eliminar o presentar un formulario. En esos casos puedes elegir **Always allow**. Siempre pregunta antes de un pago o de un cambio de seguridad en una cuenta.
- **Contraseñas y códigos.** Las instrucciones de Afar le indican a Claude que nunca escriba en campos de contraseñas, códigos de un solo uso ni números de tarjeta. Claude identifica el campo y deja que lo rellenes tú o tu gestor de contraseñas. En el modo prudente, Afar también bloquea el acceso a esos campos.
- **Tus pestañas.** Las que abre Claude permanecen en su propio grupo hasta que termina la sesión. Claude solo cierra tus pestañas si se lo pides y nunca las mueve. Si escribes en una pestaña que está usando, Claude espera hasta que le devuelvas el control desde la extensión.
- **Herramientas de depuración.** La consola, la inspección de red y los scripts de página necesitan **Acceso completo a DevTools**. Puedes desactivarlo en la ventana de la extensión.
- **Reglas de permisos.** Claude Code sigue aplicándolas. Si una regla deniega una herramienta (por ejemplo, `mcp__afar__browser_eval` en `permissions.deny`), no se ejecuta. Si la regla pide confirmación, la pregunta aparece en la computadora.
- **Solo en esta computadora.** No hay intermediario en la nube. Claude solo puede acceder al Chrome que se ejecuta aquí.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `/afar chrome connect` | Configura el programa auxiliar y la extensión, o restablece la conexión |
| `/afar chrome status` | Muestra el perfil vinculado, el estado del modo prudente y las acciones que siempre permite |
| `/afar chrome careful on` / `off` | Activa o desactiva el modo prudente de un perfil |
| `/afar chrome stop` | Cierra la conexión, igual que **Detener a Claude en este navegador** en la extensión |
| `/afar chrome forget <site>` / `all` | Borra una autorización permanente del modo prudente o todas ellas |

Detalles técnicos: [Conexión con Chrome](../dev/chrome-link.md) y [Arquitectura](../dev/architecture.md#local-chrome-control).
