/**
 * Colour grading for photos. The same file is in PHBackend/src/lib and PHFrontend/src/lib, so the
 * preview in the browser matches the saved photo. Change both copies together (a backend test compares them).
 */
export const LIMITS = {
  exposure: [-100, 100], contrast: [-100, 100], highlights: [-100, 100], shadows: [-100, 100],
  temperature: [-100, 100], tint: [-100, 100], saturation: [-100, 100], vibrance: [-100, 100],
  fade: [0, 100], sharpen: [0, 100],
  blur: [0, 100], smooth: [0, 100], faces: [0, 100], // see retouch.js
};
export const NEUTRAL = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, 0]));
export const isNeutral = (edit) => !edit?.match && !edit?.spots?.length && Object.keys(LIMITS).every((k) => !edit?.[k]);

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toScreen = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** One table per colour channel: every setting except saturation and vibrance. */
function tables(edit) {
  const e = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, (edit[k] || 0) / 100]));
  const gain = [2 ** (e.temperature * 0.4), 2 ** (-e.tint * 0.3), 2 ** (-e.temperature * 0.4)];
  const level = 2 ** (e.exposure * 2 + (edit.match || 0)) / (0.2126 * gain[0] + 0.7152 * gain[1] + 0.0722 * gain[2]);
  return gain.map((g) => Float32Array.from({ length: 256 }, (_, i) => {
    let x = Math.min(1, toScreen(toLinear(i / 255) * g * level));
    x += e.shadows * 0.9 * x * (1 - x) ** 3;
    x += e.highlights * 0.9 * x ** 3 * (1 - x);
    x = e.contrast > 0 ? x + e.contrast * (x * x * (3 - 2 * x) - x) : 0.5 + (x - 0.5) * (1 + e.contrast * 0.5);
    return 255 * (x * (1 - e.fade * 0.18) + e.fade * 0.1);
  }));
}

/** Returns a function that grades pixels `from` to `to` in place. `data` must be a Uint8ClampedArray. */
export function grader(edit) {
  const [red, green, blue] = tables(edit);
  const saturation = 1 + (edit.saturation || 0) / 100;
  const vibrance = (edit.vibrance || 0) / 100;
  return (data, channels, from = 0, to = data.length / channels) => {
    for (let i = from * channels, end = to * channels; i < end; i += channels) {
      const r = red[data[i]], g = green[data[i + 1]], b = blue[data[i + 2]];
      const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // Vibrance works mostly on dull colours, which protects skin and bright clothes.
      const k = saturation * (1 + vibrance * (1 - (Math.max(r, g, b) - Math.min(r, g, b)) / 255));
      data[i] = grey + (r - grey) * k;
      data[i + 1] = grey + (g - grey) * k;
      data[i + 2] = grey + (b - grey) * k;
    }
  };
}
