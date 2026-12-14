// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/es/alternativa-a-claude-code-remote-control/",
  updated: "2026-12-15",
  title: "Comparar con Claude Code Remote Control | Afar for Claude Code",
  description: "Afar frente a Claude Code Remote Control: inicio de sesión, quién abre una sesión, qué puede leer el servidor, modos de permisos y configuración, con fuentes.",
  sections: [
    {
      type: "hero",
      title: "Una alternativa a Claude Code Remote Control",
      lead: "Con Afar usas Claude Code desde el teléfono, sin iniciar sesión en Claude en él y a través de un relay que no puede leer tus mensajes.",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "Cuál te conviene",
      sides: [
        {
          title: "Usa Remote Control si",
          items: [
            `tienes un plan de Claude y no quieres configurar nada: es [un solo comando](${RC}#start-a-remote-control-session) en Claude Code`,
            `quieres la app de la propia Anthropic, desde [App Store o Google Play](${DOCS}/mobile#get-the-app)`,
            `trabajas en [la extensión de VS Code](${RC}#start-a-remote-control-session)`,
            `quieres cambiar una sesión de terminal a Accept edits o Auto [desde el teléfono](${DOCS}/mobile#limitations)`,
          ],
        },
        {
          title: "Usa Afar si",
          items: [
            `usas Claude Code con una clave de API, algo que Remote Control [no admite](${RC}#requirements)`,
            "prefieres no iniciar sesión en Claude en el teléfono",
            "quieres que el servidor intermedio sea tuyo y que no pueda leer lo que transporta",
            "también quieres que Claude use tu propio Chrome, sin cuenta en la extensión",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "La diferencia principal está en el medio",
      body: "Con los dos, Claude Code y tus archivos se quedan en tu computadora y los mensajes pasan por un servidor. La diferencia está en lo que guarda ese servidor.",
      phone: { title: "Tu teléfono", body: "Se vincula con cada computadora mediante un código QR y seis dígitos. En él no hay ninguna sesión de Claude iniciada." },
      relay: { title: "El relay de Afar", body: "Reenvía mensajes cifrados. Si el teléfono está sin conexión, los guarda, siempre cifrados: la mayoría, hasta un día, y una decisión pendiente, hasta una semana." },
      computer: { title: "Tu computadora", body: "Guarda la conversación. Los mensajes anteriores se cargan desde allí a medida que te desplazas." },
      after: `Si te pasas a Afar por privacidad, desactiva también Remote Control, porque su transcripción se almacena mientras está conectado. El ajuste es [\`disableRemoteControl\`](${RC}#connection-and-security).`,
    },
    {
      type: "compare",
      title: "Comparación punto por punto",
      body: "Lo que esta página dice sobre Remote Control procede de la documentación de Claude Code, leída el 14 de diciembre de 2026, con un enlace a la fuente. Los productos cambian, así que, en caso de duda, vale lo que diga la página enlazada.",
      head: ["Pregunta", "Afar", "Remote Control"],
      rows: [
        ["¿Qué necesita?", "Claude Code 2.1.287 o posterior, con el inicio de sesión que ya uses. Afar nunca toca ese inicio de sesión.", `Un plan Pro, Max, Ultra, Team o Enterprise e iniciar sesión en claude.ai. No está disponible con una clave de API, un gateway de LLM ni un proveedor como Amazon Bedrock. [Requisitos](${RC}#requirements)`],
        ["¿Qué se hace en el teléfono?", "No inicias sesión. Escaneas un código QR y escribes seis dígitos en la computadora. Afar funciona en el navegador del teléfono.", `Abres la app de Claude o claude.ai/code, [con la sesión iniciada](${DOCS}/mobile#get-the-app) en la misma cuenta y organización que Claude Code.`],
        ["¿Quién puede abrir una sesión?", "Solo los teléfonos y navegadores que vinculaste con esa computadora.", `Los dispositivos con la sesión iniciada en tu cuenta. [Trusted Devices](${RC}#trusted-devices), desactivado por defecto, limita el acceso a los dispositivos que registraste.`],
        ["¿Qué puede leer el servidor?", "Nada de lo que escribes o ves: los mensajes van cifrados de extremo a extremo. El relay ve direcciones IP, la hora y el tamaño de los mensajes, y qué teléfono se comunica con qué computadora.", `El tráfico pasa por la API de Anthropic con TLS. Mientras hay conexión, la transcripción se [almacena en servidores de Anthropic](${RC}#connection-and-security).`],
        ["¿De quién es el servidor?", "Tuyo: tu computadora con Tailscale Funnel, tu cuenta de Cloudflare o tu propio servidor. Hay un relay compartido para una prueba rápida.", `De Anthropic, y [no tienes que alojar nada](${RC}#connection-and-security).`],
        ["¿Hay que abrir puertos?","No. La computadora solo establece conexiones salientes.", `No. La computadora [solo establece conexiones salientes](${RC}#connection-and-security).`],
        ["¿Dónde se ejecutan las sesiones?", "En una terminal o en Claude Desktop, en tu computadora o en un servidor por SSH.", `En una terminal, en Claude Desktop o en [VS Code](${RC}#start-a-remote-control-session).`],
        ["¿Qué modos puedo elegir desde el teléfono?", "En una sesión de terminal, Plan. En Claude Desktop, cualquier modo que ofrezca Desktop. Si pide menos confirmaciones, lo confirmas en la computadora.", `Manual, Accept edits, Plan y Auto, pero [no Bypass permissions](${DOCS}/mobile#limitations).`],
        ["¿Y si cierro todas las ventanas?", "`/afar keep-on` mantiene la computadora accesible sin ninguna ventana de Claude Code abierta.", `La sesión [queda sin conexión](${RC}#limitations) cuando se detiene su proceso \`claude\`, hasta que la recuperes.`],
        ["¿Cómo me avisa?", "Con una notificación cuando Claude te necesita o termina. En iPhone necesitas la app de la pantalla de inicio e iOS 16.4.", `Con una notificación push de la app de Claude, que se controla con [dos interruptores](${RC}#mobile-push-notifications) en \`/config\`.`],
        ["¿Quién lo hace?", "Un proyecto independiente de código abierto, publicado por primera vez en diciembre de 2026.", `Anthropic. Es [una función de Claude Code](${RC}).`],
      ],
    },
    {
      type: "install",
      title: "Pruébalo junto a Remote Control",
      lead: "Afar no sustituye nada de Claude Code, y puedes usar los dos a la vez. Necesitas Claude Code 2.1.287 o posterior.",
    },
    {
      type: "faq",
      items: [
        { docs: "¿Necesito una cuenta?" },
        { docs: "¿Qué plan de Claude necesito para usar Afar? ¿Funciona con una clave de API?" },
        { docs: "¿Cómo recibo un aviso cuando Claude Code necesita mi respuesta o termina de trabajar?" },
        { docs: "¿Qué pasa con mi sesión de Claude Code si el teléfono pierde la conexión?" },
        { docs: "¿El teléfono recibe mi código?" },
        { docs: "¿Qué se prueba y en qué entornos?" },
      ],
    },
    { type: "guides" },
  ],
};
