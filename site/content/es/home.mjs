export default {
  path: "/es/",
  updated: "2026-12-14",
  title: "Afar: Claude Code en tu teléfono y Claude en tu propio Chrome",
  description: "Plugin gratuito y de código abierto para Claude Code. Sigue sesiones, aprueba comandos y envía mensajes desde el teléfono. Claude trabaja en tu propio Chrome.",
  sections: [
    {
      type: "hero",
      title: "Claude Code en tu teléfono. Claude en tu propio Chrome.",
      lead: "Un plugin gratuito para Claude Code. Aprueba comandos y envía mensajes desde cualquier lugar, sin iniciar sesión en el teléfono.",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "Qué ves en el teléfono",
      items: [
        { picture: "home", title: "Todas las sesiones", body: "Primero las que te necesitan, luego las recientes y los proyectos." },
        { picture: "approve", title: "Comandos por aprobar", body: "Las mismas opciones que Claude Code da en la computadora. Se aplica la primera respuesta." },
        { picture: "thread", title: "El trabajo en vivo", body: "Las respuestas aparecen mientras Claude las escribe. En cada edición ves las diferencias." },
        { picture: "chromeSteps", title: "Los pasos en tu navegador", body: "El perfil que eligió Claude, cada página y cada clic, y las capturas de pantalla." },
      ],
      more: "Todo lo que puedes hacer y lo que se queda en la computadora: [controla Claude Code desde el teléfono](page:phone).",
    },
    {
      type: "showcase",
      title: "Claude trabaja en el Chrome que ya usas",
      body: "Pídele a Claude que revise una página, recorra un flujo o rellene un formulario. Usa el perfil de Chrome que elijas, con los sitios en los que ya iniciaste sesión.",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "Sin volver a iniciar sesión", body: "La extensión no tiene cuenta propia. Tus sesiones en los sitios siguen abiertas como estaban." },
        { icon: "laptop", title: "Solo en esta computadora", body: "La extensión solo se comunica con Afar en la misma computadora. No hay intermediarios en la nube." },
        { icon: "tabs", title: "Su propio grupo de pestañas", body: "Claude nunca mueve tus pestañas. Si escribes en una que está usando, espera a que se la devuelvas." },
        { icon: "password", title: "Las contraseñas las pones tú", body: "Afar le indica a Claude que te deje a ti las contraseñas, los códigos de un solo uso y los números de tarjeta." },
      ],
      more: "Configuración, límites y diferencias con la extensión de Anthropic: [Afar y Claude in Chrome](page:chrome).",
    },
    {
      type: "feature",
      title: "La cuenta del trabajo y la personal, una junto a la otra",
      body: [
        "Ten varias cuentas de Claude Code en una computadora, cada una con su propia carpeta y su propio inicio de sesión. Elige una al abrir una sesión o continúa una conversación en la otra cuenta.",
        "Cómo funciona: [varias cuentas de Claude Code](page:accounts).",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "El servidor intermedio no puede leer tus sesiones",
      body: "El teléfono y la computadora establecen conexiones salientes a un relay, así que no necesitas abrir puertos ni usar una VPN. Los mensajes se cifran en un extremo y solo se descifran en el otro.",
      phone: { title: "Tu teléfono", body: "Se vincula una vez, con un código QR y seis dígitos. Puedes quitarlo desde la computadora cuando quieras." },
      relay: { title: "El relay", body: "Ve direcciones IP, la hora y el tamaño de los mensajes, y qué teléfono se comunica con qué computadora. Nunca ve lo que escribes, la salida, los nombres de archivo ni los títulos de las sesiones." },
      computer: { title: "Tu computadora", body: "Ejecuta Claude Code como siempre. Afar nunca lee, envía ni retransmite tus tokens o claves de API de Claude." },
      after: "El relay puede ser solo tuyo: en tu propia computadora con Tailscale Funnel (recomendado), en tu cuenta gratuita de Cloudflare o en tu propio servidor. El relay compartido de Afar es experimental y está pensado para una prueba rápida. [Compara los relays](https://github.com/nk-batman21/afar/blob/main/docs/es/relays.md).",
    },
    { type: "guides", title: "Encuentra tu caso" },
    {
      type: "faq",
      items: [
        { docs: "¿Cuánto cuesta?" },
        { docs: "¿Necesito una cuenta?" },
        { docs: "¿Qué versiones de Claude Code admite?" },
        { docs: "¿Puedo dejar una computadora encendida durante días y usar solo el teléfono?" },
        { docs: "¿Tengo que aprenderme los comandos de Afar?" },
        { docs: "¿Qué se prueba y en qué entornos?" },
      ],
    },
  ],
};
