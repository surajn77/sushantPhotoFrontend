/**
 * Retouching: small spots, soft skin, brighter faces and a blurred background. The same file is in
 * PHBackend/src/lib and PHFrontend/src/lib, like grade.js. Change both copies together.
 *
 * A mask says where people are. It holds three planes of width * height bytes (0 to 255) one after the
 * other: whole person, skin, face. The browser makes it; the server only uses it.
 */
export const needsMask = (edit) => Boolean(edit && (edit.blur || edit.smooth || edit.faces));

const clamp = (v, max) => (v < 0 ? 0 : v > max ? max : v);

/* Spots: { x, y, r, dx, dy } as parts of the photo's width (x, r, dx) and height (y, dy).
   The spot at x, y is covered with the clean area dx, dy away from it. */
function ring(data, ch, w, h, cx, cy, r) {
  const out = [];
  for (let i = 0; i < 24; i++) {
    const x = clamp(Math.round(cx + Math.cos((i * Math.PI) / 12) * r * 1.25), w - 1);
    const y = clamp(Math.round(cy + Math.sin((i * Math.PI) / 12) * r * 1.25), h - 1);
    const at = (y * w + x) * ch;
    out.push(data[at], data[at + 1], data[at + 2]);
  }
  return out;
}

/** Finds the nearby area whose surroundings look most like those of the spot. */
export function findSource(data, ch, w, h, { x, y, r }) {
  const cx = x * w, cy = y * h, size = Math.max(2, r * w);
  const around = ring(data, ch, w, h, cx, cy, size);
  let best = { score: Infinity, dx: 0, dy: 0 };
  for (const far of [2.4, 3.2, 4.2]) {
    for (let a = 0; a < 24; a++) {
      const dx = Math.cos((a * Math.PI) / 12) * size * far, dy = Math.sin((a * Math.PI) / 12) * size * far;
      if (cx + dx < size * 1.3 || cy + dy < size * 1.3 || cx + dx > w - size * 1.3 || cy + dy > h - size * 1.3) continue;
      // The inside of the new area must be as calm as its edge, or one spot would be replaced by another.
      const edge = ring(data, ch, w, h, cx + dx, cy + dy, size), inside = ring(data, ch, w, h, cx + dx, cy + dy, size * 0.4);
      let score = 0;
      for (let i = 0; i < edge.length; i++) score += (edge[i] - around[i]) ** 2 + (inside[i] - edge[i]) ** 2;
      if (score < best.score) best = { score, dx: dx / w, dy: dy / h };
    }
  }
  return { x, y, r, dx: best.dx, dy: best.dy };
}

export function healSpots(data, ch, w, h, spots = []) {
  for (const s of spots) {
    if (!s.dx && !s.dy) continue;
    const cx = s.x * w, cy = s.y * h, r = Math.max(2, s.r * w), dx = Math.round(s.dx * w), dy = Math.round(s.dy * h);
    const here = ring(data, ch, w, h, cx, cy, r), there = ring(data, ch, w, h, cx + dx, cy + dy, r);
    const shift = [0, 1, 2].map((c) => here.reduce((sum, v, i) => (i % 3 === c ? sum + v - there[i] : sum), 0) / 24);
    const x0 = Math.floor(cx - r), y0 = Math.floor(cy - r), side = Math.ceil(r * 2) + 2;
    const copy = new Float32Array(side * side * 3);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const at = (clamp(y0 + j + dy, h - 1) * w + clamp(x0 + i + dx, w - 1)) * ch;
      for (let c = 0; c < 3; c++) copy[(j * side + i) * 3 + c] = data[at + c] + shift[c];
    }
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = x0 + i, y = y0 + j;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = clamp((1 - Math.hypot(x - cx, y - cy) / r) / 0.35, 1);
      const at = (y * w + x) * ch;
      for (let c = 0; c < 3; c++) data[at + c] += (copy[(j * side + i) * 3 + c] - data[at + c]) * k;
    }
  }
}

/** Three quick averages in each direction look the same as a true soft blur. */
export function soften(src, w, h, ch, radius) {
  const r = Math.max(1, Math.round(radius));
  let from = src, to = new Float32Array(src.length);
  const pass = (lines, length, lineStep, step) => {
    for (let l = 0; l < lines; l++) for (let c = 0; c < ch; c++) {
      const base = l * lineStep + c;
      let sum = from[base] * (r + 1);
      for (let i = 1; i <= r; i++) sum += from[base + Math.min(i, length - 1) * step];
      for (let i = 0; i < length; i++) {
        to[base + i * step] = sum / (2 * r + 1);
        sum += from[base + Math.min(i + r + 1, length - 1) * step] - from[base + Math.max(i - r, 0) * step];
      }
    }
    [from, to] = [to, from === src ? new Float32Array(src.length) : from];
  };
  for (let n = 0; n < 3; n++) {
    pass(h, w, w * ch, ch);
    pass(w, h, ch, w * ch);
  }
  return from;
}

