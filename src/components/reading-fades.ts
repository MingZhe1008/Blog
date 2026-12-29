// Reuse thin gradient strips instead of compiling multiple full-size gradient
// shaders on the first reader frame. CSS supplies the same fades without canvas.
function strip(color: string, vertical: boolean, reverse: boolean, solid = 0) {
  const canvas = document.createElement("canvas");
  const size = 256;
  const x = vertical ? 0 : size;
  const y = vertical ? size : 0;
  canvas.width = x || 1;
  canvas.height = y || 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "destination-in";
  const gradient = reverse ? ctx.createLinearGradient(x, y, 0, 0) : ctx.createLinearGradient(0, 0, x, y);
  gradient.addColorStop(solid, "black");
  gradient.addColorStop(1, "transparent");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return `url("${canvas.toDataURL()}")`;
}

export function prepareReadingMargins(site: HTMLElement) {
  const left = strip("black", false, false);
  const right = strip("black", false, true);
  const top = strip("black", true, false, 70 / 82);
  if (left && right) {
    site.style.setProperty("--fade-left", left);
    site.style.setProperty("--fade-right", right);
  }
  if (top) site.style.setProperty("--fade-top", top);
}

export function prepareRailShadows(rail: HTMLElement | null) {
  if (!rail) return;
  const styles = getComputedStyle(rail);
  const surface = styles.getPropertyValue("--surface").trim();
  const shadow = styles.getPropertyValue("--sel").trim();
  if (!CSS.supports("color", surface) || !CSS.supports("color", shadow)) {
    rail.style.removeProperty("background-image");
    return;
  }
  const layers = [
    strip(surface, true, false, .5), strip(surface, true, true, .5),
    strip(shadow, true, false), strip(shadow, true, true),
  ];
  if (layers.every(Boolean)) rail.style.backgroundImage = layers.join(", ");
}
