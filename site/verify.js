// Photo check. Everything runs in the visitor's browser: no photo is sent anywhere.
// Steps: 1) was this photo already used?  2) is there a cat or dog?  3) is it the same animal?
//        4) does it show the same moment as a photo on file?  5) does it look more like another animal of the same rescuer?
// One model does both jobs: it looks at the whole photo to find the animal, then at the animal alone to describe it.
// The image steps copy the Python notebook (Pillow resizing included) so both give the same numbers.

import { src } from "./photos.js";

const ORT_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/", ENGINE = { file: "ort-wasm-simd-threaded.wasm", size: 14848852, sent: 2.8e6 }; // sent: its size on the network, once compressed
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], GREY = [124, 116, 104];

const SIDE = 224, GRID = 16, CELLS = 4, WIDTH = 384; // the model reads 224 x 224 pixels as 16 x 16 squares, and gives 384 numbers for each
// Several cores make the check faster. Browsers allow it only when the host sends the two headers of the _headers file. iPhones and iPads keep one core, to save memory.
const CORES = globalThis.crossOriginIsolated && !/iPhone|iPad/.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? Math.min(4, Math.ceil((navigator.hardwareConcurrency || 1) / 2)) : 1;
let ready = null, ort, model, finder, head;
export let config = null;

async function fetchBytes(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  const parts = [], reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); onBytes(value.length);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

let first = null; // the limits, and what was described in advance: enough to tell that a photo was already used, before the model arrives
const settings = () => first ??= (async () => { config = await (await fetch("models/config.json")).json(); await recall(); })().catch(e => { first = null; throw e; });
/** Starts the engine beside the page, so that the page never freezes, and on several cores if the browser allows it. Some browsers block this, or never answer: the engine then starts inside the page, on one core. Slower, with the same answers. */
async function start(lib, engine, again) {
  const open = (o, cores, beside, weights) => { ort = o; Object.assign(o.env.wasm, { wasmPaths: ORT_BASE, wasmBinary: engine, numThreads: cores, proxy: beside }); return o.InferenceSession.create(weights, { executionProviders: ["wasm"] }); };
  try { return await Promise.race([open(lib, CORES, true, await again()), new Promise((_, no) => setTimeout(no, 30000, new Error("no answer after 30 s")))]); }
  catch (e) { console.warn("The photo check starts again on one core.", e); return open(await import(ORT_BASE + "ort.wasm.min.mjs?one"), 1, false, await again()); }
}
let share = 0; const watching = new Set(); // share: how much of the download is done, from 0 to 1. watching: who wants to know
/** Loads the image engine and the model, once. Everything comes at the same time, and every caller can follow the progress. */
export function prepare(onProgress) {
  if (onProgress) { watching.add(onProgress); onProgress(share); }
  if (!ready) ready = (async () => {
    await settings(); let got = 0; const total = config.totalBytes + ENGINE.sent, tick = n => { share = Math.min(.99, (got += n) / total); for (const f of watching) f(share); };
    const [lib, engine, a, b, c] = await Promise.all([import(ORT_BASE + "ort.wasm.min.mjs"), fetchBytes(ORT_BASE + ENGINE.file, n => tick(n * ENGINE.sent / ENGINE.size)), ...[config.model, config.finder.file, config.head.file].map(f => fetchBytes(`models/${f}?v=${config.version}`, tick))]);
    // Starting beside the page takes the model's numbers away from the page. If the engine must start again, they come back from the browser's cache.
    model = await start(lib, engine.buffer, () => a.length ? a : fetchBytes(`models/${config.model}?v=${config.version}`, () => {})); ort.env.wasm.wasmBinary = undefined; finder = readHead(b.buffer, config.finder); head = readHead(c.buffer, config.head);
    share = 1; for (const f of watching) f(1);
  })().catch(e => { ready = null; share = 0; throw e; }).finally(() => watching.clear());
  return ready;
}

