# En una red de empresa sin dominio

<sub>[English](../private-network.md) · [Tiếng Việt](../vi/private-network.md) · [简体中文](../zh-CN/private-network.md) · [日本語](../ja/private-network.md) · [한국어](../ko/private-network.md) · **Español** · [Português (Brasil)](../pt-BR/private-network.md) · [Deutsch](../de/private-network.md) · [Français](../fr/private-network.md)</sub>

Un equipo puede ejecutar un relay de Afar en un servidor interno y conectarse a `http://<private-ip>:<port>` sin dominio ni certificado. Los servidores de trabajo que ejecutan Claude Code se conectan a ese relay. Desde la red de la oficina o la VPN, los teléfonos y las computadoras portátiles abren la app que sirve el propio relay. La comunicación entre las computadoras y los teléfonos sigue cifrada de extremo a extremo. Esta configuración sirve para una prueba o una red cerrada. Para el uso diario, sigue las indicaciones al final de la guía para pasar a HTTPS.

## Configuración

1. **Inicia el relay con la app en el servidor interno.** `afar-core relay serve --team` incluye la app del teléfono y la sirve desde su propia dirección. El relay del equipo necesita una clave de acceso para que solo tus servidores de trabajo puedan crear salas. Genera la clave una vez e inicia el relay con ella. Escucha en `127.0.0.1` de ese servidor:

   ```sh
   openssl rand -base64 32 > relay.key && chmod 600 relay.key
   RELAY_ACCESS_KEY=$(cat relay.key) afar-core relay serve --team --bind 127.0.0.1 --port 8787 \
     --data /var/lib/afar-relay --allow-origin http://10.0.0.5:8080 --trusted-proxy 127.0.0.1
   ```

   Sustituye `10.0.0.5:8080` por la dirección que escribirán los usuarios. Solo el usuario del relay debe tener permiso para leer la carpeta de datos.

2. **Publica el relay en la dirección privada por HTTP.** Puedes usar cualquier proxy inverso que reenvíe la cabecera `Host` y las conexiones WebSocket. En Caddy, una dirección que empieza por `http://` desactiva el HTTPS automático:

   ```sh
   caddy reverse-proxy --from http://10.0.0.5:8080 --to 127.0.0.1:8787
   ```

   Compruébalo desde una portátil conectada a la red: la respuesta de `curl http://10.0.0.5:8080/v1/info` debe incluir `"afar":1` y un campo `"app"`. Si falta `"app"`, el relay no tiene una app que servir y no podrás usarlo por HTTP (consulta la tabla más abajo).

