// The Afar Browser Link extension, as the mod names it to the person. The
// development ID comes from the public key in extension/manifest.json (see
// extension/README.md); this is the one place the mod keeps it. Store IDs
// join it when the extension is published.

/** The development build's extension ID, the same for every unpacked copy. */
export const DEV_EXTENSION_ID = 'gcfojioapkaibnapagkmcmnhkikojpjf'
/** The Chrome Web Store page; empty until the extension is published. */
export const STORE_URL = ''

/** What Chrome's install warning means, said before the person adds the extension (ux.md, Flow 6). */
export const WARNING_NOTE = 'Chrome warns that the extension can "Read and change all your data". ' +
  'Afar acts only while a Claude Code session uses that profile, Claude is told to leave password, code and card fields to you, ' +
  'your own tabs are never moved and closed only when you ask, and its code is open. Turn on Careful mode in its toolbar popup if you want Afar ' +
  'to ask before Claude uses a new site or clicks something that pays, sends or deletes.'

/**
 * How to add the extension to a profile, for the person: from the store once
 * it is listed, else with Load unpacked from `folder`, where the helper wrote
 * it. A helper without the extension bundled (a development build) leaves
 * `folder` out, and the steps name the source checkout's build instead.
 */
export function installSteps(folder?: string, store = STORE_URL): string {
  const lines: string[] = []
  if (store) lines.push(`Open ${store} in the Chrome profile Claude should use and choose Add to Chrome.`)
  if (folder) {
    lines.push(
      store ? 'Or load it unpacked in that profile:' : 'To add the Afar Browser Link extension to the Chrome profile Claude should use:',
      '1. Open chrome://extensions in that profile.',
      '2. Turn on Developer mode.',
      '3. Choose Load unpacked and pick this folder:',
      '   ' + folder,
    )
  } else if (!store) {
    lines.push("This helper has no extension bundled. For a development build: open chrome://extensions in the Chrome profile Claude should use, " +
      'turn on Developer mode, choose Load unpacked and pick the built extension folder (extension/dist).')
  }
  lines.push(WARNING_NOTE)
  return lines.join('\n')
}

/** What Claude is told when no profile is connected: Claude sets up what it can, the person adds the extension. */
export const NO_PROFILE_TEXT = 'No Chrome profile is connected to Afar. If Chrome is not set up yet, call browser_connect, which sets up ' +
  "Afar's Chrome helper with no question; then tell the person to add the Afar Browser Link extension in the Chrome profile they " +
  'want Claude to use (or to open Chrome if it is closed), and try again once they have.'