// The model handles one picture at a time, even when photos are prepared in the background.
let line = Promise.resolve();
const inTurn = job => (line = line.then(job, job));
/** global: the numbers for the whole picture. squares: the numbers for each of its 256 squares. Both hold one block per layer of the model. */
async function look(img) { const x = tensor(img), { cls, patches } = await inTurn(() => model.run({ x })); return { global: cls.data, squares: patches.data }; }

// ---------- image steps ----------
function cubic(x) { x = Math.abs(x); const a = -0.5; return x < 1 ? ((a + 2) * x - (a + 3)) * x * x + 1 : x < 2 ? (((x - 5) * x + 8) * x - 4) * a : 0; }
function weights(inn, out) {
  const scale = inn / out, f = Math.max(scale, 1), support = 2 * f, list = [];
  for (let i = 0; i < out; i++) {
    const c = (i + 0.5) * scale, lo = Math.max(0, Math.trunc(c - support + 0.5)), hi = Math.min(inn, Math.trunc(c + support + 0.5));
    const w = new Float64Array(hi - lo); let s = 0;
    for (let k = lo; k < hi; k++) s += w[k - lo] = cubic((k + 0.5 - c) / f);
    for (let k = 0; k < w.length; k++) w[k] /= s;
    list.push([lo, w]);
  }
  return list;
}
const clip = v => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
// Same result as Pillow's bicubic resize. img = { d: Uint8Array, w, h, c: channels }
export function resize(img, W, H) {
  const { d, w, h, c } = img;
  if (w === W && h === H) return img;
  const wx = weights(w, W), wy = weights(h, H), mid = new Uint8ClampedArray(W * h * c), out = new Uint8Array(W * H * c);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { const [lo, k] = wx[x]; for (let q = 0; q < c; q++) { let s = 0; for (let i = 0; i < k.length; i++) s += k[i] * d[(y * w + lo + i) * c + q]; mid[(y * W + x) * c + q] = clip(s); } }
  for (let y = 0; y < H; y++) { const [lo, k] = wy[y]; for (let x = 0; x < W * c; x++) { let s = 0; for (let i = 0; i < k.length; i++) s += k[i] * mid[(lo + i) * W * c + x]; out[y * W * c + x] = clip(s); } }
  return { d: out, w: W, h: H, c };
}
// Pillow rounds the short side to the integer that best keeps the shape.
function fit(w, h, S) {
  const best = (v, key) => Math.max([Math.floor(v), Math.ceil(v)].reduce((a, b) => key(a) <= key(b) ? a : b), 1), r = w / h;
  return w >= h ? [S, best(S / r, n => n ? Math.abs(r - S / n) : 0)] : [best(S * r, n => Math.abs(r - n / S)), S];
}
function thumbnail(img, S) { return img.w <= S && img.h <= S ? img : resize(img, ...fit(img.w, img.h, S)); }
// Python rounds 148.5 to 148 and 149.5 to 150: always to the even number.
const round = v => { const r = Math.round(v); return r - v === 0.5 && r % 2 ? r - 1 : r; };
// Fits the picture in a square. The empty part is grey, or 0 for a one-channel shape.
function square(img, S = SIDE) {
  const { c } = img, s = resize(img, ...(img.w > img.h ? [S, Math.max(1, round(img.h / img.w * S))] : [Math.max(1, round(img.w / img.h * S)), S])), out = new Uint8Array(S * S * c);
  if (c === 3) for (let i = 0; i < S * S; i++) out.set(GREY, i * 3);
  const ox = Math.floor((S - s.w) / 2), oy = Math.floor((S - s.h) / 2);
  for (let y = 0; y < s.h; y++) out.set(s.d.subarray(y * s.w * c, (y + 1) * s.w * c), ((y + oy) * S + ox) * c);
  return { d: out, w: S, h: S, c };
}
function tensor(img) {
  const n = img.w * img.h, t = new Float32Array(n * 3);
  for (let q = 0; q < 3; q++) for (let i = 0; i < n; i++) t[q * n + i] = (img.d[i * 3 + q] / 255 - MEAN[q]) / STD[q];
  return new ort.Tensor("float32", t, [1, 3, img.h, img.w]);
}
export async function decode(source) {
  let blob = source;
  if (typeof source === "string") { const res = await fetch(src(source)); if (!res.ok) throw Object.assign(new Error(`Could not load ${source} (${res.status})`), { missing: res.status === 404 }); blob = await res.blob(); }
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); cx.imageSmoothingQuality = "high"; cx.drawImage(bmp, 0, 0, w, h);
  const px = cx.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < px.length; i += 4) { d[j++] = px[i]; d[j++] = px[i + 1]; d[j++] = px[i + 2]; }
  return thumbnail({ d, w, h, c: 3 }, 448);
}

