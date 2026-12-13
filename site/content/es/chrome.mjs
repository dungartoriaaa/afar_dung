// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/es";

export default {
  path: "/es/alternativa-a-claude-in-chrome/",
  updated: "2026-12-14",
  title: "Alternativa a Claude in Chrome para Claude Code | Afar",
  description: "Claude Code usa tu propio perfil de Chrome, sin cuenta en la extensión. Afar frente a Claude in Chrome: inicio de sesión, instalación, navegadores y permisos.",
  sections: [
    {
      type: "hero",
      title: "Una alternativa a Claude in Chrome para Claude Code",
      lead: "Claude Code trabaja en el perfil de Chrome que le indiques, con la sesión ya iniciada en tus sitios. La extensión no tiene cuenta.",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "Comparación punto por punto",
      body: "Lo que esta página dice sobre Claude in Chrome procede de la documentación de Claude Code, leída el 14 de diciembre de 2026, con un enlace a la fuente. Los productos cambian, así que, en caso de duda, vale lo que diga la página enlazada.",
      head: ["Pregunta", "Afar", "Claude in Chrome"],
      rows: [
        ["¿Qué necesita?", "Claude Code 2.1.328 o posterior, en una terminal o en Claude Desktop, con el inicio de sesión que ya uses.", `Un plan contratado directamente con Anthropic y \`/login\`. Con una clave de API, Claude Code [lo mantiene desactivado](${DOCS}#prerequisites).`],
        ["¿La extensión tiene cuenta?", "No.", `Sí, la misma cuenta de claude.ai y la misma [organización](${DOCS}#extension-signed-in-to-a-different-organization) que Claude Code.`],
        ["¿Cómo llega Claude al navegador?", "Solo en la misma computadora: la extensión se comunica allí con el programa auxiliar de Afar.", `Claude Code tiene que poder conectarse a [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages).`],
        ["¿Cómo se instala la extensión?", "La cargas a mano una vez por perfil, con el Modo de desarrollador de Chrome. Después, Afar la mantiene actualizada.", `Desde Chrome Web Store, con [una instalación guiada](${DOCS}#install-the-extension-when-claude-asks).`],
        ["¿En qué navegadores funciona?", "Se ha probado en Google Chrome. El programa auxiliar también se registra en Edge y Brave, donde aún no se ha probado.", `Chrome y Edge. [También se conecta](${DOCS}#prerequisites) en Brave, Arc, Vivaldi y Opera.`],
        ["¿Y si tengo varios perfiles?", "Di el nombre de uno («usa mi perfil Trabajo») y queda como predeterminado. Una sesión puede usar pestañas de todos los perfiles conectados.", `Con más de un navegador conectado, [tú eliges cuál](${DOCS}#get-started-in-the-cli). \`/chrome\` permite cambiar.`],
        ["¿Usa los sitios donde ya inicié sesión?", "Sí, tal como están en ese perfil.", `Sí, [comparte las sesiones iniciadas](${DOCS}) en el navegador.`],
        ["¿Dónde quedan sus pestañas?", "En un grupo de pestañas por sesión. También puedes cederle una que ya tengas abierta.", `En [un grupo de pestañas](${DOCS}) asociado a la sesión.`],
        ["¿Pregunta antes de actuar?", "Por defecto, Claude decide. El Modo prudente, que se activa por perfil, pregunta antes de entrar en un sitio nuevo y antes de un clic que envía, elimina o paga.", `Apruebas un sitio [cuando Claude Code te pregunta](${DOCS}#manage-site-permissions), y puedes permitir ese sitio durante toda la sesión.`],
        ["¿Quién escribe las contraseñas?", "Tú. Afar le indica a Claude que te deje a ti las contraseñas, los códigos de un solo uso y los números de tarjeta. En el modo prudente, Afar también bloquea esos campos.", `Tú. Claude [se detiene](${DOCS}) ante una página de inicio de sesión o un CAPTCHA y te pide que te encargues.`],
        ["¿Qué más ofrece?", "Cada paso y cada captura de pantalla también aparecen en tu teléfono vinculado.", `[Grabaciones en GIF](${DOCS}#record-a-demo-gif), y [atajos y tareas programadas](${DOCS}#extension-signed-in-to-a-different-organization) que se guardan en la extensión.`],
      ],
    },
    {
      type: "verdict",
      title: "Cuál te conviene",
      sides: [
        {
          title: "Usa Claude in Chrome si",
          items: [
            `tienes un plan de Claude y quieres instalar desde [Chrome Web Store](${DOCS}#prerequisites)`,
            `quieres [una pregunta por cada sitio nuevo](${DOCS}#manage-site-permissions) sin activar nada`,
            `usas [Arc, Vivaldi u Opera](${DOCS}#prerequisites)`,
            `necesitas [grabaciones en GIF](${DOCS}#record-a-demo-gif) o las tareas programadas de la extensión`,
          ],
        },
        {
          title: "Usa Afar si",
          items: [
            `usas Claude Code con una clave de API, algo que Claude in Chrome [no admite](${DOCS}#prerequisites)`,
            "no quieres otro inicio de sesión en el navegador",
            "tienes perfiles de Chrome separados para el trabajo y lo personal, y quieres decir cuál usa Claude",
            "quieres seguir los pasos del navegador desde el teléfono",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "Conecta un perfil de Chrome",
      body: "Primero instala Afar ([dos comandos](#install)). Después, una vez por perfil:",
      steps: [
        "Dile a Claude «conecta mi Chrome» o escribe `/afar chrome connect`. Afar descarga su programa auxiliar, comprueba que coincida con un SHA-256 fijado e indica en qué carpeta está la extensión.",
        "En el perfil que deba usar Claude, abre `chrome://extensions` y activa **Modo de desarrollador**.",
        "Haz clic en **Cargar descomprimida** y selecciona esa carpeta.",
        "Pide algo: «abre example.com y lee el título de la página» o «¿por qué está en blanco mi pestaña de localhost:3000?».",
      ],
      after: `La consola, la red y los scripts de página necesitan Acceso completo a DevTools, un interruptor de la ventana de la extensión que puedes desactivar. El resto está en [la guía de Chrome](${GUIDE}/chrome.md).`,
    },
    {
      type: "feature",
      title: "Puedes ver lo que hace y detenerlo",
      body: "La ventana de la extensión muestra el grupo de pestañas de Claude de cada sesión y tiene un botón que detiene a Claude en este navegador. En una pestaña que abriste tú, elige una sesión y haz clic una vez para cedérsela.",
      list: [
        "Claude solo cierra tus pestañas si se lo pides, y nunca las mueve.",
        "Si escribes en una pestaña que está usando, espera a que se la devuelvas.",
        "Las reglas de denegación de la configuración de Claude Code también se aplican a las herramientas de navegador de Afar.",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "¿Hay una alternativa a Claude in Chrome que no pida otro inicio de sesión?" },
        { docs: "¿Cómo hago para que Claude Code use el Chrome en el que ya inicié sesión?" },
        { docs: "¿Cómo elijo el perfil de Chrome que usa Claude?" },
        { docs: "¿Pueden varias sesiones usar Chrome a la vez sin mezclar las pestañas?" },
        { docs: "¿Funciona Afar con Microsoft Edge o Brave?" },
        { q: "¿Cómo evito que Claude haga algo arriesgado en mi navegador?", a: "Afar le indica a Claude que te deje a ti las contraseñas, los códigos de un solo uso y los números de tarjeta. Activa **Modo prudente** en el perfil para que Afar también bloquee esos campos y te pregunte antes de que Claude abra un sitio nuevo o pulse un botón para pagar, enviar o eliminar algo. En la ventana emergente de la extensión hay un botón para detener a Claude de inmediato en ese navegador." },
      ],
    },
    { type: "guides" },
  ],
};
