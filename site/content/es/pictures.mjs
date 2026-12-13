// Every picture the Spanish pages show. Phone and desktop screens come from
// scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-es-light.webp`, dark: `screens/${name}-es-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "Afar en un navegador de escritorio: las sesiones por proyecto en una barra lateral y una sesión de Claude Code abierta que pide permiso para ejecutar npm run migrate:dev." },
  home: { ...screen("home"), isPhone: true, alt: "La pantalla de inicio de Afar en un teléfono: dos sesiones en Te necesita, debajo las recientes y después los proyectos." },
  approve: { ...screen("approve"), isPhone: true, alt: "Un teléfono pregunta ¿Ejecutar este comando? para npm run migrate:dev, con tres opciones: Yes, Yes y no volver a preguntar, y No." },
  thread: { ...screen("thread"), isPhone: true, alt: "La misma sesión después de elegir Yes: la migración ya se ejecutó, hay dos de cuatro tareas hechas y la respuesta de Claude va apareciendo." },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "Una sesión en un teléfono: Claude eligió el perfil Work de Chrome, abrió example.com/pricing, tomó una captura de pantalla e hizo clic en Yearly." },
  server: { ...screen("server"), isPhone: true, alt: "Afar en un teléfono con las sesiones de una computadora llamada build-server. Dos de ellas esperan una respuesta." },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "Inicio de una sesión en un teléfono: Claude Desktop, Terminal con la cuenta Work, Terminal con la cuenta Personal o VS Code." },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "Continuar en otra cuenta: la sesión usa Work y se puede elegir Personal." },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "Copiar o mover: ambas cuentas conservan la conversación, o se mueve cuando la sesión haya terminado en la computadora." },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "La página Accounts del panel de control de Afar: Claude Desktop, Personal y Work, cada una con su correo, su carpeta y sus sesiones en vivo, y debajo Add account y Move sessions.",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome con un grupo de pestañas azul llamado Check pricing que reúne las dos pestañas de Claude, y la ventana de Afar Browser Link, que indica Conectado. Al lado, la misma sesión en un teléfono muestra cada paso en el navegador.",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "La ventana de Afar Browser Link: Conectado, los grupos de pestañas de Claude por sesión, Acceso completo a DevTools, Modo prudente y Detener a Claude en este navegador." },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "La ventana de la extensión en una pestaña que abrió la persona: se elige la sesión Fix checkout flow y después Dejar que Claude use esta pestaña." },
};
