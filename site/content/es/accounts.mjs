const DOCS = "https://code.claude.com/docs/en";

export default {
  path: "/es/varias-cuentas-de-claude-code/",
  updated: "2026-12-14",
  title: "Usar varias cuentas en un equipo | Afar for Claude Code",
  description: "Tu cuenta de Claude Code del trabajo y la personal en una computadora, cada una con su carpeta y su inicio de sesión. Elige una por sesión, allí o en el móvil.",
  sections: [
    {
      type: "hero",
      title: "Varias cuentas de Claude Code en una computadora",
      lead: "Separa el trabajo de lo personal. Cada cuenta tiene su propia carpeta y su propio inicio de sesión, y tú eliges una para cada sesión.",
      visual: { kind: "wide", name: "accountsDashboard" },
    },
    {
      type: "facts",
      title: "Qué puedes hacer",
      items: [
        { title: "Añadir una cuenta", body: "Escribe `/afar account add Personal`. Afar crea una carpeta de perfil y abre una terminal con ese perfil, donde inicias sesión con `/login`." },
        { title: "Abrir un proyecto con esa cuenta", body: "`/afar account Personal` reanuda una conversación compatible en otra terminal con esa cuenta. La sesión original termina cuando se reanuda la conversación. Si necesitas iniciar sesión, usa `/login` en la nueva terminal." },
        { title: "Pedirlo con tus palabras", body: "Dile a Claude «abre este proyecto con mi cuenta personal». No tienes que recordar ningún comando." },
        { title: "Verlas todas en un solo lugar", body: "`/afar dashboard` abre una página en esta computadora con todas las cuentas, las sesiones en vivo de cada una y la cuenta que usan las sesiones nuevas que abres desde el teléfono." },
      ],
    },
    {
      type: "feature",
      title: "Elige la cuenta en el teléfono",
      body: [
        "Cuando abras una sesión desde el teléfono, elige Claude Desktop o una terminal con una de tus cuentas. La lista de sesiones muestra qué cuenta usa cada una.",
        "Para añadir una cuenta e iniciar sesión en ella, usa la computadora.",
      ],
      pictures: ["accountStart", "home"],
    },
    {
      type: "prose",
      title: "Cómo se mantienen separadas las cuentas",
      list: [
        "Cada cuenta tiene su propia carpeta de perfil, por ejemplo `~/.claude-profiles/personal`, con su inicio de sesión, sus ajustes y sus conversaciones.",
        "Inicias sesión con el comando `/login` del propio Claude Code. Afar nunca lee, copia ni envía esas credenciales.",
        "Para que distingas las cuentas, Afar muestra el correo y la organización que Claude Code registró en cada una.",
        "Si quitas una cuenta de Afar, su carpeta y su inicio de sesión se quedan como estaban.",
      ],
      after: "Esto es para cuentas que son tuyas, por ejemplo, la que te da tu empresa y la que pagas tú. Cada una conserva su plan, sus límites y sus condiciones.",
    },
    {
      type: "feature",
      title: "Continúa una conversación en la otra cuenta",
      body: [
        "¿Empezaste con la cuenta equivocada? `/afar sessions` muestra las conversaciones de tus otras cuentas, y puedes traer una a la cuenta actual. En el teléfono, abre las opciones de la sesión y elige **Continuar en otra cuenta**.",
      ],
      list: [
        "**Copiar** deja el original donde está.",
        "**Mover** elimina el original después de comprobar la copia y guarda una copia de seguridad. Una sesión que sigue en marcha solo se puede copiar.",
        "Antes de sacar una conversación de la cuenta de una organización, Afar te pide confirmación.",
      ],
      pictures: ["accountPick", "accountCopy"],
    },
    {
      type: "prose",
      title: "Qué hace Claude Code por sí solo",
      body: [
        `Claude Code ya puede mantener las cuentas separadas: si lo inicias con \`CLAUDE_CONFIG_DIR\` apuntando a otra carpeta, esa carpeta tiene su propio inicio de sesión ([documentación de Claude Code](${DOCS}/authentication#log-in-with-multiple-accounts)). Si te basta con un alias en tu shell, no necesitas Afar para esto.`,
        "Afar parte de esas mismas carpetas. Añade la lista de cuentas, el cambio de cuenta dentro de un proyecto, la elección en el teléfono y la opción de llevar una conversación de una cuenta a otra.",
      ],
    },
    {
      type: "install",
      lead: "Ejecútalos en cualquier shell donde funcione `claude`. Necesitas Claude Code 2.1.287 o posterior. Cuando Afar esté instalado, escribe `/afar account` para ver tus cuentas.",
    },
    {
      type: "faq",
      items: [
        { docs: "¿Cómo uso varias cuentas de Claude Code en una computadora y cambio de una a otra?" },
        { docs: "¿Puedo pasar una conversación a otra cuenta de Claude Code?" },
        { q: "¿Tengo que vincular el teléfono una vez por cada cuenta?", a: "No. Las cuentas que abres desde Afar pertenecen a la misma computadora, así que una sola vinculación sirve para todas y sus sesiones aparecen en una misma lista. Un perfil que inicias a mano con `CLAUDE_CONFIG_DIR` y que tiene Afar instalado cuenta como otra computadora y se vincula aparte." },
        { q: "¿Puedo añadir una cuenta desde el teléfono?", a: "No. El inicio de sesión se hace en la computadora, con el comando `/login` del propio Claude Code. Después puedes elegir desde el teléfono la cuenta de las sesiones nuevas." },
        { docs: "¿Qué plan de Claude necesito para usar Afar? ¿Funciona con una clave de API?" },
      ],
    },
    { type: "guides" },
  ],
};
