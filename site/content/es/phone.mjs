const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/es";

export default {
  path: "/es/controlar-claude-code-desde-el-movil/",
  updated: "2026-12-14",
  title: "Controla Claude Code desde el teléfono móvil | Afar",
  description: "Sigue tus sesiones de Claude Code, aprueba comandos, responde y envía mensajes desde el móvil. Sin iniciar sesión en él, sin VPN, cifrado de extremo a extremo.",
  sections: [
    {
      type: "hero",
      title: "Controla Claude Code desde el teléfono",
      lead: "Empieza una tarea en tu escritorio, vete y responde a Claude desde el teléfono mientras la sesión sigue en marcha en tu computadora.",
      visual: { kind: "pair", phones: ["approve", "thread"] },
    },
    {
      type: "install",
      title: "Configúralo una vez",
      lead: "Afar es un plugin de Claude Code. Funciona dentro de las sesiones que ya abres en una terminal, en Claude Desktop o en un servidor. Necesitas Claude Code 2.1.287 o posterior.",
    },
    {
      type: "facts",
      title: "Qué puedes hacer desde el teléfono",
      items: [
        { title: "Seguir", body: "Las sesiones en vivo de cada computadora vinculada, las respuestas mientras Claude las escribe, los pasos de las herramientas, las diferencias, las listas de tareas, los agentes en segundo plano y los archivos modificados." },
        { title: "Decidir", body: "Permite o rechaza un comando, contesta las preguntas de Claude, aprueba un plan. Se aplica la primera respuesta, venga del teléfono o de la computadora." },
        { title: "Escribir", body: "Mensajes, fotos, archivos de hasta 25 MB y comandos de barra. El botón de detener termina el turno, igual que Esc en la terminal. También puedes dictar un mensaje: tu propia computadora lo convierte en texto, sin ningún servicio de voz." },
        { title: "Iniciar", body: "Sesiones nuevas en cualquier proyecto, en una terminal o en Claude Desktop. Las sesiones de Claude Desktop en reposo se reactivan cuando les escribes." },
        { title: "Ajustar", body: "Cambia el modelo y el esfuerzo, activa el modo Plan y consulta el uso del contexto y cada límite de tu plan, con el día en que se restablece." },
        { title: "Recibir avisos", body: "Una notificación cuando Claude te necesita o termina, y silencio mientras usas la computadora." },
      ],
    },
    {
      type: "feature",
      title: "Aprueba permisos sin volver al escritorio",
      body: [
        "Cuando Claude Code pide permiso, el teléfono muestra la misma solicitud con las opciones del propio Claude Code, incluida «don't ask again» cuando Claude Code propone una regla.",
        "Si una opción guarda una regla permanente, tienes que mantenerla pulsada un momento, para que un toque accidental no la cree. Un error, un tiempo de espera agotado o una conexión perdida nunca aprueban nada: la solicitud sigue en la computadora.",
      ],
      pictures: ["home", "approve"],
    },
    {
      type: "prose",
      title: "Cuando te alejas de la computadora",
      list: [
        "**Cierras todas las ventanas.** Escribe `/afar keep-on` y la computadora seguirá accesible sin ninguna ventana de Claude Code abierta. `/afar keep-off` lo desactiva.",
        "**La computadora entra en suspensión.** Claude Code se pausa con ella. Lo que envíes mientras tanto espera, cifrado, y llega cuando se reactiva. Para tareas largas, evita que la computadora se suspenda.",
        "**El teléfono pierde la conexión.** Se reconecta solo y se pone al día. La mayoría de los mensajes espera hasta un día, y una decisión, hasta una semana.",
        "**Pierdes el teléfono.** Quítalo en el panel `/afar` de la computadora. Con el bloqueo de la app activado, Afar pide Face ID, huella o código tras 5 minutos sin usarlo.",
      ],
    },
    {
      type: "prose",
      title: "Qué queda en la computadora",
      body: "Afar solo usa lo que Claude Code y Claude Desktop permiten a un plugin, así que para algunas cosas necesitas el teclado:",
      list: [
        "Desde el teléfono, una sesión activa en la terminal solo se puede cambiar al modo Plan. Una sesión de Claude Desktop admite cualquier modo que ofrezca Desktop (Claude Code 2.1.335 o posterior), y un modo que pide menos confirmaciones también espera la aprobación en la computadora.",
        "La configuración, los plugins, los servidores MCP y `/login` solo se cambian en la computadora.",
        "Los comandos que abren un panel en la terminal, como `/usage` y `/stats`, no están disponibles. El teléfono tiene su propio panel de uso.",
      ],
      after: `Todas las pantallas y todos los límites están en [la guía de la app del teléfono](${GUIDE}/phone-app.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "¿Cómo recibo un aviso cuando Claude Code necesita mi respuesta o termina de trabajar?" },
        { docs: "¿Puedo controlar desde el teléfono las sesiones de Claude Code abiertas en Claude Desktop?" },
        { docs: "¿Qué plan de Claude necesito para usar Afar? ¿Funciona con una clave de API?" },
        { docs: "¿Puedo abrir una sesión, enviar fotos o usar comandos de barra desde el teléfono?" },
        { docs: "¿Cómo detengo a Claude desde el teléfono si se queda bloqueado?" },
        { docs: "¿Necesito una VPN, abrir puertos o montar mi propio servidor?" },
      ],
    },
    { type: "guides" },
  ],
};
