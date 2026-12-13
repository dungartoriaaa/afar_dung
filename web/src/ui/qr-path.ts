/**
 * A QR code's dark modules as one SVG path, a unit square each, merged along
 * rows so a version 3 code stays a short string. Drawn in a viewBox of the
 * code's size, crisp at any scale.
 */
export function qrPath(modules: readonly (readonly boolean[])[]): string {
  const parts: string[] = [];
  modules.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      const start = x;
      while (row[x]) x++;
      parts.push(`M${start} ${y}h${x - start}v1h${start - x}z`);
    }
  });
  return parts.join("");
}
