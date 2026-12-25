// Follows whoever is talking, so a wide video works as a tall one.
import { sink, steps } from "./media.js";
const RATE = 5;
const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
function patch(g, cx, cy, w, h) {
  const out = new Float32Array(384), x0 = cx - w / 2, y0 = cy - h / 2;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 24; i++) { const x = Math.max(0, Math.min(638, x0 + (i + .5) * w / 24)), y = Math.max(0, Math.min(638, y0 + (j + .5) * h / 16)), a = x | 0, b = y | 0, u = x - a, v = y - b, k = b * 640 + a; out[j * 24 + i] = (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + 640] * (1 - u) + g[k + 641] * u) * v; }
  return out;
}
const diff = (a, b) => { let s = 0; for (let i = 0; i < 384; i++) s += Math.abs(a[i] - b[i]); return s / 384; };
export async function analyse(vid, start, dur, detect, near = false) {
  const k = 640 / Math.max(vid.width, vid.height), w = Math.round(vid.width * k), h = Math.round(vid.height * k), cv = new OffscreenCanvas(640, 640), cx = cv.getContext("2d", { willReadFrequently: true });
  const tracks = [], cuts = [0]; let prev = null, n = 0;
  for await (const f of sink(vid, h).canvasesAtTimestamps(steps(start, start + dur, RATE))) {
    const i = n++; if (!f) continue; cx.drawImage(f.canvas, 0, 0, w, h); const px = cx.getImageData(0, 0, 640, 640).data, g = new Float32Array(409600), hist = new Float32Array(64);
    for (let p = 0; p < 409600; p++) { const r = px[p * 4], q = px[p * 4 + 1], b = px[p * 4 + 2]; g[p] = .299 * r + .587 * q + .114 * b; if (p % 640 < w && p < h * 640) hist[(r >> 6) * 16 + (q >> 6) * 4 + (b >> 6)]++; }
    if (prev) { let bc = 0; for (let j = 0; j < 64; j++) bc += Math.sqrt(hist[j] * prev[j]); if (Math.sqrt(Math.max(0, 1 - bc / (w * h))) > .36) cuts.push(i); } prev = hist;
    const used = new Set();
    for (const c of (await detect(px, w, h)).sort((a, b) => b.w * b.h - a.w * a.h)) {
      if (c.h < h * .05) continue; let best = null, bd = 1e9;
      tracks.forEach((t, j) => { const l = t.i.at(-1); if (used.has(j) || i - l > RATE * 1.5 || l < cuts.at(-1)) return; const d = Math.hypot(c.cx - t.cx.at(-1) * w, c.cy - t.cy.at(-1) * h); if (d < c.w * .9 && d < bd) { bd = d; best = j; } });
      if (best === null) best = tracks.push({ i: [], cx: [], cy: [], fh: [], act: [] }) - 1; used.add(best); const t = tracks[best];
      const m = patch(g, (c.k[6] + c.k[8]) / 2, (c.k[7] + c.k[9]) / 2 + c.h * .04, c.w * .5, c.h * .28), e = patch(g, (c.k[0] + c.k[2]) / 2, (c.k[1] + c.k[3]) / 2, c.w * .7, c.h * .2);
      t.act.push(t.m ? Math.max(0, diff(m, t.m) - .7 * diff(e, t.e)) : 0); t.m = m; t.e = e; t.i.push(i); t.cx.push(c.cx / w); t.cy.push(c.cy / h); t.fh.push(c.h / h);
    }
  }
  const big = near ? .55 * Math.max(0, ...tracks.filter(t => t.i.length >= 5).map(t => med(t.fh))) : 0;   // in an interview, ignore people walking past behind
  const score = tracks.map(t => { const s = new Float32Array(n); if (t.i.length < 3 || med(t.fh) < big) return s; const a = new Float32Array(n), seen = new Uint8Array(n), size = Math.sqrt(t.fh.reduce((x, y) => x + y, 0) / t.fh.length); t.i.forEach((i, j) => { a[i] = t.act[j]; seen[i] = 1; }); for (let i = 0; i < n; i++) { let v = 0, c = 0, near = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { v += a[j]; c += seen[j]; if (Math.abs(j - i) < 3) near += seen[j]; } s[i] = near ? (v / Math.max(c, 1) + .6) * size : 0; } return s; });
  const shots = [], bounds = [...new Set(cuts), n];
  for (let z = 0; z + 1 < bounds.length; z++) {
    const a = bounds[z], b = bounds[z + 1]; let cur = null, since = 0, begin = a; if (b <= a) continue;
    for (let i = a; i < b; i++) {
      let top = null, m = 0; score.forEach((s, j) => { if (s[i] > m) { m = s[i]; top = j; } });
      if (cur === null && top !== null) { if (i - a > RATE) { shots.push([begin, i, null]); begin = i; } cur = top; }
      else if (cur !== null && top !== null && top !== cur) { since = score[top][i] > 1.3 * score[cur][i] ? since + 1 : 0; if (since >= RATE * .8 && i - begin >= RATE * 1.5 || score[cur][i] === 0 && since >= 3) { shots.push([begin, i - since + 1, cur]); cur = top; begin = i - since + 1; since = 0; } } else since = 0;
    }
    shots.push([begin, b, cur]);
  }
  return { n, tracks, shots: shots.filter(s => s[1] > s[0]).map(([a, b, t]) => ({ a: a / RATE, b: b / RATE, t })) };
}
export function camera(an, fps, total) {
  const out = Array(total).fill(null);
  an.shots.forEach((s, si) => { if (s.t === null) return; const a = Math.round(s.a * fps), b = si === an.shots.length - 1 ? total : Math.min(total, Math.round(s.b * fps)), t = an.tracks[s.t], fh = med(t.fh);
    const path = (key, hold) => { let j = 0; const v = []; for (let i = a; i < b; i++) { const x = i / fps * RATE; while (j < t.i.length - 1 && t.i[j + 1] <= x) j++; const k = Math.min(j + 1, t.i.length - 1), u = k === j ? 0 : Math.max(0, Math.min(1, (x - t.i[j]) / (t.i[k] - t.i[j]))); v.push(t[key][j] * (1 - u) + t[key][k] * u); }
      const so = [...v].sort((x, y) => x - y); if (so[so.length * .95 | 0] - so[so.length * .05 | 0] < hold) return v.fill(med(v)); const r = Math.round(fps * .7); let p = v; for (let pass = 0; pass < 2; pass++) { const c = [0]; for (const x of p) c.push(c.at(-1) + x); const L = p.length; p = p.map((_, i) => { const l = Math.min(r, i, L - 1 - i); return (c[i + l + 1] - c[i - l]) / (2 * l + 1); }); } return p; };
    const X = path("cx", .035), Y = path("cy", .05); for (let i = a; i < b; i++) out[i] = [X[i - a], Y[i - a], fh]; });
  return out;
}
// Keep to the person on the left or right, whoever is talking.
export function side(an, who) {
  const two = twoPeople(an); if (!two) return an; const x = two[who === "L" ? 0 : 1][0], o = two[who === "L" ? 1 : 0][0], t = { i: [], cx: [], cy: [], fh: [] };
  const pts = an.tracks.flatMap(k => Math.abs(med(k.cx) - x) < Math.abs(med(k.cx) - o) && Math.abs(med(k.cx) - x) < .15 ? k.i.map((i, j) => [i, k.cx[j], k.cy[j], k.fh[j]]) : []).sort((a, b) => a[0] - b[0]);
  for (const p of pts) if (p[0] !== t.i.at(-1)) { t.i.push(p[0]); t.cx.push(p[1]); t.cy.push(p[2]); t.fh.push(p[3]); }
  return t.i.length ? { ...an, tracks: [t], shots: [{ a: 0, b: an.n / RATE, t: 0 }] } : an;
}
export function twoPeople(an) {
  const ts = an.tracks.filter(t => t.i.length >= 6).sort((a, b) => b.i.length - a.i.length);
  for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) if (Math.abs(med(ts[i].cx) - med(ts[j].cx)) > .12) return [ts[i], ts[j]].map(t => [med(t.cx), med(t.cy), med(t.fh)]).sort((a, b) => a[0] - b[0]);
  return null;
}