// Where is the animal? A small trained layer turns the numbers of each square into 16 cells, so the picture has 64 x 64 cells, from 0 (background) to 255 (animal).
export function locate(squares, finder, layers) {
  const S = GRID * CELLS, d = new Uint8Array(S * S), v = new Float32Array(layers.length * WIDTH);
  for (let p = 0; p < GRID * GRID; p++) {
    layers.forEach((l, i) => { const at = (l * GRID * GRID + p) * WIDTH; v.set(squares.subarray(at, at + WIDTH), i * WIDTH); });
    applyLayers(finder, v).forEach((x, c) => d[((p / GRID | 0) * CELLS + (c / CELLS | 0)) * S + p % GRID * CELLS + c % CELLS] = Math.round(255 / (1 + Math.exp(-x))));
  }
  return { d, w: S, h: S, c: 1 };
}
// Keep the main animal: drop blobs smaller than a quarter of the largest one.
function mainBlobs(m, W) {
  const lab = new Int32Array(m.length), size = [0], stack = [];
  for (let i = 0; i < m.length; i++) if (m[i] && !lab[i]) {
    const id = size.length; size.push(0); lab[i] = id; stack.push(i);
    while (stack.length) {
      const p = stack.pop(), x = p % W; size[id]++;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < m.length && m[q] && !lab[q]) { lab[q] = id; stack.push(q); }
    }
  }
  const top = Math.max(...size); return lab.map(l => l && size[l] >= 0.25 * top ? 1 : 0);
}
/** The animal alone on grey, and its shape, both 224 x 224. null when there is no cat or dog. */
export function cutOut(img, cells) {
  const { w: W, h: H } = img, m = mainBlobs(resize(cells, W, H).d.map(v => v > 127 ? 1 : 0), W);
  let x0 = W, x1 = 0, y0 = H, y1 = 0, n = 0;
  for (let i = 0; i < m.length; i++) if (m[i]) { const x = i % W, y = (i / W) | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (n / m.length < 0.02) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8Array(w * h * 3), a = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = (r + y0) * W + c + x0, o = r * w + c; a[o] = m[i] * 255; for (let q = 0; q < 3; q++) d[o * 3 + q] = m[i] ? img.d[i * 3 + q] : GREY[q]; }
  return { photo: square({ d, w, h, c: 3 }), shape: square({ d: a, w, h, c: 1 }) };
}
const isolate = async img => cutOut(img, locate((await look(resize(img, SIDE, SIDE))).squares, finder, config.finder.layers));
function normalise(v) { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, x => x / s); }
// A trained layer. The file holds plain float32 blocks, in this order: linear (out x in), then its bias (out) if it has one,
// then for the two-layer version: first (hidden x in), bias (hidden), second (out x hidden).
export function readHead(buffer, { mlp, bias: own, in: n, hidden, out }) {
  const all = new Float32Array(buffer), sizes = [out * n, own ? out : 0, ...(mlp ? [hidden * n, hidden, out * hidden] : [])], want = sizes.reduce((a, b) => a + b);
  if (all.length !== want) throw new Error(`Model file has ${all.length} numbers, expected ${want}`);
  let at = 0; const [linear, add, first, bias, second] = sizes.map(k => all.subarray(at, at += k)); return { linear, add: own ? add : null, first, bias, second };
}
const times = (m, v) => { // four sums side by side: twice as fast as one
  const n = v.length, o = new Float64Array(m.length / n);
  for (let r = 0, at = 0; r < o.length; r++) { let a = 0, b = 0, c = 0, d = 0; for (let i = 0; i < n; i += 4, at += 4) { a += m[at] * v[i]; b += m[at + 1] * v[i + 1]; c += m[at + 2] * v[i + 2]; d += m[at + 3] * v[i + 3]; } o[r] = a + b + c + d; }
  return o;
};
function applyLayers(h, v) {
  const o = times(h.linear, v); if (h.add) for (let i = 0; i < o.length; i++) o[i] += h.add[i];
  if (h.first) { const e = times(h.second, times(h.first, v).map((x, i) => Math.max(0, x + h.bias[i]))); for (let i = 0; i < o.length; i++) o[i] += e[i]; }
  return o;
}
export const applyHead = (h, v) => normalise(applyLayers(h, v));
export const flip = img => { const d = new Uint8Array(img.d.length); for (let i = 0; i < img.w * img.h; i++) for (let q = 0; q < img.c; q++) d[i * img.c + q] = img.d[(i - i % img.w + img.w - 1 - i % img.w) * img.c + q]; return { ...img, d }; };
/** The numbers that describe the animal: for each kept layer, the whole picture and the average of its squares (all of them, or only those that show the animal). */
export function gather({ global, squares }, shape, { layers, pool }) {
  const P = GRID * GRID, share = new Float64Array(P).fill(1), out = [];
  if (pool === "animal") { share.fill(0); const s = SIDE / GRID; for (let i = 0; i < SIDE * SIDE; i++) share[(i / SIDE / s | 0) * GRID + (i % SIDE / s | 0)] += shape.d[i]; }
  const all = share.reduce((a, b) => a + b, 0) || 1;
  for (const l of layers) {
    const mean = new Float64Array(WIDTH); for (let p = 0; p < P; p++) if (share[p]) { const at = (l * P + p) * WIDTH, k = share[p] / all; for (let i = 0; i < WIDTH; i++) mean[i] += k * squares[at + i]; }
    out.push(...normalise(global.subarray(l * WIDTH, (l + 1) * WIDTH)), ...normalise(mean));
  }
  return normalise(out);
}
async function describe({ photo, shape }) {
  let v = gather(await look(photo), shape, config.describe);
  if (config.describe.mirror) { const m = gather(await look(flip(photo)), flip(shape), config.describe); v = normalise(v.map((x, i) => x + m[i])); }
  return applyHead(head, v);
}

