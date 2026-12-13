// Opens a picture whole, over the page. Every picture is a link to its own file,
// so without this script a tap still shows it. A second tap enlarges it around
// the finger; then it moves by scrolling, or by dragging with a mouse.
const viewer = document.querySelector(".viewer");
const stage = viewer.querySelector(".stage");
const zoom = viewer.querySelector(".enlarge");
const image = new Image();
image.draggable = false;
stage.append(image);
let natural;

const isEnlarged = () => zoom.getAttribute("aria-pressed") === "true";

/** The whole picture, or large enough to fill the screen and at least twice that size. */
function resize() {
  const ratios = [stage.offsetWidth / natural.width, stage.offsetHeight / natural.height];
  const whole = Math.min(...ratios, 1);
  const scale = isEnlarged() ? Math.max(2 * whole, Math.min(Math.max(...ratios), 1)) : whole;
  image.style.width = `${Math.floor(natural.width * scale)}px`;
  image.style.height = `${Math.floor(natural.height * scale)}px`;
}

/** Enlarges the picture or makes it whole again, keeping the point under the finger where it is. */
function toggle(x, y) {
  const before = image.getBoundingClientRect();
  zoom.setAttribute("aria-pressed", String(!isEnlarged()));
  resize();
  const after = image.getBoundingClientRect();
  stage.scrollBy(after.left + ((x - before.left) / before.width) * after.width - x, after.top + ((y - before.top) / before.height) * after.height - y);
}

for (const link of document.querySelectorAll("a.picture")) {
  link.setAttribute("aria-haspopup", "dialog");
  link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || !viewer.showModal) return;
    event.preventDefault();
    const { width, height, dark } = link.dataset;
    natural = { width: Number(width), height: Number(height) };
    image.src = dark && matchMedia("(prefers-color-scheme: dark)").matches ? dark : link.href;
    image.alt = link.querySelector("img").alt;
    zoom.setAttribute("aria-pressed", "false");
    viewer.showModal();
    resize();
  });
}

let start;
let hasMoved;
stage.addEventListener("pointerdown", event => {
  start = { x: event.clientX, y: event.clientY };
  hasMoved = false;
});
stage.addEventListener("pointermove", event => {
  if (event.pointerType !== "mouse" || !(event.buttons & 1) || !isEnlarged()) return;
  if (!hasMoved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return;
  hasMoved = true;
  stage.scrollBy(start.x - event.clientX, start.y - event.clientY);
  start = { x: event.clientX, y: event.clientY };
});
stage.addEventListener("click", event => {
  if (hasMoved) return;
  if (event.target === image) toggle(event.clientX, event.clientY);
  else viewer.close();
});
zoom.addEventListener("click", () => {
  const { left, top, width, height } = stage.getBoundingClientRect();
  toggle(left + width / 2, top + height / 2);
});
viewer.querySelector(".close").addEventListener("click", () => viewer.close());
addEventListener("resize", () => viewer.open && resize());
