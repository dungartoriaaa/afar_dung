# Relay en tu propio servidor

<sub>[English](../self-hosted-relay.md) · [Tiếng Việt](../vi/self-hosted-relay.md) · [简体中文](../zh-CN/self-hosted-relay.md) · [日本語](../ja/self-hosted-relay.md) · [한국어](../ko/self-hosted-relay.md) · **Español** · [Português (Brasil)](../pt-BR/self-hosted-relay.md) · [Deutsch](../de/self-hosted-relay.md) · [Français](../fr/self-hosted-relay.md)</sub>

Puedes ejecutar el relay de Afar en tu propio servidor Linux con `afar-core relay serve`. Es un programa pequeño que no necesita Docker ni un entorno de ejecución adicional. Guarda las salas en una carpeta y sirve la app del teléfono en su propia dirección. Un solo relay puede dar servicio a todo un equipo.

Puedes ponerlo en marcha de dos formas:

- **De forma manual**, como se explica a continuación. No necesitas permisos de root. Es una buena opción para una prueba o un solo usuario.
- **Como servicio de systemd** con `scripts/afar-team-relay.sh`. El script instala un servicio con permisos restringidos que arranca con el sistema ([relay para equipos en tu propio servidor](deploy.md#relay-de-equipo-en-tu-propio-servidor)).

El relay y Claude Code pueden ejecutarse en máquinas distintas. En los ejemplos, sustituye la dirección privada del servidor (`10.0.0.5`) y el dominio (`relay.example.com`) por los tuyos.

## 1. Descarga afar-core

En el servidor, descarga el ejecutable para Linux de la última versión `core-v*` publicada en GitHub y comprueba su SHA-256:

```sh
mkdir -p ~/afar && cd ~/afar
VERSION=0.1.0   # the latest core-v* release
ARCH=x86_64     # or aarch64
BASE=https://github.com/nk-batman21/afar/releases/download/core-v$VERSION
curl -fLO $BASE/afar-core-$ARCH-unknown-linux-musl
curl -fLO $BASE/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS
mv afar-core-$ARCH-unknown-linux-musl relay-core && chmod 755 relay-core
```

## 2. Crea una clave de acceso

El modo de equipo necesita `RELAY_ACCESS_KEY` para arrancar. Genera la clave una vez y consérvala para los reinicios y las actualizaciones. Cada computadora presenta la clave al crear una sala. Los teléfonos usan sus propios tokens de sala.

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. Inicia el relay

Elige una de las dos opciones.

### A. En una red privada por HTTP

Los teléfonos deben estar en la misma red. HTTP no admite notificaciones ni permite añadir la app a la pantalla de inicio ([qué funciona por HTTP](private-network.md)).

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. En un dominio por HTTPS con Caddy

Necesitas un dominio que apunte al servidor y tener abiertos los puertos 80 y 443. El relay solo escucha en el propio servidor. Caddy se encarga de HTTPS.

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

Añade este bloque a `/etc/caddy/Caddyfile` y ejecuta `sudo systemctl reload caddy`:

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

El segundo `--allow-origin` permite que también usen tu relay los teléfonos en los que se abrió la app alojada por Afar.

## 4. Comprueba que responde

En el servidor, ejecuta:

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

La respuesta debe incluir `"afar":1` y `"keyRequired":true`. El registro debe indicar que el relay está listo y admite al menos unos cientos de conexiones. Repite el mismo `curl` contra la dirección del relay desde la computadora donde se ejecuta Claude Code. También debe responder desde allí.

## 5. Conecta tu computadora

En Claude Code, desde tu computadora, escribe:

```text
/afar relay use http://10.0.0.5:8788
```

Si usas el dominio, introduce `https://relay.example.com` como dirección. Afar comprueba que el relay responda y te pide la clave de acceso. Pega el contenido de `relay.key`. La clave solo queda guardada en esa computadora.

## 6. Vincula un dispositivo

Escribe `/afar` y escanea el código QR, o escribe `/afar pair link` y abre el enlace en un navegador. Puedes confirmar que se está usando el relay con `/afar doctor`.

## Solución de problemas

| Qué ocurre | Qué hacer |
| --- | --- |
| Aparece `No Afar relay answers at ...` y no se pide la clave | La computadora no puede conectarse al relay. Repite el paso 4 desde esa computadora. |
| `Connection refused` | El relay no está en marcha (`ss -ltn` no muestra el puerto) o escucha en otra dirección (consulta `relay.log`). Repite el paso 3. |
| `Connection timed out` | Un cortafuegos bloquea el puerto. Por ejemplo, puedes permitirlo con `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp`. |
| La página de vinculación se queda cargando y `relay.log` indica `connections capped at 0` | El límite de archivos abiertos es demasiado bajo. Detén el relay, ejecuta `ulimit -n $(ulimit -Hn)` y repite el paso 3. |
| El relay no vuelve después de reiniciar | Un relay iniciado a mano no arranca con el sistema. Vuelve a iniciarlo o usa el [script de systemd](deploy.md#relay-de-equipo-en-tu-propio-servidor). |

## Detener y eliminar el relay

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

A continuación, conecta las computadoras a otro relay con `/afar relay`.

## Opciones del comando

Consulta [las opciones de `relay serve`](deploy.md#relay-de-equipo-en-tu-propio-servidor) para ver la lista completa, incluidas `--max-rooms`, `--max-connections`, `--rooms-per-hour`, `--trusted-proxy` y sus variables de entorno.
