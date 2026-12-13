// PNG bytes to WebP bytes, encoded by the browser itself so no image library is needed.
const QUALITY = 0.82;

/** `converter` is any blank Playwright page. */
export async function toWebp(converter, png) {
  const url = await converter.evaluate(async ([b64, quality]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    return canvas.toDataURL("image/webp", quality);
  }, [png.toString("base64"), QUALITY]);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}