/** Enlarges a small picture one row at a time, blending its nearest pixels. Returns the row's values. */
function enlarger(values, w, h, ch, offset, W, H) {
  const left = new Int32Array(W), part = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const at = clamp(((x + 0.5) * w) / W - 0.5, w - 1);
    left[x] = Math.min(at | 0, Math.max(0, w - 2));
    part[x] = w > 1 ? at - left[x] : 0;
  }
  const line = new Float32Array((w + 1) * ch), row = new Float32Array(W * ch);
  return (y) => {
    const at = clamp(((y + 0.5) * h) / H - 0.5, h - 1), y0 = at | 0, t = at - y0;
    const a = offset + y0 * w * ch, b = offset + Math.min(y0 + 1, h - 1) * w * ch;
    for (let i = 0; i < w * ch; i++) line[i] = values[a + i] + (values[b + i] - values[a + i]) * t;
    for (let x = 0, o = 0; x < W; x++) {
      const l = left[x] * ch, p = part[x];
      for (let c = 0; c < ch; c++, o++) row[o] = line[l + c] + (line[l + ch + c] - line[l + c]) * p;
    }
    return row;
  };
}

export const SMALL = 900; // longest side of the copy that is blurred

/**
 * Prepares the blurred layers from a small copy of the photo, and returns a function that retouches the
 * rows y0 to y1 of the full photo in place.
 */
export function retoucher(edit, mask, small, width, height) {
  const { data: s, ch: sc, w: sw, h: sh } = small;
  const plane = (n, W, H) => enlarger(mask.data, mask.w, mask.h, 1, n * mask.w * mask.h, W, H);
  const longest = Math.max(sw, sh);
  let background, soft, person, skin, face;
  if (edit.blur) {
    // People are left out of the blur, so their colours do not glow into the background.
    const around = plane(0, sw, sh);
    const layer = new Float32Array(sw * sh * 4);
    for (let y = 0, i = 0; y < sh; y++) {
      const m = around(y);
      for (let x = 0; x < sw; x++, i++) {
        const a = Math.max(0.002, 1 - m[x] / 255);
        for (let c = 0; c < 3; c++) layer[i * 4 + c] = s[i * sc + c] * a;
        layer[i * 4 + 3] = a;
      }
    }
    const blurred = soften(layer, sw, sh, 4, longest * (0.002 + (edit.blur / 100) * 0.014));
    const colours = new Float32Array(sw * sh * 3);
    for (let i = 0; i < sw * sh; i++) for (let c = 0; c < 3; c++) colours[i * 3 + c] = blurred[i * 4 + c] / blurred[i * 4 + 3];
    background = enlarger(colours, sw, sh, 3, 0, width, height);
    person = plane(0, width, height);
  }
  if (edit.smooth) {
    const layer = new Float32Array(sw * sh * 3);
    for (let i = 0; i < sw * sh; i++) for (let c = 0; c < 3; c++) layer[i * 3 + c] = s[i * sc + c];
    soft = enlarger(soften(layer, sw, sh, 3, longest * 0.0035), sw, sh, 3, 0, width, height);
    skin = plane(1, width, height);
  }
  if (edit.faces) face = plane(2, width, height);
  const smooth = ((edit.smooth || 0) / 100) * 0.85 / 255, bright = ((edit.faces || 0) / 100) * 0.7 / 255;
  return (data, ch, y0, y1) => {
    for (let y = y0; y < y1; y++) {
      const start = y * width * ch;
      if (soft) {
        const m = skin(y), v = soft(y);
        for (let x = 0, at = start, i = 0; x < width; x++, at += ch, i += 3) {
          if (m[x] < 3) continue;
          const r = v[i] - data[at], g = v[i + 1] - data[at + 1], b = v[i + 2] - data[at + 2];
          // Strong edges such as eyes, lips and jewellery differ a lot from the soft copy, so they stay sharp.
          const d = (Math.abs(r) + Math.abs(g) + Math.abs(b)) / 54;
          const k = (m[x] * smooth) / (1 + d * d * d * d);
          data[at] += r * k; data[at + 1] += g * k; data[at + 2] += b * k;
        }
      }
      if (face) {
        const m = face(y);
        for (let x = 0, at = start; x < width; x++, at += ch) {
          if (m[x] < 2) continue;
          const k = m[x] * bright;
          for (let c = 0; c < 3; c++) data[at + c] += k * data[at + c] * (1 - data[at + c] / 255);
        }
      }
      if (background) {
        const m = person(y), v = background(y);
        for (let x = 0, at = start, i = 0; x < width; x++, at += ch, i += 3) {
          const k = 1 - m[x] / 255;
          if (k < 0.004) continue;
          data[at] += (v[i] - data[at]) * k; data[at + 1] += (v[i + 1] - data[at + 1]) * k; data[at + 2] += (v[i + 2] - data[at + 2]) * k;
        }
      }
    }
  };
}