// A 64-bit print of the whole photo, used to spot a photo that was sent before.
const COS = Array.from({ length: 8 }, (_, u) => Float64Array.from({ length: 32 }, (_, x) => Math.cos((2 * x + 1) * u * Math.PI / 64) * (u ? Math.sqrt(2 / 32) : Math.sqrt(1 / 32))));
function grey(img, mirror) {
  const d = new Uint8Array(img.w * img.h);
  for (let i = 0; i < d.length; i++) { const j = mirror ? i - (i % img.w) + img.w - 1 - (i % img.w) : i; d[i] = (img.d[j * 3] * 19595 + img.d[j * 3 + 1] * 38470 + img.d[j * 3 + 2] * 7471 + 32768) >> 16; }
  return { d, w: img.w, h: img.h, c: 1 };
}
export function print(img, mirror = false) {
  const s = resize(grey(img, mirror), 32, 32).d, c = [];
  for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) { let t = 0; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) t += s[y * 32 + x] * COS[u][y] * COS[v][x]; c.push(t); }
  const o = c.slice(1).sort((a, b) => a - b), med = o[31]; return c.map(x => x > med ? "1" : "0").join("");
}
const differs = (a, b) => { let n = 0; for (let i = 0; i < 64; i++) n += a[i] !== b[i]; return n; };
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// ---------- an old photo, cropped, turned or retouched? ----------
// Two photos of the same moment share many small details, in the same places. Photos of another animal do not, even in the same home.
const RING = [[0, -3], [1, -3], [2, -2], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2], [-1, -3]];
const EDGE = 18, STEP = 12, LEVELS = [137, 109, 87, 69, 55, 43], TURNS = 30; // pixels left out at the border, smallest step in brightness, details kept at each size, directions
const draws = n => { let x = 1; return Array.from({ length: n }, () => x = x * 16807 % 2147483647); }; // the same "random" numbers as on the server
const PAIRS = draws(1200), NINE = Uint8Array.from({ length: 65536 }, (_, i) => { let m = (i | i << 16) >>> 0, run = m; for (let k = 0; k < 8; k++) { m >>>= 1; run &= m; } return run ? 1 : 0; });
// 256 questions about a detail: is this point darker than that one? The points lie within 14 pixels. One set for each direction.
const ASK = (() => {
  const d = draws(6000).map(v => v % 11), points = []; for (let i = 0; i < 6000 && points.length < 512; i += 6) { const x = d[i] + d[i + 1] + d[i + 2] - 15, y = d[i + 3] + d[i + 4] + d[i + 5] - 15; if (x * x + y * y <= 196) points.push([x, y]); }
  return Array.from({ length: TURNS }, (_, t) => { const c = Math.cos(t * 2 * Math.PI / TURNS), s = Math.sin(t * 2 * Math.PI / TURNS); return points.map(([x, y]) => [Math.floor(x * c - y * s + .5 + 1e-9), Math.floor(x * s + y * c + .5 + 1e-9)]); });
})();
/** The details of a photo (corners, at six sizes): where they are, and the answers to the 256 questions, one bit each. */
export function details(img, mirror = false) {
  const full = grey(img, mirror), xs = [], ys = [], bits = [];
  for (const [level, most] of LEVELS.entries()) {
    const k = 2 ** (level / 3), w = Math.floor(img.w / k + .5), h = Math.floor(img.h / k + .5); if (Math.min(w, h) < 2 * EDGE + 8) break;
    const g = resize(full, w, h).d, score = new Int32Array(w * h), ring = RING.map(([x, y]) => y * w + x), top = [];
    for (let y = EDGE; y < h - EDGE; y++) for (let x = EDGE; x < w - EDGE; x++) {
      const p = y * w + x, v = g[p]; if (Math.abs(g[p + ring[0]] - v) <= STEP && Math.abs(g[p + ring[8]] - v) <= STEP) continue; // nine points in a row always hold one of these two
      let light = 0, dark = 0, up = 0, down = 0;
      for (let b = 0; b < 16; b++) { const d = g[p + ring[b]] - v; if (d > STEP) { light |= 1 << b; up += d - STEP; } else if (d < -STEP) { dark |= 1 << b; down -= d + STEP; } }
      if (NINE[light] || NINE[dark]) score[p] = Math.max(up, down);
    }
    for (let p = EDGE * w; p < (h - EDGE) * w; p++) { const s = score[p]; if (s && s > score[p - w - 1] && s > score[p - w] && s > score[p - w + 1] && s > score[p - 1] && s >= score[p + 1] && s >= score[p + w - 1] && s >= score[p + w] && s >= score[p + w + 1]) top.push(p); }
    top.sort((a, b) => score[b] - score[a] || a - b); if (top.length > most) top.length = most;
    const W = w + 1, sums = new Int32Array(W * (h + 1)); for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += g[y * w + x]; sums[(y + 1) * W + x + 1] = sums[y * W + x + 1] + row; }
    const soft = (x, y) => sums[(y + 3) * W + x + 3] - sums[(y - 2) * W + x + 3] - sums[(y + 3) * W + x - 2] + sums[(y - 2) * W + x - 2]; // a point is the sum of 5 x 5 pixels
    for (const p of top) {
      const x = p % w, y = (p - x) / w; let mx = 0, my = 0;
      for (let j = -15; j <= 15; j++) for (let i = -15; i <= 15; i++) if (i * i + j * j <= 225) { const v = g[p + j * w + i]; mx += v * i; my += v * j; }
      const ask = ASK[(Math.floor(Math.atan2(my, mx) * TURNS / 2 / Math.PI + .5) + TURNS) % TURNS], word = new Int32Array(8);
      for (let q = 0; q < 256; q++) { const a = ask[2 * q], b = ask[2 * q + 1]; if (soft(x + a[0], y + a[1]) < soft(x + b[0], y + b[1])) word[q >> 5] |= 1 << (q & 31); }
      xs.push((x + .5) * img.w / w - .5); ys.push((y + .5) * img.h / h - .5); bits.push(...word);
    }
  }
  return { x: xs, y: ys, bits: Int32Array.from(bits) };
}
const ones = v => { v -= v >>> 1 & 0x55555555; v = (v & 0x33333333) + (v >>> 2 & 0x33333333); return Math.imul(v + (v >>> 4) & 0x0f0f0f0f, 0x01010101) >>> 24; };
/** How many details of photo a fall in place on photo b with one single move (shift, turn, size)? Many, only when both show the same scene at the same moment. */
export function inPlace(a, b) {
  const A = a.x.length, B = b.x.length; if (Math.min(A, B) < 8) return 0;
  const near = new Int32Array(A).fill(999), to = new Int32Array(A), least = new Int32Array(B).fill(999), back = new Int32Array(B);
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { let far = 0; for (let q = 0; q < 8; q++) far += ones(a.bits[i * 8 + q] ^ b.bits[j * 8 + q]); if (far < near[i]) { near[i] = far; to[i] = j; } if (far < least[j]) { least[j] = far; back[j] = i; } }
  const m = []; for (let i = 0; i < A; i++) if (back[to[i]] === i && near[i] <= 64) m.push([a.x[i], a.y[i], b.x[to[i]], b.y[to[i]]]);
  const n = m.length; if (n < 6) return 0;
  // A move turns the point p into z (p - from) + onto, where z = (c, s) holds the size and the turn.
  const inside = (c, s, fx, fy, tx, ty) => m.filter(([x, y, u, v]) => { const dx = c * (x - fx) - s * (y - fy) + tx - u, dy = s * (x - fx) + c * (y - fy) + ty - v; return dx * dx + dy * dy <= 16; });
  let best = [];
  for (let k = 0; k < PAIRS.length; k += 2) {
    const p = m[PAIRS[k] % n], q = m[PAIRS[k + 1] % n], dx = q[0] - p[0], dy = q[1] - p[1], d = dx * dx + dy * dy; if (d < 100) continue;
    const u = q[2] - p[2], v = q[3] - p[3], c = (u * dx + v * dy) / d, s = (v * dx - u * dy) / d, size = c * c + s * s; if (size <= 1 / 9 || size >= 9) continue;
    const fit = inside(c, s, ...p); if (fit.length > best.length) best = fit;
  }
  if (!best.length) return 0;
  const mid = [0, 1, 2, 3].map(q => best.reduce((t, r) => t + r[q], 0) / best.length); let c = 0, s = 0, d = 0;
  for (const r of best) { const [x, y, u, v] = r.map((w, q) => w - mid[q]); c += u * x + v * y; s += v * x - u * y; d += x * x + y * y; }
  return d ? Math.max(best.length, inside(c / d, s / d, ...mid).length) : best.length;
}

