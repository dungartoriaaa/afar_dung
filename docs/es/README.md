# Documentación de Afar

<sub>[English](../README.md) · [Tiếng Việt](../vi/README.md) · [简体中文](../zh-CN/README.md) · [日本語](../ja/README.md) · [한국어](../ko/README.md) · **Español** · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [Français](../fr/README.md)</sub>

Empieza con [Primeros pasos](getting-started.md). Aquí encontrarás las demás guías cuando las necesites.

## Guías

| Guía | Qué puedes hacer |
| --- | --- |
| [Primeros pasos](getting-started.md) | Instalar Afar, vincular tu primer teléfono o navegador y desinstalar Afar |
| [La app del teléfono](phone-app.md) | Conocer las pantallas de la app: sesiones, aprobaciones, mensajes y archivos, sesiones nuevas y vista de escritorio |
| [Relays](relays.md) | Elegir cómo se conecta el teléfono a la computadora, cambiar de relay y conocer sus límites |
| [Relay en esta computadora con Tailscale Funnel](no-server.md) | Usar el relay recomendado sin tener un servidor |
| [Relay en tu propio servidor](self-hosted-relay.md) | Ejecutar `afar-core relay serve` en tu servidor Linux, paso a paso |
| [Tu propio relay en Cloudflare o Docker](deploy.md#tu-propio-relay) | Desplegar un relay en tu cuenta de Cloudflare o ejecutar la imagen de Docker |
| [Dentro de una red de empresa](private-network.md) | Usar un relay en una dirección privada por HTTP |
| [El enlace directo](direct-link.md) | Saber cuándo el teléfono se conecta sin pasar por el relay y cómo desactivar el enlace directo |
| [Chrome](chrome.md) | Dejar que Claude trabaje en tus perfiles de Chrome |
| [Cuentas](accounts.md) | Usar varias cuentas de Claude Code y pasar una sesión de una cuenta a otra |
| [Servidores por SSH](server.md) | Ejecutar Claude Code en un servidor Linux sin interfaz gráfica y usarlo desde un teléfono o navegador |
| [Configurar Afar con un agente de IA](agents.md) | Pedirle a Claude, Codex u otro agente que instale y configure Afar |
| [Actualizar](updating.md) | Instalar versiones nuevas y saber qué se conserva |
| [Preguntas frecuentes](faq.md) | Cómo aprobar solicitudes y recibir avisos en el teléfono, mantener las sesiones en marcha, elegir un perfil de Chrome y usar varias cuentas |
| [Solución de problemas](troubleshooting.md) | Resolver los problemas más frecuentes |
| [Privacidad y seguridad](privacy-security.md) | Saber qué se cifra, qué ve el relay y qué puede hacer un teléfono vinculado |

Consulta [SECURITY.md](../../SECURITY.md) para informar de una vulnerabilidad y [PRIVACY.md](../../PRIVACY.md) para leer la política de privacidad.

## Para desarrolladores

Las páginas de `docs/dev/` están en inglés.

| Página | Contenido |
| --- | --- |
| [Introducción para desarrolladores](../dev/README.md) | Cómo se organiza el repositorio y por dónde empezar |
| [Arquitectura](../dev/architecture.md) | El mod, el programa auxiliar, el relay, la app del teléfono, la transmisión en vivo y el modelo de amenazas |
| [Protocolo](../dev/architecture.md#protocol) | Salas, buzones, estructura y tipos de mensaje. El código está en [`packages/protocol`](../../packages/protocol/README.md) |
| [Rutas de conexión](../dev/relay-paths.md) | Cómo conectarse a una misma computadora a través de varios relays |
| [Conexión con Chrome](../dev/chrome-link.md) | Protocolo de comunicación entre el programa auxiliar y la extensión del navegador |
| [Entornos y cuentas](../dev/environments.md) | Varios entornos y cuentas de Claude Code en una computadora |
| [Pruebas](../dev/testing.md) | Qué cubre cada conjunto de pruebas y cómo ejecutarlo |
| [Publicar versiones](../dev/releasing.md) | Versiones, publicación del programa auxiliar y de la extensión, y despliegue |
| [Despliegue del relay compartido y de la app](deploy.md#el-relay-compartido-y-la-app-del-teléfono-mantenimiento) | Pasos para quienes mantienen el relay alojado y la app del teléfono |
