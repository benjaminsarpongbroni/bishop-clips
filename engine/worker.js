// Runs in the background: speech to text (Whisper base.en) and face finding (YuNet). Nothing leaves the computer.
import * as ort from "../lib/ort.wasm.min.mjs";
const base = new URL("..", import.meta.url).href;
ort.env.wasm.wasmPaths = base + "lib/";
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)) : 1;
ort.env.logLevel = "error";
const MODELS = { best: { ears: 6, words: 8, size: 255431146, L: 12, D: 768 }, quick: { ears: 2, words: 3, size: 80387344, L: 6, D: 512 } };
const SOT = 50257, NOTIME = 50362, NOSPEECH = 50361, EOT = 50256, CTX = 448;
let enc, dec, faces, toks, mel, M, loaded = "", got = 0;

async function fetchModel(name) {
  const cache = await caches.open("bishop-models-1").catch(() => null), bufs = [];
  for (let i = 0; i < M[name]; i++) {
    const url = `${base}models/${loaded}/${name}.${String(i).padStart(2, "0")}`;
    let r = await cache?.match(url);
    if (!r) {
      const net = await fetch(url); if (!net.ok) throw Error("The speech model could not be downloaded. Check your connection, then try again.");
      const rd = net.body.getReader(), ch = [];
      for (;;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); got += value.length; postMessage({ type: "load", f: Math.min(1, got / M.size) }); }
      r = new Response(new Blob(ch)); await cache?.put(url, r.clone()).catch(() => {});
    }
    bufs.push(new Uint8Array(await r.arrayBuffer()));
  }
  const out = new Uint8Array(bufs.reduce((n, b) => n + b.length, 0)); let o = 0;
  for (const b of bufs) { out.set(b, o); o += b.length; }
  return out;
}
const opt = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
async function loadSpeech(which) {
  if (loaded === which && dec) return;
  await enc?.release(); await dec?.release(); enc = dec = null; loaded = which; M = MODELS[which]; got = 0;
  enc = await ort.InferenceSession.create(await fetchModel("ears"), opt);
  dec = await ort.InferenceSession.create(await fetchModel("words"), opt);
  const raw = await (await fetch(base + "models/tokens.json")).json();
  toks = raw.map(b => b ? Uint8Array.from(atob(b), c => c.charCodeAt(0)) : new Uint8Array());
  mel = new Float32Array(await (await fetch(base + "models/mel.bin")).arrayBuffer());
}

// ---- sound to log-mel picture ----
const N = 400, HANN = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), C = new Float32Array(N), S = new Float32Array(N);
for (let i = 0; i < N; i++) { C[i] = Math.cos(2 * Math.PI * i / N); S[i] = Math.sin(2 * Math.PI * i / N); }
function fft(x, n, st, off, out) {          // real in, complex out; splits by two until 25 points
  if (n & 1) { const k = N / n; for (let f = 0; f < n; f++) { let a = 0, b = 0; for (let t = 0; t < n; t++) { const j = k * f * t % N, v = x[off + t * st]; a += v * C[j]; b -= v * S[j]; } out[2 * f] = a; out[2 * f + 1] = b; } return; }
  const h = n / 2, e = new Float32Array(n), o = new Float32Array(n), k = N / n;
  fft(x, h, st * 2, off, e); fft(x, h, st * 2, off + st, o);
  for (let f = 0; f < h; f++) { const c = C[f * k], s = -S[f * k], a = o[2 * f] * c - o[2 * f + 1] * s, b = o[2 * f] * s + o[2 * f + 1] * c; out[2 * f] = e[2 * f] + a; out[2 * f + 1] = e[2 * f + 1] + b; out[2 * (f + h)] = e[2 * f] - a; out[2 * (f + h) + 1] = e[2 * f + 1] - b; }
}
function melOf(pcm) {
  const T = 3000, out = new Float32Array(80 * T), x = new Float32Array(480000 + N), w = new Float32Array(N), sp = new Float32Array(N * 2), pw = new Float32Array(201);
  for (let i = 0; i < pcm.length; i++) x[i + 200] = pcm[i] / 32768;
  for (let i = 0; i < 200; i++) x[i] = x[400 - i];
  let max = -1e9;
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < N; i++) w[i] = x[t * 160 + i] * HANN[i];
    fft(w, N, 1, 0, sp);
    for (let i = 0; i < 201; i++) pw[i] = sp[2 * i] ** 2 + sp[2 * i + 1] ** 2;
    for (let m = 0; m < 80; m++) { let v = 0; for (let i = 0; i < 201; i++) v += mel[m * 201 + i] * pw[i]; v = Math.log10(Math.max(v, 1e-10)); out[m * T + t] = v; if (v > max) max = v; }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], max - 8) + 4) / 4;
  return out;
}

