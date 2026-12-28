import { ImageSegmenter } from '@mediapipe/tasks-vision';

/**
 * Finds the people in a photo, in this browser: the photo is not sent to any AI company. The files in
 * public/ai belong to the exact version of @mediapipe/tasks-vision in package.json; copy
 * wasm/vision_wasm_internal.* again when that version changes.
 */
const FILES = { wasmLoaderPath: '/ai/vision_wasm_internal.js', wasmBinaryPath: '/ai/vision_wasm_internal.wasm' };
const start = (delegate) => ImageSegmenter.createFromOptions(FILES, {
  baseOptions: { modelAssetPath: '/ai/people.tflite', delegate }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
});
let loading;
/** The graphics card is many times faster, after a slow first look. Without one, the processor does the work. */
function load() {
  loading ??= (async () => {
    try {
      const model = await start('GPU');
      const blank = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
      blank.getContext('2d').fillRect(0, 0, 256, 256);
      model.segment(blank).close();
      return { model, fast: true };
    } catch (err) {
      console.warn('The AI tools cannot use the graphics card:', err);
      return { model: await start('CPU'), fast: false };
    }
  })().catch((err) => { loading = undefined; console.error(err); throw new Error('The AI tools could not be loaded. Check your connection and try again.'); });
  return loading;
}

const SIZE = 640;
/** Average of the (2r + 1) square around each point. */
function average(src, w, h, r) {
  const sum = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, line = 0; x < w; x++) {
    line += src[y * w + x];
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + line;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    out[y * w + x] = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}
/** Pulls the rough outline from the model onto the real edges in the photo (a guided filter). */
function sharpenOutline(mask, light, w, h) {
  const r = 7, mul = (a, b) => a.map((v, i) => v * b[i]);
  const mi = average(light, w, h, r), mp = average(mask, w, h, r), ii = average(mul(light, light), w, h, r), ip = average(mul(light, mask), w, h, r);
  const a = ip.map((v, i) => (v - mi[i] * mp[i]) / (ii[i] - mi[i] * mi[i] + 0.0015));
  const b = mp.map((v, i) => v - a[i] * mi[i]);
  const ma = average(a, w, h, r), mb = average(b, w, h, r);
  return light.map((v, i) => Math.min(1, Math.max(0, (ma[i] * v + mb[i] - 0.1) / 0.8)));
}

/** The largest (or smallest) value within r of each point. */
function spread(src, w, h, r, pick) {
  const line = (from, lines, length, lineStep, step) => {
    const out = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) for (let i = 0; i < length; i++) {
      let v = from[l * lineStep + i * step];
      for (let j = Math.max(0, i - r); j <= Math.min(length - 1, i + r); j++) v = pick(v, from[l * lineStep + j * step]);
      out[l * lineStep + i * step] = v;
    }
    return out;
  };
  return line(line(src, h, w, w, 1), w, h, 1, w);
}

/**
 * Returns the mask described in retouch.js, and how much of the photo is people and faces. The model looks at the
 * whole photo and then at overlapping sections, because it misses covered heads when people are small.
 */
export async function findPeople(canvas) {
  const { model, fast } = await load();
  const scale = Math.min(1, SIZE / Math.max(canvas.width, canvas.height));
  const w = Math.max(2, Math.round(canvas.width * scale)), h = Math.max(2, Math.round(canvas.height * scale));
  const small = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const light = Float32Array.from({ length: w * h }, (_, n) => (0.3 * data[n * 4] + 0.59 * data[n * 4 + 1] + 0.11 * data[n * 4 + 2]) / 255);

  const parts = [[0, 0, w, h]];
  for (const side of [1, fast && 0.6].filter(Boolean).map((k) => Math.round(Math.min(w, h) * k))) {
    const starts = (length) => { const n = Math.ceil((length - side) / (side * 0.5)) + 1; return Array.from({ length: n }, (_, k) => (n > 1 ? Math.round((k * (length - side)) / (n - 1)) : 0)); };
    for (const y of starts(h)) for (const x of starts(w)) parts.push([x, y, side, side]);
  }
  const found = [0, 1, 2].map(() => new Float32Array(w * h)); // person, skin, face
  const view = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const viewCtx = view.getContext('2d');
  let faces = 0; // in the first look at the whole photo, where flowers and tables are rarely taken for a face
  for (const [px, py, pw, ph] of parts) {
    viewCtx.drawImage(canvas, px / scale, py / scale, pw / scale, ph / scale, 0, 0, 256, 256);
    const result = model.segment(view);
    const mw = result.confidenceMasks[0].width, mh = result.confidenceMasks[0].height;
    // The model's planes: background, hair, body skin, face skin, clothes, other things people wear.
    const [ground, , body, face] = result.confidenceMasks.map((m) => m.getAsFloat32Array().slice());
    result.close();
    if (px + py === 0 && pw === w && ph === h) faces = face.reduce((s, v) => s + (v > 0.6), 0) / face.length;
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const from = Math.floor((y * mh) / ph) * mw + Math.floor((x * mw) / pw), to = (py + y) * w + px + x;
      found[0][to] = Math.max(found[0][to], 1 - ground[from]);
      found[1][to] = Math.max(found[1][to], body[from] + face[from]);
      found[2][to] = Math.max(found[2][to], face[from]);
    }
    await new Promise((r) => setTimeout(r)); // keep the page responsive
  }
  const share = found[0].reduce((s, v) => s + (v > 0.6), 0) / (w * h);
  // Close narrow gaps between people. A sharp bit of background is a small fault; a blurred face is not.
  const gap = Math.round(Math.max(w, h) * 0.025);
  found[0] = spread(spread(found[0], w, h, gap, Math.max), w, h, gap, Math.min);
  const mask = { w, h, data: new Uint8ClampedArray(w * h * 3) };
  found.forEach((plane, n) => sharpenOutline(plane, light, w, h).forEach((v, k) => { mask.data[n * w * h + k] = v * 255; }));
  return { mask, share, faces };
}

/** Adds the areas painted with the Keep sharp brush: { x, r } as parts of the width, { y } of the height. */
export function keepSharp(mask, keep = []) {
  if (!keep.length) return mask;
  const { w, h } = mask, data = mask.data.slice();
  for (const k of keep) {
    const cx = k.x * w, cy = k.y * h, r = k.r * w;
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(h, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(w, cx + r); x++) {
      const v = Math.min(1, (1 - Math.hypot(x - cx, y - cy) / r) * 4) * 255;
      if (v > data[y * w + x]) data[y * w + x] = v;
    }
  }
  return { w, h, data };
}

/** The mask as a small grey picture, to send to the server. */
export function maskPicture({ w, h, data }) {
  const sheet = Object.assign(document.createElement('canvas'), { width: w, height: h * 3 });
  const picture = new ImageData(w, h * 3);
  data.forEach((v, n) => picture.data.set([v, v, v, 255], n * 4));
  sheet.getContext('2d').putImageData(picture, 0, 0);
  return sheet.toDataURL('image/jpeg', 0.85).split(',')[1];
}