const breathe = () => new Promise(r => setTimeout(r)); // lets the page answer a click between two calculations
const known = new Map(), scenes = new Map(), pending = new Map(); // photo address -> { print, vector }
// The sample photos on file were described in advance with this same model, so the first answer comes sooner. After a model change the file is ignored.
async function recall() {
  try {
    const f = await (await fetch(`models/samples.json?v=${config.version}`)).json(); if (f.version !== config.version) return;
    for (const [url, { print, vector }] of Object.entries(f.photos)) if (!known.has(url)) known.set(url, { print, vector: vector && new Float32Array(Uint8Array.from(atob(vector), c => c.charCodeAt(0)).buffer) });
  } catch { /* without this file, each photo is described when it is needed */ }
}
async function scene(url) { if (!scenes.has(url)) scenes.set(url, details(await decode(url))); return scenes.get(url); }
/** Describes photos in a form that can be saved as models/samples.json. */
export async function samples(urls) {
  await prepare(); const photos = {}; known.clear(); for (const url of urls) { const { print, vector } = await study(url); photos[url] = { print, vector: vector && btoa(String.fromCharCode(...new Uint8Array(vector.buffer))) }; } return { version: config.version, photos };
}
function study(url) {
  if (known.has(url)) return known.get(url);
  if (!pending.has(url)) pending.set(url, (async () => { const img = await decode(url), cut = await isolate(img), o = { print: print(img), vector: cut && await describe(cut) }; known.set(url, o); return o; })().finally(() => pending.delete(url)));
  return pending.get(url);
}
/** Prepares the photos on file in the background, so the answer comes faster: those of this animal, then those of the others. Stops when keepGoing() is false. */
export async function warm(own, others, keepGoing = () => true) {
  await prepare(); const jobs = [...[...own, ...others].map(u => () => study(u)), ...(config.sceneMin ? own.map(u => () => scene(u)) : [])];
  for (const job of jobs) { if (!keepGoing()) return; try { await job(); } catch (e) { if (!e.missing) throw e; } await new Promise(r => setTimeout(r, 50)); }
}
export async function describePhoto(source) { await prepare(); const cut = await isolate(await decode(source)); return cut && describe(cut); }

