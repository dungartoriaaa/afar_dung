// Words every Spanish page shares.
export default {
  language: "Español",
  ogLocale: "es_ES",
  about: "Afar es un plugin gratuito y de código abierto para Claude Code. Te permite seguir y controlar tus sesiones de Claude Code desde el teléfono u otro navegador, y deja que Claude trabaje en tu propio Chrome, en los sitios donde ya iniciaste sesión.",
  socialAlt: "Controla Claude Code desde el teléfono. Una sesión de Claude Code en una terminal y la misma sesión en un teléfono.",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome", "tu teléfono", "el teléfono", "un servidor"],
  skip: "Ir al contenido",
  actions: { install: "Instalar", github: "Ver en GitHub" },
  code: { copy: "Copiar", copied: "Copiado" },
  viewer: { label: "Imagen", enlarge: "Ampliar", close: "Cerrar" },
  nav: {
    label: "Páginas",
    language: "Idioma",
    phone: "Desde el teléfono",
    server: "En un servidor",
    accounts: "Cuentas",
    "api-key": "Clave de API",
    "remote-control": "Frente a Remote Control",
    chrome: "Frente a Claude in Chrome",
  },
  install: {
    title: "Instálalo con dos comandos",
    lead: "Ejecútalos en cualquier shell donde funcione `claude`, en Windows, macOS o Linux. Necesitas Claude Code 2.1.287 o posterior (`claude --version`). Claude Desktop ya incluye una versión más reciente.",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "Escribe `/afar`", body: "Hazlo en una sesión nueva de Claude Code. Si ya tenías una abierta, escribe antes `/reload-plugins`. Afar te pregunta cómo se conectará el teléfono a esta computadora: pulsa Enter para aceptar la opción recomendada." },
      { title: "Escanea el código QR", body: "Usa la cámara del teléfono. Afar se abre en el navegador del teléfono, sin tienda de apps y sin iniciar sesión." },
      { title: "Escribe los seis dígitos", body: "El teléfono muestra un código y tú lo escribes en la computadora. Solo tienes que vincularlos una vez: se siguen reconociendo después de reiniciar o actualizar." },
    ],
    note: "En iPhone, añade Afar a la pantalla de inicio y vincúlalo desde allí, porque las notificaciones solo funcionan en la app de la pantalla de inicio. La guía completa está en [Primeros pasos](https://github.com/nk-batman21/afar/blob/main/docs/es/getting-started.md).",
  },
  guides: {
    title: "Más sobre Afar",
    items: {
      phone: "Controla Claude Code desde el teléfono",
      server: "Claude Code en un servidor, desde el teléfono",
      accounts: "Usa varias cuentas de Claude Code en una computadora",
      "api-key": "Controla Claude Code desde el teléfono con una clave de API",
      "remote-control": "Compara Afar con Claude Code Remote Control",
      chrome: "Compara Afar con Claude in Chrome",
    },
  },
  faq: {
    title: "Preguntas frecuentes",
    more: "Hay más respuestas en la [documentación](https://github.com/nk-batman21/afar/blob/main/docs/es/faq.md). Si algo no funciona, escribe `/afar doctor`: revisa la configuración e indica cómo arreglarla.",
  },
  footer: {
    license: "Afar es gratis y de código abierto, con licencia MIT.",
    independent: "Es un proyecto independiente. Anthropic no lo ha creado ni lo respalda.",
    label: "Más",
    links: [
      { label: "Documentación", href: "https://github.com/nk-batman21/afar/blob/main/docs/es/README.md" },
      { label: "Privacidad y seguridad", href: "https://github.com/nk-batman21/afar/blob/main/docs/es/privacy-security.md" },
      { label: "Informar de un problema", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
};
