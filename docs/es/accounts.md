# Varias cuentas de Claude Code

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · **Español** · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

Puedes tener varias cuentas de Claude Code en una computadora, por ejemplo, la del trabajo y la personal, y abrir sesiones con cualquiera de ellas. Cada cuenta guarda sus datos de inicio de sesión y sus ajustes en su propia carpeta de perfil.

## Comandos

| Escribe en Claude Code | Qué hace |
| --- | --- |
| `/afar account` | Muestra las cuentas con su nombre, correo y organización. La cuenta actual aparece marcada. |
| `/afar account add Personal` | Añade una cuenta y abre una terminal con el perfil nuevo para que inicies sesión con `/login`. |
| `/afar account Personal` | Abre otra terminal en este proyecto con esa cuenta. La sesión actual sigue en marcha. |
| `/afar sessions` | Muestra las conversaciones de tus otras cuentas que puedes retomar con la cuenta actual. |

El panel de `/afar` tiene una pestaña de cuentas. También puedes pedírselo a Claude: «Abre este proyecto con mi cuenta personal».

## Pasar una sesión a otra cuenta

Escribe `/afar sessions` y elige una conversación de otra cuenta. Tienes dos opciones:

- **Copy** crea una copia y deja la conversación original donde está.
- **Move** elimina el original después de comprobar la copia. Conserva una copia de seguridad.

Si vas a sacar una conversación de la cuenta de una organización, Afar te pide confirmación. La conversación se reanuda en la cuenta que estás usando.

Desde el teléfono, elige **Continuar en otra cuenta** en las opciones de la sesión. La computadora abre una terminal nueva en el proyecto y reanuda allí la conversación.

## Cómo se gestionan las credenciales

Afar nunca lee, copia ni envía tus credenciales de Claude. Inicias sesión en cada cuenta con el comando `/login` de Claude Code, en la carpeta de ese perfil. Consulta [Privacidad y seguridad](privacy-security.md).

Para desarrolladores: [Entornos y cuentas](../dev/environments.md).