// ---- one stretch of up to 28 seconds ----
async function decode(pcm) {
  const e = await enc.run({ [enc.inputNames[0]]: new ort.Tensor("float32", melOf(pcm), [1, 80, 3000]) });
  let sk = new ort.Tensor("float32", new Float32Array(M.L * CTX * M.D), [M.L, 1, CTX, M.D]), sv = new ort.Tensor("float32", new Float32Array(M.L * CTX * M.D), [M.L, 1, CTX, M.D]);
  const out = [], rows = [], max = Math.min(220, 12 + Math.ceil(pcm.length / 16000 * 8)); let feed = [SOT, NOTIME], pos = 0, lp = 0, quiet = 0;
  for (;;) {
    const r = await dec.run({ tokens: new ort.Tensor("int64", BigInt64Array.from(feed, BigInt), [1, feed.length]), in_n_layer_self_k_cache: sk, in_n_layer_self_v_cache: sv, n_layer_cross_k: e.n_layer_cross_k, n_layer_cross_v: e.n_layer_cross_v, offset: new ort.Tensor("int64", BigInt64Array.from([BigInt(pos)]), [1]) });
    sk = r.out_n_layer_self_k_cache; sv = r.out_n_layer_self_v_cache; pos += feed.length;
    const V = r.logits.dims[2], all = r.logits.data, lg = all.subarray((feed.length - 1) * V, feed.length * V);
    if (!out.length) { let m = -1e9, s = 0; for (let i = 0; i < V; i++) if (all[i] > m) m = all[i]; for (let i = 0; i < V; i++) s += Math.exp(all[i] - m); quiet = Math.exp(all[NOSPEECH] - m) / s; }
    const [, H, , A] = r.align.dims, a = r.align.data, row = []; for (let h = 0; h < H; h++) { const at = (h * feed.length + feed.length - 1) * A; row.push(a.slice(at, at + A)); } rows.push(row);
    let best = EOT, m = -1e9; for (let i = 0; i <= EOT; i++) if (lg[i] > m && !(out.length === 0 && (i === EOT || i === 220))) { m = lg[i]; best = i; }
    let s = 0; for (let i = 0; i < V; i++) s += Math.exp(lg[i] - m); lp -= Math.log(s);
    if (best === EOT || out.length >= max) break;
    out.push(best); feed = [best];
    // stuck in a loop: the same few words again and again
    let loop = 0; for (let n = 1; n <= 12 && !loop; n++) { let k = 1; while (k * n + n <= out.length && out.slice(-n).every((t, i) => t === out[out.length - (k + 1) * n + i])) k++; if (k >= (n < 3 ? 8 : 4)) loop = n * (k - 1); }
    if (loop) { out.length -= loop; rows.length = out.length + 1; break; }
  }
  if (!out.length || quiet > .6 && lp / (out.length + 1) < -1 || lp / (out.length + 1) < -1.6) return [];
  return align(out, rows, Math.min(1500, Math.ceil(pcm.length / 320)));
}
// When each word was said, from where the model was "looking" as it wrote it.
function align(ids, rows, F) {
  const R = ids.length + 1, H = rows[0].length, M = new Float32Array(R * F), q = new Float32Array(7);
  for (let h = 0; h < H; h++) {
    const f = new Float32Array(R * F);
    for (let r = 0; r < R; r++) for (let t = 0; t < F; t++) { for (let k = -3; k <= 3; k++) q[k + 3] = rows[r][h][Math.min(F - 1, Math.abs(t + k))]; f[r * F + t] = q.slice().sort()[3]; }
    for (let t = 0; t < F; t++) { let n = 0; for (let r = 0; r < R; r++) n += f[r * F + t] ** 2; n = Math.sqrt(n) || 1; for (let r = 0; r < R; r++) M[r * F + t] += f[r * F + t] / n / H; }
  }
  const cost = new Float32Array((R + 1) * (F + 1)).fill(Infinity), tr = new Uint8Array((R + 1) * (F + 1)), W = F + 1; cost[0] = 0;
  for (let t = 1; t <= F; t++) for (let r = 1; r <= R; r++) { const a = cost[(r - 1) * W + t - 1], b = cost[(r - 1) * W + t], c = cost[r * W + t - 1]; let v = c, k = 2; if (a < b && a < c) { v = a; k = 0; } else if (b < a && b < c) { v = b; k = 1; } cost[r * W + t] = v - M[(r - 1) * F + t - 1]; tr[r * W + t] = k; }
  const at = new Float32Array(R).fill(0); let r = R, t = F; while (r > 0 && t > 0) { at[r - 1] = (t - 1) / 50; const k = tr[r * W + t]; if (k === 0) { r--; t--; } else if (k === 1) r--; else t--; }
  const words = [], td = new TextDecoder(); let i = 0;
  while (i < ids.length) {
    let j = i + 1; while (j < ids.length && toks[ids[j]][0] !== 32) j++;
    const len = toks.length && ids.slice(i, j).reduce((n, x) => n + toks[x].length, 0), b = new Uint8Array(len); let o = 0; for (let k = i; k < j; k++) { b.set(toks[ids[k]], o); o += toks[ids[k]].length; }
    const w = td.decode(b).trim(); if (w) words.push({ w, s: at[i], e: Math.max(at[j], at[i] + .06) }); i = j;
  }
  for (const w of words) if (w.e - w.s > 1.6) w.e = w.s + Math.min(1.6, .25 + w.w.length * .09);   // a pause is not part of the word
  return words;
}
// Split at the quietest point between 18 and 28 seconds; skip silence.
function* pieces(pcm) {
  const S = 1600, n = Math.floor(pcm.length / S), db = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 1; for (let k = i * S; k < (i + 1) * S; k += 2) s += pcm[k] ** 2; db[i] = 10 * Math.log10(s / (S / 2)); }
  const sorted = db.slice().sort(), floor = Math.min(sorted[n * .1 | 0] + 8, sorted[n * .95 | 0] - 18);
  let a = 0;
  while (a < n) {
    while (a < n && db[a] < floor) a++; if (a >= n) return; a = Math.max(0, a - 2);
    let b = Math.min(n, a + 280);
    if (b < n) { let best = 1e9, at = b; for (let i = a + 180; i < b; i++) { const v = (db[i - 1] || 0) + db[i] * 2 + (db[i + 1] || 0); if (v < best) { best = v; at = i; } } b = at; }
    yield [a * S, Math.min(pcm.length, b * S)]; a = b;
  }
}

