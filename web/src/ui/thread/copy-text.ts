// Copying from Claude's text: a code block whole, or a file path written as
// code. The Clipboard API where the page may use it, else a hidden field and
// the older copy command (an http page on the local network, an older Safari).

/** A code span that names a file or folder: has a slash or a drive, or a file name with an extension; no spaces. */
export function isPath(text: string): boolean {
  if (!text || text.length > 260 || /\s/.test(text)) return false;
  if (/^(https?:|mailto:)/i.test(text)) return false;
  if (/^(~|\.{1,2})?[\\/]/.test(text) || /^[A-Za-z]:[\\/]/.test(text)) return true;
  if (/[\\/]/.test(text)) return /^[\w.@~-]+([\\/][\w.@~-]+)+[\\/]?(:\d+)?$/.test(text);
  return /^[\w-]+(\.[\w-]+)*\.[A-Za-z][A-Za-z0-9]{0,7}(:\d+)?$/.test(text) && !/^\d+(\.\d+)+$/.test(text);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused (no focus, a policy): the older way below may still work.
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
  }
}
