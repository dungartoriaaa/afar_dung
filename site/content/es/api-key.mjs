// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/es/claude-code-remoto-con-clave-de-api/",
  updated: "2026-12-15",
  title: "Control remoto con una clave de API | Afar for Claude Code",
  description: "Controla Claude Code desde el móvil con una clave de API o una URL base propia. Consulta qué acciones se probaron en Linux con un servidor local de prueba.",
  sections: [
    {
      type: "hero",
      title: "Controla Claude Code desde el teléfono con una clave de API",
      lead: "Afar usa tu sesión de Claude Code. La prueba de la clave de API y la URL base personalizada se hizo en Linux con un servidor de pruebas local.",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "Qué exige iniciar sesión en claude.ai",
      body: "Claude Code tiene su propio control remoto y su propia conexión con Chrome. Los dos pasan por una cuenta de claude.ai, así que hay configuraciones que no pueden usarlos.",
      list: [
        `**Remote Control** necesita un plan Pro, Max, Ultra, Team o Enterprise. No admite claves de API. Tampoco está disponible en Amazon Bedrock, Agent Platform de Google Cloud o Microsoft Foundry, ni cuando \`ANTHROPIC_BASE_URL\` apunta a otro host, como un gateway de LLM ([requisitos](${DOCS}/remote-control#requirements)).`,
        `**Claude in Chrome** necesita un plan de pago de Claude e iniciar sesión con \`/login\`. Con una clave de API permanece desactivado, y tampoco está disponible a través de esos proveedores de nube ([requisitos previos](${DOCS}/chrome#prerequisites)).`,
      ],
      after: "Si tienes un plan de Claude, puede que no necesites nada más. Las comparaciones con [Remote Control](page:remote-control) y [Claude in Chrome](page:chrome) explican en qué casos.",
    },
    {
      type: "facts",
      title: "Qué necesita Afar en su lugar",
      items: [
        { title: "Claude Code, con cualquier inicio de sesión", body: `Afar es un plugin que se ejecuta dentro de Claude Code, y los plugins de este tipo [funcionan con cualquier proveedor que sirva el modelo](${DOCS}/plugins/mods/overview#where-mods-run). Un mensaje enviado desde el teléfono se ejecuta como si lo hubieras escrito en la computadora.` },
        { title: "Un relay accesible desde el teléfono", body: "Tu propia computadora con Tailscale Funnel, tu cuenta de Cloudflare o tu propio servidor. Transporta mensajes cifrados y no puede leerlos." },
        { title: "Nada de tu clave", body: "Afar nunca lee, envía ni retransmite claves de API, y nunca llama a un modelo por su cuenta." },
      ],
    },
    {
      type: "prose",
      title: "Qué se ha probado",
      list: [
        "**Una clave de API o tu propia URL base:** se probó el 14 de diciembre de 2026 con Claude Code 2.1.346 en Linux, con `ANTHROPIC_API_KEY` y con `ANTHROPIC_AUTH_TOKEN`. `ANTHROPIC_BASE_URL` apuntaba a un servidor de prueba, no a un proveedor real. Desde un navegador del tamaño de un teléfono funcionó todo: vincularlo, ver una sesión, enviar un mensaje y aprobar o rechazar un comando.",
        `**Amazon Bedrock, Agent Platform de Google Cloud y Microsoft Foundry:** Sin probar. Si algo falla, [informa del problema](${ISSUES}).`,
        "**Chrome:** la conexión de Afar con tu Chrome tampoco usa ninguna cuenta. Necesita Claude Code 2.1.328 o posterior y la extensión Afar Browser Link ([cómo funciona](page:chrome)).",
      ],
    },
    {
      type: "install",
      lead: "Ejecútalos en cualquier shell donde funcione `claude`, con las mismas variables de entorno que ya usas. Necesitas Claude Code 2.1.287 o posterior.",
    },
    {
      type: "feature",
      title: "Después, úsalo desde el teléfono",
      body: [
        "Sigue todas las sesiones en vivo, aprueba o rechaza un comando con las opciones del propio Claude Code, contesta sus preguntas, envía el siguiente mensaje o detén a Claude.",
        "Todo lo que puedes hacer desde el teléfono está en [Controla Claude Code desde el teléfono](page:phone).",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "¿Qué plan de Claude necesito para usar Afar? ¿Funciona con una clave de API?" },
        { docs: "¿Cuánto cuesta?" },
        { q: "¿Mi gateway ve algo de Afar?", a: "Solo las solicitudes que hace el propio Claude Code. Lo que se envían el teléfono y la computadora pasa por el relay que elijas, cifrado de extremo a extremo, y nunca por el proveedor del modelo." },
        { docs: "¿Necesito una VPN, abrir puertos o montar mi propio servidor?" },
        { docs: "¿Hay una alternativa a Claude in Chrome que no pida otro inicio de sesión?" },
      ],
    },
    { type: "guides" },
  ],
};