// ---- faces ----
async function detect(rgba, w, h) {
  faces ||= await ort.InferenceSession.create(base + "models/faces.onnx", opt);
  const P = 640 * 640, x = new Float32Array(3 * P); for (let i = 0; i < P; i++) { x[i] = rgba[i * 4 + 2]; x[P + i] = rgba[i * 4 + 1]; x[2 * P + i] = rgba[i * 4]; }
  const r = await faces.run({ input: new ort.Tensor("float32", x, [1, 3, 640, 640]) }), out = [];
  for (const s of [8, 16, 32]) {
    const c = r["cls_" + s].data, o = r["obj_" + s].data, b = r["bbox_" + s].data, k = r["kps_" + s].data, W = 640 / s;
    for (let i = 0; i < c.length; i++) { const sc = Math.sqrt(Math.max(0, Math.min(1, c[i])) * Math.max(0, Math.min(1, o[i]))); if (sc < .7) continue; const X = i % W, Y = i / W | 0, fw = Math.exp(b[i * 4 + 2]) * s, fh = Math.exp(b[i * 4 + 3]) * s; out.push({ sc, cx: (X + b[i * 4]) * s, cy: (Y + b[i * 4 + 1]) * s, w: fw, h: fh, k: Array.from({ length: 10 }, (_, j) => (k[i * 10 + j] + (j & 1 ? Y : X)) * s) }); }
  }
  out.sort((a, b) => b.sc - a.sc); const keep = [];
  for (const f of out) if (f.cx < w && f.cy < h && keep.every(g => { const ix = Math.min(f.cx + f.w / 2, g.cx + g.w / 2) - Math.max(f.cx - f.w / 2, g.cx - g.w / 2), iy = Math.min(f.cy + f.h / 2, g.cy + g.h / 2) - Math.max(f.cy - f.h / 2, g.cy - g.h / 2), i = Math.max(0, ix) * Math.max(0, iy); return i / (f.w * f.h + g.w * g.h - i) < .3; })) keep.push(f);
  return keep;
}
let q = Promise.resolve();
onmessage = ({ data: m }) => q = q.then(async () => {
  try {
    if (m.type === "listen") {
      await loadSpeech(MODELS[m.model] ? m.model : "best"); postMessage({ type: "ready", threads: ort.env.wasm.numThreads });
      const all = []; for (const [a, b] of pieces(m.pcm)) { for (const w of await decode(m.pcm.subarray(a, b))) all.push({ w: w.w, s: +(w.s + a / 16000).toFixed(2), e: +(w.e + a / 16000).toFixed(2) }); postMessage({ type: "heard", f: b / m.pcm.length, last: all.slice(-9).map(w => w.w).join(" ") }); }
      postMessage({ type: "words", id: m.id, words: all });
    } else postMessage({ type: "faces", id: m.id, faces: await detect(m.rgba, m.w, m.h) });
  } catch (e) { postMessage({ type: "error", id: m.id, error: String(e.message || e) }); }
});
