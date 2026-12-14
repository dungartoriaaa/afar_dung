# Varias cuentas de Claude Code

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · **Español** · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

Puedes tener varias cuentas de Claude Code en una computadora, por ejemplo, la del trabajo y la personal, y abrir sesiones con cualquiera de ellas. Cada cuenta guarda sus datos de inicio de sesión y sus ajustes en su propia carpeta de perfil.

## Comandos

| Escribe en Claude Code | Qué hace |
| --- | --- |
| `/afar account` | Muestra las cuentas con su nombre, correo y organización. La cuenta actual aparece marcada. |
| `/afar account add Personal` | Añade una cuenta y abre una terminal con el perfil nuevo para que inicies sesión con `/login`. |
| `/afar account Personal` | Lleva esta conversación a esa cuenta: sigue en otra terminal de este proyecto, y esta sesión termina cuando la otra ya está en marcha. Si la cuenta aún no tiene sesión iniciada, primero se abre una terminal para `/login`. |
| `/afar sessions` | Muestra las conversaciones de tus otras cuentas que puedes retomar con la cuenta actual. |

El panel de `/afar` tiene una pestaña de cuentas. También puedes pedírselo a Claude: «Abre este proyecto con mi cuenta personal».

## Pasar una sesión a otra cuenta

Escribe `/afar sessions` y elige una conversación de otra cuenta. Tienes dos opciones:

- **Copy** crea una copia y deja la conversación original donde está.
- **Move** elimina el original después de comprobar la copia. Conserva una copia de seguridad.

Si vas a sacar una conversación de la cuenta de una organización, Afar te pide confirmación. La conversación se reanuda en la cuenta que estás usando.

Desde el teléfono, elige **Continuar en otra cuenta** en las opciones de la sesión. La computadora abre una terminal nueva en el proyecto y reanuda allí la conversación.

## Claude Desktop

Claude Desktop guarda un solo inicio de sesión a la vez, en su carpeta de datos. En una sesión de Claude Desktop, la pestaña de cuentas muestra las cuentas del propio Claude Desktop:

- **Switch**: Claude Desktop se cierra y vuelve a abrirse con la otra cuenta, y esta conversación se reabre allí.
- **Add account**: Claude Desktop vuelve a abrirse sin sesión iniciada para que entres con la cuenta nueva. La cuenta que usabas se conserva.

Afar aparta la carpeta de datos de la cuenta actual con su nombre y pone en su lugar la carpeta de la otra cuenta. No se borra nada, y Afar nunca abre el inicio de sesión que hay dentro de esas carpetas. También aparecen las carpetas ya apartadas junto a la de Claude Desktop, por ejemplo por un script tuyo.

Una ventana pequeña muestra cada paso. Espera a que cierres Claude Desktop (en Windows, haz clic derecho en el icono de Claude junto al reloj y elige Quit; en macOS, Afar le pide que se cierre), cambia el nombre de las dos carpetas y vuelve a abrir Claude Desktop. Más tarde, pulsa Enter en esa ventana para volver a la cuenta anterior.

La conversación se reabre sola cuando Claude Code en una terminal tiene iniciada una cuenta de Claude. Si no, empieza una sesión en Claude Desktop, escribe `/resume` y elígela. Si esa cuenta ya usó Code en Claude Desktop, la conversación también aparece en su barra lateral.

En Linux, Claude Desktop puede guardar el inicio de sesión en el llavero del sistema (GNOME Keyring o KDE Wallet) en lugar de en su carpeta. En ese caso el cambio puede dejar Claude Desktop en la misma cuenta.

## Cómo se gestionan las credenciales

Afar nunca lee, copia ni envía tus credenciales de Claude. Inicias sesión en cada cuenta con el comando `/login` de Claude Code, en la carpeta de ese perfil. Consulta [Privacidad y seguridad](privacy-security.md).

Para desarrolladores: [Entornos y cuentas](../dev/environments.md).