// The second question can only hold money back. margin comes from the tuning rescuers: the photo is held when it looks clearly more like the other animal.
export const heldBack = (own, other, margin) => margin != null && own - other < margin;

/** listing: the first photos on file. recent: photos accepted since then. used: every photo already sent, for any animal.
 *  others: [{ name, listing }], the other animals of the same species with the same rescuer.
 *  A recent photo can show that the animal is the same. It never counts against the other animals: only the listing does.
 *  Otherwise one wrong photo, accepted once, would open the door to the next ones. */
export async function verifyPhoto(source, { listing, recent = [], used, others = [] }, onStep = () => {}) {
  await settings(); prepare().catch(() => {}); // the model comes while the first question is answered
  onStep("reused"); const img = await decode(source), mine = [print(img), print(img, true)];
  for (const url of new Set([...listing, ...recent, ...used])) {
    let other;
    try { other = known.get(url)?.print ?? print(await decode(url)); } catch (e) { if (e.missing) continue; throw e; } // a copy of the site without its sample photos still works; any other failure stops the check
    if (mine.some(p => differs(p, other) <= config.reusedMaxBits)) return { result: "reused", match: url };
  }
  await prepare(p => onStep("load", p)); onStep("animal"); const cut = await isolate(img); if (!cut) return { result: "no_animal" };
  onStep("same"); const v = await describe(cut), found = [];
  for (const url of [...listing, ...recent]) { const o = await study(url); if (o.vector) found.push([dot(v, o.vector), url]); }
  if (!found.length) return { result: "review", score: null, match: listing[0] };
  const [score, match] = found.reduce((a, b) => b[0] > a[0] ? b : a);
  if (score < config.review) return { result: "different", score, match };
  // A photo taken at the same moment as one on file is not a new one, even after a crop, a turn or a filter. A person compares the two.
  if (config.sceneMin) {
    onStep("moment"); const sides = [details(img), details(img, true)];
    for (const url of [...listing, ...recent]) { let old; await breathe(); try { old = await scene(url); } catch (e) { if (e.missing) continue; throw e; } const points = Math.max(...sides.map(s => inPlace(s, old))); if (points >= config.sceneMin) return { result: "review", score, match: url, scene: points }; }
  }
  if (score < config.accept) return { result: "review", score, match };
  let rival = null; onStep("others");
  for (const { name, listing: photos } of others) for (const photo of photos) { const o = await study(photo), s = o.vector ? dot(v, o.vector) : -1; if (!rival || s > rival.score) rival = { name, photo, score: s }; }
  const first = Math.max(-1, ...found.filter(([, url]) => listing.includes(url)).map(([s]) => s));
  return rival && heldBack(first, rival.score, config.margin) ? { result: "review", score, match, rival } : { result: "accepted", score, match };
}
