# Preguntas frecuentes sobre Claude Code en el teléfono y en Chrome

<sub>[English](../faq.md) · [Tiếng Việt](../vi/faq.md) · [简体中文](../zh-CN/faq.md) · [日本語](../ja/faq.md) · [한국어](../ko/faq.md) · **Español** · [Português (Brasil)](../pt-BR/faq.md) · [Deutsch](../de/faq.md) · [Français](../fr/faq.md)</sub>

¿Cómo se usa Claude Code lejos de la computadora? ¿Cómo puedes darle acceso al navegador que usas a diario? Aquí encontrarás las respuestas para Afar y enlaces a las guías con los pasos.

## Desde el teléfono

### ¿Cómo apruebo los permisos de Claude Code desde el teléfono?

Instala Afar y vincula el teléfono una vez siguiendo la guía de [primeros pasos](getting-started.md). Cuando Claude Code pide permiso, el teléfono muestra las mismas opciones que la computadora, incluida «Yes, and don't ask again for ...» cuando Claude Code propone una regla para esa solicitud. Puedes responder en cualquiera de los dos dispositivos. Se aplica la primera respuesta. Un error o un tiempo de espera agotado nunca dan permiso. También puedes contestar las preguntas de Claude y aprobar sus planes desde el teléfono. Consulta [Aprobaciones](phone-app.md#aprobaciones).

### ¿Cómo recibo un aviso cuando Claude Code necesita mi respuesta o termina de trabajar?