3. **Entrega la clave de acceso una sola vez a cada servidor de trabajo**, junto con la dirección del paso siguiente (consulta la sección sobre la [clave de acceso para equipos](deploy.md#reserva-el-relay-para-tu-equipo-con-una-clave-de-acceso)). Los teléfonos no necesitan la clave.

4. **Conecta cada servidor de trabajo al relay** de una de estas formas:
   - En el bloque `env` de `~/.claude/settings.json`, añade `"AFAR_RELAY_URL": "http://10.0.0.5:8080", "AFAR_RELAY_KEY": "<key>"`.
   - Escribe `/afar relay`, elige **Other** e introduce `http://10.0.0.5:8080`.
   - Pídele a Claude que use el relay de esa dirección. La herramienta `relay_setup` te pide confirmación antes de cambiar nada.

   Tanto `/afar status` como `/afar relay` mostrarán **Plain http on a private network**.

5. **Vincula cada teléfono o portátil.** `/afar` muestra un código QR y un enlace a `http://10.0.0.5:8080/#...`, donde está la app que sirve el propio relay. El enlace nunca apunta a la app HTTPS alojada por Afar, porque el navegador impide que una página HTTPS se conecte a un relay por HTTP. En el teléfono, escanea el código con **la app de la cámara**. La opción **Escanear código** de Afar requiere HTTPS. En una portátil, abre el enlace directamente, o ve a `http://10.0.0.5:8080`, selecciona **Vincular con un enlace** y pégalo. Para terminar, escribe en la computadora el código de 6 dígitos que muestra el teléfono.

6. **Al abrir la app por primera vez**, aparece un aviso de que estás usando HTTP. Después puedes ver la dirección junto a un pequeño indicador en **Configuración**.

## Direcciones permitidas

Afar solo acepta HTTP en los hosts de esta tabla. Para cualquier otro host exige HTTPS. El mod (`relayBase`), el enlace de vinculación (`packages/protocol/src/ticket.ts`), `relay.move` y la app comparten la regla definida en `packages/protocol/src/private-http.ts`. El parámetro `relay_address` de `scripts/afar-server.sh --relay` usa la misma lista y la misma sintaxis. Si las cambias, actualiza ambas implementaciones.

| Tipo | Valores permitidos |
|---|---|
| Bucle local | `127.0.0.0/8`, `[::1]` y los nombres `localhost` y `*.localhost` (ver más abajo) |
| Rangos IPv4 privados | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16` |
| IPv6 | Direcciones locales únicas (`fc00::/7`) y de enlace local (`fe80::/10`) |
| Nombres | Una sola etiqueta sin puntos, como `relay`, o un nombre que termine en `.local`, `.lan`, `.internal`, `.intranet`, `.corp`, `.home.arpa` o `.localhost` |

Afar comprueba la dirección tal como la escribes, antes de que el navegador la normalice:

- **Esquema:** debe ser exactamente `http://`, en minúsculas. El esquema `https://` se acepta siempre.
- **Direcciones de relay:** por HTTP no pueden contener `?`, `#` ni `@` en ningún punto. Los enlaces de vinculación llevan el ticket después de `#`. En ese caso solo se comprueba el host.
- **Puerto:** puedes omitirlo o escribir `:` seguido de dígitos.
- **Host:** se compara en minúsculas.
- **IPv4:** cuatro números decimales separados por puntos, cada uno entre `0` y `255` y sin ceros iniciales. Se rechazan `010.0.0.1` (octal), `0x0a.1` y `0x0a000001` (hexadecimales), `10.1` (abreviada) y `167772161` (un solo número), porque el navegador las interpreta como otras direcciones.
- **IPv6:** entre corchetes, solo con dígitos hexadecimales y dos puntos, y con el primer grupo completo. Se admiten `[fd12:3456::1]`, `[fc00::1]`, `[fe80::1]` y la forma exacta `[::1]`. Se rechazan `[fc0::1]`, `[::ffff:10.0.0.1]` y cualquier forma que contenga puntos.
- **Nombres:** letras, dígitos, puntos y guiones. No pueden empezar ni terminar con punto o guion, ni contener etiquetas vacías (`a..corp`) o un punto final (`relay.corp.`). Un nombre de una sola etiqueta compuesto enteramente por dígitos, o por `0x` seguido de dígitos hexadecimales, se rechaza porque el navegador lo interpreta como una dirección IPv4. En cambio, `0xrelay` sí es un nombre.

Cualquier otro nombre, como `relay.example.com` o `relay.corp.test`, y cualquier dirección IP pública requieren HTTPS.

## Qué funciona por HTTP

| Funciona por HTTP | Requiere HTTPS |
|---|---|
| Vincular con el código de 6 dígitos después de escanear el QR con la app de la cámara o de pegar el enlace | Escanear desde Afar (el navegador no da acceso a la cámara a una página HTTP) |
| Ver sesiones y actualizaciones en vivo, enviar mensajes, responder a decisiones y ver imágenes | Recibir notificaciones (por HTTP no hay service worker ni notificaciones push) |
| Usar los ajustes, los idiomas y los temas | Añadir Afar como app a la pantalla de inicio |
| Bloquear la app con un PIN (el cálculo del hash usa el código del protocolo y tarda unos segundos en el teléfono) | Bloquear la app con una llave de acceso (Face ID o huella) |
| Usar el enlace directo entre el teléfono y la computadora cuando lo permite la red | Abrir la app sin conexión: por HTTP se carga desde el relay en cada visita |

## Seguridad

Los mensajes, títulos, instrucciones, respuestas e imágenes siguen cifrados de extremo a extremo. El relay y los demás participantes de la red solo ven datos cifrados, igual que con HTTPS. Sin embargo, HTTP no protege la página que recibes. Alguien que pueda modificar el tráfico de la red, por ejemplo, a través de un router comprometido, un punto de acceso wifi malicioso o un punto del trayecto de la VPN, podría servir una app modificada que lea lo que escribes. Usa HTTP para pruebas en una red de confianza y HTTPS para el uso diario.

A un relay por HTTP solo se puede acceder desde la app que sirve ese relay. Los teléfonos vinculados desde la app HTTPS alojada por Afar no pueden pasar al relay HTTP porque el navegador bloquea esa conexión. Vuelve a vincularlos desde la dirección del relay. Un teléfono que usa la app por HTTP sí puede pasar después a un relay HTTPS.

## Pasar a HTTPS

Con cualquiera de estas opciones, abre la dirección HTTPS y vuelve a vincular cada teléfono una vez desde ella. El teléfono guarda sus claves bajo la dirección desde la que se vinculó.

- **Caddy con su propia autoridad de certificación** (`tls internal`). No necesitas un dominio. Usa este Caddyfile en el servidor interno:

  ```
  https://10.0.0.5:8443 {
      tls internal
      reverse_proxy 127.0.0.1:8787
  }
  ```

  Reinicia el relay con `--allow-origin https://10.0.0.5:8443`. Instala el certificado raíz de Caddy (`pki/authorities/local/root.crt` en la carpeta de datos de Caddy) en cada teléfono y portátil. En iPhone, abre el certificado e instala el perfil. Después, activa la confianza plena en **Settings**, **General**, **About**, **Certificate Trust Settings**. En Android, abre **Settings**, **Security**, **Install a certificate**, **CA certificate**. En una portátil, añádelo a los certificados raíz de confianza del sistema.
- **Un dominio interno con un certificado válido**, por ejemplo, `afar.corp.example.com` con un certificado de la autoridad de tu empresa o de una autoridad pública mediante validación DNS. Configura Caddy o tu proxy inverso habitual para que reenvíe a `127.0.0.1:8787` y reinicia el relay con `--allow-origin` establecido en ese origen HTTPS.

Configura los servidores de trabajo con la dirección HTTPS mediante `AFAR_RELAY_URL` o `/afar relay` y **Other**. Vuelve a vincular cada teléfono desde esa dirección para disponer de las notificaciones, la instalación de la app y el bloqueo con llave de acceso.
