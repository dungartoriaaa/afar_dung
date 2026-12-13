const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/es";

export default {
  path: "/es/claude-code-en-un-servidor/",
  updated: "2026-12-14",
  title: "Claude Code en un servidor, desde el teléfono | Afar",
  description: "Ejecuta Claude Code en un servidor Linux por SSH y contrólalo desde el teléfono o el navegador. Las sesiones siguen al cerrar SSH. Sin VPN ni puertos abiertos.",
  sections: [
    {
      type: "hero",
      title: "Claude Code en un servidor, desde el teléfono",
      lead: "Ejecuta Claude Code en el servidor, cierra SSH y sigue dirigiendo la sesión desde el teléfono o cualquier navegador.",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "Para qué sirve",
      body: [
        "Una tarea larga debería ejecutarse en una máquina que no se apaga. Pero una solicitud de permiso en una ventana SSH detiene el trabajo hasta que alguien vuelve a esa ventana.",
        "Con Afar en el servidor, la solicitud llega a tu teléfono. La sesión sigue en marcha con la laptop cerrada, y tú lees, respondes y envías el siguiente mensaje desde donde estés.",
        "El servidor solo establece conexiones salientes, así que puedes acceder a él aunque esté detrás de NAT, sin puertos abiertos ni VPN.",
      ],
    },
    {
      type: "install",
      title: "La vía rápida: SSH y tmux",
      lead: "Entra en el servidor e instala Afar allí. Necesitas Claude Code 2.1.287 o posterior en el servidor, y `tmux` para que la sesión siga abierta al cerrar la ventana SSH.",
      steps: [
        { title: "Inicia Claude Code en `tmux`", body: "Ejecuta `tmux new -s afar` y luego `claude`. Para volver más tarde, usa `tmux attach -t afar`." },
        { title: "Escribe `/afar`", body: "Escanea el código QR que aparece en la terminal y escribe los seis dígitos. Si quieres usar un navegador, `/afar pair link` muestra en su lugar un enlace de un solo uso." },
        { title: "Cierra la ventana SSH", body: "La sesión sigue en marcha en el servidor y mantienes el control desde el teléfono." },
      ],
      note: "En el servidor, cada persona inicia sesión con su propia cuenta de Claude. Afar nunca ve, almacena ni transmite esos datos de acceso.",
    },
    {
      type: "prose",
      title: "Un servidor siempre disponible",
      body: "Si el servidor solo se usa desde un navegador o un teléfono y Claude Code debe seguir en marcha después de cerrar sesión o reiniciar, hay un script de configuración para Ubuntu 22.04, Ubuntu 24.04 y Debian 12. Ejecútalo con la cuenta de la persona que usará el servidor, no como root:",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "Instala `curl`, `tmux`, Claude Code y el plugin de Afar si faltan.",
        "Mantiene Claude Code en segundo plano como un servicio de usuario de systemd que se inicia al arrancar el servidor.",
        "Muestra un enlace de vinculación que funciona una sola vez y caduca a los 10 minutos.",
      ],
      after: `Puedes volver a ejecutarlo sin problemas: la segunda vez solo repara lo que falta. En [la guía de servidores](${GUIDE}/server.md) se explica cómo configurar varios servidores, usar un relay de equipo e instalar desde el código fuente.`,
    },
    {
      type: "facts",
      title: "Otras opciones y cuándo convienen más",
      body: "Claude Code tiene sus propias soluciones para máquinas remotas, y no necesitan ningún plugin.",
      items: [
        { title: "Claude Desktop por SSH", body: `Claude Desktop puede [ejecutar sesiones en una máquina remota](${DOCS}/desktop#ssh-sessions) con la app como interfaz. Conviene si trabajas en una computadora con Claude Desktop instalado.` },
        { title: "Remote Control en el servidor", body: `Inicia \`claude\` [dentro de tmux o screen](${DOCS}/remote-control#limitations) y abre la sesión en la app de Claude. Conviene si tienes un plan de Claude. En [la comparación](page:remote-control) están los detalles.` },
        { title: "Sesiones en la nube", body: `Claude Code también puede [ejecutarse en la nube](${DOCS}/claude-code-on-the-web). Conviene si el repositorio está en GitHub y el trabajo no necesita nada de tu propio servidor.` },
        { title: "Afar", body: "Conviene si quieres usar un teléfono o cualquier navegador como pantalla, sin instalar ninguna app y con un relay que puede ser tuyo." },
      ],
    },
    {
      type: "prose",
      title: "Para un equipo",
      body: "Un equipo puede conectar sus servidores a un relay propio, en un dominio o en una red privada. Cada persona sigue teniendo su propia cuenta en el servidor y su propio inicio de sesión en Claude.",
      list: [
        "Una clave de acceso determina qué computadoras pueden usar el relay. Los teléfonos nunca la necesitan.",
        "El relay solo transporta mensajes cifrados. No puede leer las sesiones de nadie.",
        "Dentro de una red privada puedes usar http sin TLS, pero las notificaciones, la instalación en la pantalla de inicio y el bloqueo con Face ID o huella necesitan https.",
      ],
      after: `Empieza por la guía para [ejecutar el relay en tu propio servidor](${GUIDE}/self-hosted-relay.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "¿Puedo usar Claude Code desde el teléfono en un servidor sin pantalla al que accedo por SSH?" },
        { docs: "¿Necesito una VPN, abrir puertos o montar mi propio servidor?" },
        { q: "¿Funciona en un servidor sin systemd?", a: "Sí. En ese caso, el propio script inicia Claude Code en segundo plano y añade una línea `@reboot` al crontab del usuario. El script solo instala paquetes con apt, así que en otras distribuciones de Linux instala antes `curl` y `tmux`." },
        { q: "¿Qué pasa si otra persona abre el enlace de vinculación?", a: "Quien lo abra primero vincula un navegador que puede usar Claude Code en ese servidor, así que envíalo solo en un mensaje privado. Funciona una sola vez, durante 10 minutos. Cada vinculación por enlace queda anotada en un registro del servidor y se muestra en los dispositivos ya vinculados, y puedes quitar un dispositivo cuando quieras." },
        { docs: "¿Qué pasa con mi sesión de Claude Code si el teléfono pierde la conexión?" },
      ],
    },
    { type: "guides" },
  ],
};
