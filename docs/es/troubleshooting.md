# Solución de problemas

<sub>[English](../troubleshooting.md) · [Tiếng Việt](../vi/troubleshooting.md) · [简体中文](../zh-CN/troubleshooting.md) · [日本語](../ja/troubleshooting.md) · [한국어](../ko/troubleshooting.md) · **Español** · [Português (Brasil)](../pt-BR/troubleshooting.md) · [Deutsch](../de/troubleshooting.md) · [Français](../fr/troubleshooting.md)</sub>

Empieza por escribir `/afar doctor` en Claude Code. Revisa el plugin, el programa auxiliar y el relay e indica cómo corregir los problemas que encuentre.

## Instalación y vinculación

| Problema | Solución |
| --- | --- |
| `Unknown command: /afar` | La sesión se inició antes de instalar Afar. Escribe `/reload-plugins` o abre una sesión nueva. Si sigue sin aparecer, ejecuta `claude plugin list` y comprueba que figure `afar@afar`. |
| Afar indica que Claude Code es demasiado antiguo | Actualiza Claude Code con `claude update` a la versión 2.1.287 o posterior. Para usar Chrome, necesitas la 2.1.328 o posterior. |
| La cámara del teléfono no abre el código QR | Abre Afar en el teléfono y toca **Escanear código**, o escribe `/afar pair link` y abre el enlace. |
| Afar rechaza el código de 6 dígitos | El intento caduca tras tres códigos incorrectos, un segundo escaneo o tres minutos. Escribe `/afar` para generar otro código QR. |
| La app del iPhone pide volver a vincularlo después de añadirla a la pantalla de inicio | La app de la pantalla de inicio guarda su propia vinculación. Ábrela desde su icono y vincula el teléfono una vez más. |

## Conexión

| Problema | Solución |
| --- | --- |
| El teléfono indica que la computadora está sin conexión | Claude Code debe estar abierto en una terminal o en Claude Desktop. Para acceder a la computadora con todas las ventanas cerradas, usa `/afar keep-on`. |
| La computadora está en reposo | Claude Code también se pausa. Los mensajes que envíes se guardan cifrados y llegan cuando la computadora se reactiva. |
| El texto en vivo se pausa, pero las solicitudes de aprobación siguen llegando | Has agotado la cuota de hoy en el relay compartido de Afar, una opción experimental para pruebas rápidas. Cambia a un relay propio con `/afar relay` ([Relays](relays.md)). |
| **Ya no está emparejado** | Se quitó este dispositivo desde la computadora o se restableció su vinculación. Toca **Emparejar de nuevo** y escanea un código nuevo. |
| Una sesión de Claude Desktop no responde | Deja Claude Desktop abierto. Las sesiones en reposo se reactivan cuando les envías un mensaje. Si no ocurre, actualiza Claude Desktop. |
| El teléfono sigue usando el relay y nunca muestra **Directo** | La red no permite una conexión directa. Puedes seguir usando todas las funciones a través del relay. Consulta [El enlace directo](direct-link.md). |
| Aparece **Conexión lenta** en el estado | La computadora tarda más de 3 segundos en responder. Si hay varias rutas, el teléfono pasa a una más rápida ([Varios relays a la vez](relays.md#varios-relays-a-la-vez)). Si el relay está en esta computadora, ejecuta `/afar relay update` una vez después de actualizar para que se aplique la nueva prioridad. |

## Notificaciones

| Problema | Solución |
| --- | --- |
| No llegan notificaciones | La app necesita HTTPS. Un relay que usa HTTP sin cifrado no puede enviarlas. |
| No llegan notificaciones al iPhone | Necesitas iOS 16.4 o posterior. Añade Afar a la pantalla de inicio, abre la app desde allí y permite las notificaciones en sus ajustes. Las pestañas de Safari no pueden recibirlas. |
| No llegan notificaciones mientras usas la computadora | Es el comportamiento previsto. Afar no envía notificaciones al teléfono mientras estás usando la computadora. |

## Relays

| Problema | Solución |
| --- | --- |
| `No Afar relay answers at ...` | La computadora no puede conectarse a esa dirección. Compruébalo con `curl <address>/v1/info`. |
| El relay vuelve a pedir la clave | El relay rechazó la clave que guardó Afar. Escribe la clave actual cuando Afar la pida o vuelve a ejecutar `/afar relay use <url>`. |
| Tailscale Funnel no se inicia | Inicia sesión en Tailscale y habilita HTTPS y Funnel para tu tailnet cuando te lo pida la página ([guía de Tailscale Funnel](no-server.md)). |
| Falla un relay que ejecutas en tu propio servidor | Consulta la sección [Solución de problemas del relay](self-hosted-relay.md#solución-de-problemas). |

## Chrome

| Problema | Solución |
| --- | --- |
| La ventana de la extensión indica **Sin conexión** | Vuelve a ejecutar `/afar chrome connect` y comprueba que cargaste la extensión desde la carpeta que indica. |
| Claude usa el perfil equivocado | Indícale el que quieres: «Usa mi perfil Trabajo». Claude cambia a ese perfil y lo establece como predeterminado para esta computadora. |

## Si el problema persiste

Abre un [issue](https://github.com/nk-batman21/afar/issues) con la salida de `/afar doctor`, tu sistema operativo, el resultado de `claude --version` y dónde usas Claude Code (terminal o Claude Desktop). Quita cualquier dato privado antes de publicarlo. Si se trata de un problema de seguridad, sigue [SECURITY.md](../../SECURITY.md) para comunicarlo en privado.
