/** Chooses light and colour settings for one photo from its own brightness and colour balance. */
export function autoFix({ data }) {
  const counts = new Uint32Array(256), sums = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < data.length; i += 16) {
    counts[Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])] += 1;
    for (let c = 0; c < 3; c++) sums[c] += (data[i + c] / 255) ** 2.2;
    total += 1;
  }
  const at = (part) => { let n = 0; for (let v = 0; v < 256; v++) { n += counts[v]; if (n >= part * total) return v / 255; } return 1; };
  const [low, middle, high] = [at(0.04), at(0.5), at(0.96)];
  const between = (v, max) => Math.round(Math.max(-max, Math.min(max, v)));
  const [r, g, b] = sums.map((s) => s / total + 0.001);
  return {
    // Dark photos are lifted a good deal. Bright ones are only lowered a little, as they are often meant to be airy.
    exposure: Math.max(-6, between(Math.log2((0.45 / Math.max(middle, 0.03)) ** 2.2) * 50 * 0.45, 35)),
    contrast: between((0.8 - (high - low)) * 60, 25),
    shadows: low < 0.06 ? 18 : 0,
    highlights: high > 0.95 ? -22 : 0,
    // Only part of a colour cast is removed: evening light and coloured clothes should stay warm.
    temperature: between(-Math.log2(r / b) * 125 * 0.2, 15),
    tint: between(Math.log2(g / Math.sqrt(r * b)) * 100 * 0.25, 12),
    vibrance: 12,
  };
}