Afar envía una notificación al teléfono vinculado cuando Claude necesita una decisión o termina un turno. Si estás usando la computadora, no te avisa. La app del teléfono debe abrirse por HTTPS. En iPhone necesitas iOS 16.4 o posterior. Añade la app a la pantalla de inicio y ábrela desde allí para vincular el teléfono una vez. Consulta [Notificaciones](phone-app.md#notificaciones).

### ¿Puedo controlar desde el teléfono las sesiones de Claude Code abiertas en Claude Desktop?

Sí. Afar funciona en las sesiones de Claude Code de la terminal y de Claude Desktop. El teléfono muestra las de ambos sitios. Mientras Claude Desktop siga abierto, basta con enviar un mensaje para reactivar una sesión suspendida.

### ¿Qué plan de Claude necesito para usar Afar? ¿Funciona con una clave de API?

Afar es gratis y no tiene un plan propio. Tampoco accede a los datos de inicio de sesión, los tokens ni las claves de API de Claude Code. Se ejecuta dentro de Claude Code, así que un mensaje enviado desde el teléfono usa las mismas credenciales que si lo escribieras en la computadora.

### ¿Hay una alternativa a Remote Control de Claude Code?

Afar es una. Remote Control requiere una suscripción a Claude, no admite claves de API y funciona a través de tu cuenta de Claude, así que la sesión aparece en todos los dispositivos que tengan esa cuenta abierta ([documentación de Claude Code](https://code.claude.com/docs/en/remote-control)). Afar vincula el teléfono con una sola computadora mediante un código QR y otro de 6 dígitos, sin iniciar sesión en Claude en el teléfono. Los mensajes van cifrados de extremo a extremo por un relay que puedes alojar tú. También puedes usar los dos.

### ¿Puedo abrir una sesión, enviar fotos o usar comandos de barra desde el teléfono?

Sí. En **Nueva sesión** eliges la carpeta, el modelo y el modo de permisos. Con el botón de más puedes adjuntar una foto o un archivo. Escribe `/` para ver los comandos integrados que se pueden usar desde el teléfono, además de tus propios comandos y skills y los del proyecto. Consulta [La app del teléfono](phone-app.md).

### ¿Cómo apruebo un plan de Claude o activo el modo Plan desde el teléfono?

Puedes aprobar el plan desde el teléfono. Si al aprobarlo quieres borrar el contexto o elegir Ultraplan, hazlo en la computadora. En las sesiones de terminal puedes activar el modo **Plan** desde el teléfono. Si usas Claude Code 2.1.335 o posterior en Claude Desktop, puedes elegir cualquiera de los modos que Desktop ofrezca para esa sesión. Si eliges uno que pide menos confirmaciones, confirma el cambio en el teléfono y luego apruébalo en la computadora.

### ¿Cómo detengo a Claude desde el teléfono si se queda bloqueado?

Pulsa el botón de detener para terminar el turno actual, igual que con Esc en la terminal. Los comandos que Claude haya iniciado en segundo plano siguen ejecutándose. En el panel [Agentes](phone-app.md#agentes) puedes ver la salida de cada comando y detenerlo.

### ¿Cómo me conecto a Claude Code cuando estoy lejos de la computadora si cierro todas sus ventanas?

Escribe `/afar keep-on` o pídele a Claude «deja esto en ejecución mientras estoy fuera». Así podrás iniciar o reanudar sesiones desde el teléfono aunque cierres todas las ventanas de Claude Code. Evita que la computadora entre en suspensión. Si se suspende, Claude Code se pausa y los mensajes esperan cifrados hasta que se reactive. Consulta [cómo mantener la computadora accesible](getting-started.md#mantén-la-computadora-accesible).

### ¿Qué pasa con mi sesión de Claude Code si el teléfono pierde la conexión?

El teléfono vuelve a conectarse automáticamente y se pone al día. Los mensajes que se envían al teléfono mientras está sin conexión se guardan en un buzón cifrado. La mayoría se conserva hasta un día y las solicitudes que esperan tu decisión, hasta una semana. La conversación se guarda en la computadora, así que los mensajes anteriores se cargan al desplazarte hacia arriba. Varios teléfonos y navegadores pueden seguir las sesiones de la misma computadora a la vez. Consulta [Privacidad y seguridad](privacy-security.md).

### ¿Puedo usar Claude Code desde el teléfono en un servidor sin pantalla al que accedo por SSH?

Sí. Instala Afar en el servidor y ejecuta Claude Code dentro de `tmux`. Escribe `/afar` y escanea el código QR de la terminal, o vincula un navegador mediante un enlace. Aunque cierres la ventana de SSH, la sesión sigue en marcha y puedes controlarla desde el teléfono. Consulta [Servidores por SSH](server.md).

### ¿Necesito una VPN, abrir puertos o montar mi propio servidor?

No. La computadora solo establece conexiones salientes a un relay que reenvía los mensajes cifrados sin poder leerlos. Puedes tener un relay de uso exclusivo en tu computadora con Tailscale Funnel, en tu cuenta de Cloudflare o en tu servidor. Para una prueba rápida, Afar también ofrece un relay compartido experimental. Consulta [Relays](relays.md).

## En tu Chrome

### ¿Cómo hago para que Claude Code use el Chrome en el que ya inicié sesión?

Pídele a Claude «conecta mi Chrome» o escribe `/afar chrome connect`. Activa el **Modo de desarrollador** y carga la extensión Afar Browser Link una vez por perfil. Claude podrá usar los sitios en los que ya hayas iniciado sesión con ese perfil. No necesitas volver a identificarte ni crear una cuenta en la extensión. Consulta [Chrome](chrome.md).

### ¿Hay una alternativa a Claude in Chrome que no pida otro inicio de sesión?

Sí, el control de Chrome de Afar. Claude in Chrome requiere un plan de Claude, y su extensión inicia sesión con la misma cuenta de claude.ai que Claude Code ([documentación de Claude Code](https://code.claude.com/docs/en/chrome)). La extensión de Afar no tiene cuenta: solo se comunica con Claude Code en la misma computadora y usa el perfil de Chrome que le indiques. Necesita Claude Code 2.1.328 o posterior.

### ¿Cómo elijo el perfil de Chrome que usa Claude?

Dile el nombre, por ejemplo, «usa mi perfil de trabajo». Ese perfil quedará como predeterminado en esa computadora. Claude indica en la sesión qué perfil eligió.

### ¿Pueden varias sesiones usar Chrome a la vez sin mezclar las pestañas?

Sí. Cada sesión tiene su propio grupo de pestañas. Claude no mueve tus pestañas y solo las cierra si se lo pides. Si empiezas a escribir en una pestaña que Claude está usando, esperará a que le devuelvas el control.

### ¿Funciona Afar con Microsoft Edge o Brave?

Afar se ha probado en Google Chrome. Su programa auxiliar también se registra en Microsoft Edge y Brave, y puedes cargar la extensión en ambos siguiendo los mismos pasos en modo de desarrollador. Estos dos navegadores aún no se han probado.

### ¿Cómo evito que Claude haga algo arriesgado en mi navegador?

Claude tiene la instrucción de dejarte a ti las contraseñas, los códigos de un solo uso y los números de tarjeta. Activa **Modo prudente** en el perfil para que Afar te pregunte antes de que Claude abra un sitio nuevo o pulse un botón para pagar, enviar o eliminar algo, y se niegue a escribir en esos campos. En la ventana emergente de la extensión hay un botón para detener a Claude de inmediato en ese navegador.

## Cuentas

### ¿Cómo uso varias cuentas de Claude Code en una computadora y cambio de una a otra?

Escribe `/afar account add Personal` para añadir una cuenta. Cada una conserva su propia configuración y su inicio de sesión. Con `/afar account Personal` se abre una terminal en el mismo proyecto con esa cuenta. También puedes pedirle a Claude «abre este proyecto con mi cuenta personal». Consulta [Cuentas](accounts.md).

### ¿Puedo pasar una conversación a otra cuenta de Claude Code?

Sí. Escribe `/afar sessions` para ver las conversaciones de tus otras cuentas y elige una para copiarla o moverla a la cuenta actual. En el teléfono, abre las opciones de la sesión y selecciona **Continuar en otra cuenta**.

## ¿Sigues teniendo problemas?

Ejecuta `/afar doctor` o consulta [Solución de problemas](troubleshooting.md).
