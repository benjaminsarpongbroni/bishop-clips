// Draws the captions, headline and chat.
import { W, H } from "./media.js";
export const STYLES = {
  block: { name: "Block", f: "800 {}px CapMont", size: 82, words: 4, chars: 24, stroke: 0, lh: 1.2 }, pop: { name: "Pop", f: "900 {}px CapMont", size: 92, up: 1, words: 4, chars: 20, stroke: 22, lh: 1.18 },
  loud: { name: "Loud", f: "400 {}px CapAnton", size: 156, up: 1, words: 2, chars: 13, stroke: 18, lh: 1.14 }, calm: { name: "Calm", f: "700 {}px CapMont", size: 70, words: 6, chars: 34, stroke: 0, lh: 1.25 } };
let ready; export const fonts = () => ready ||= Promise.all([new FontFace("CapMont", "url(fonts/Montserrat.ttf)", { weight: "100 900" }), new FontFace("CapAnton", "url(fonts/Anton.ttf)")].map(async f => document.fonts.add(await f.load())));
export const inkOn = c => { const n = parseInt(c.slice(1), 16); return .299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255) > 140 ? "#000" : "#fff"; };
const font = (st, s) => st.f.replace("{}", s);
export function chunks(words, style) {
  const st = STYLES[style], out = []; let cur = [];
  words.forEach((w, i) => { cur.push(w); const n = words[i + 1], len = cur.reduce((a, x) => a + x.w.length + 1, 0); if (!n || cur.length >= st.words || len + n.w.length > st.chars || n.s - w.e > .45 || /[.!?]["”]?$/.test(w.w)) { out.push(cur); cur = []; } });
  return out.map((c, k) => ({ s: c[0].s, e: Math.max(c.at(-1).s + .08, Math.min(c.at(-1).e + .35, out[k + 1]?.[0].s ?? 1e9)), words: c }));
}
function drawWords(words, active, style, accent) {
  const st = STYLES[style], cv = new OffscreenCanvas(W, 640), c = cv.getContext("2d"); let size = st.size, lines, sp;
  const tx = words.map(w => { let t = w.w.replace(/^["“”]+|["“”]+$/g, ""); if (style !== "calm") t = t.replace(/[.,;:]+$/, ""); return st.up ? t.toUpperCase() : t; });
  for (; ; size -= 6) { c.font = font(st, size); sp = c.measureText(" ").width * (style === "block" ? 1.5 : 1.15); const it = tx.map((t, i) => ({ i, t, w: c.measureText(t).width })), tot = a => a.reduce((n, x) => n + x.w, 0) + sp * (a.length - 1);
    if (tot(it) <= 900 || it.length < 2) lines = [it]; else { let k = 1, best = 1e9; for (let j = 1; j < it.length; j++) { const m = Math.max(tot(it.slice(0, j)), tot(it.slice(j))); if (m < best) { best = m; k = j; } } lines = [it.slice(0, k), it.slice(k)]; }
    if (Math.max(...lines.map(tot)) <= 940 || size < 40) { lines = lines.map(l => ({ l, w: tot(l) })); break; } }
  const lh = size * st.lh; c.textBaseline = "middle"; c.lineJoin = "round"; const spots = []; lines.forEach(({ l, w }, r) => { let x = (W - w) / 2; const y = 320 + (r - (lines.length - 1) / 2) * lh; for (const o of l) { spots.push({ ...o, x, y }); x += o.w + sp; } });
  if (st.stroke) { c.strokeStyle = "#000"; c.lineWidth = st.stroke; for (const o of spots) { c.strokeText(o.t, o.x, o.y + 5); } }
  for (const o of spots) { const on = o.i === active; c.shadowColor = "transparent";
    if (style === "block") { c.fillStyle = on ? accent : "#000"; const p = 15; if (on || true) { c.beginPath(); c.rect(o.x - p, o.y - lh * .5, o.w + p * 2, lh); c.fill(); } c.fillStyle = on ? inkOn(accent) : "#fff"; }
    else if (style === "calm") { c.shadowColor = "rgba(0,0,0,.9)"; c.shadowBlur = 22; c.shadowOffsetY = 3; c.fillStyle = o.i <= active ? "#fff" : "rgba(255,255,255,.6)"; c.fillText(o.t, o.x, o.y); }
    else c.fillStyle = on ? accent : "#fff";
    c.fillText(o.t, o.x, o.y + (style === "block" ? size * .03 : 0)); }
  return cv;
}
export class Captions {
  constructor(words, style, accent, cy) { Object.assign(this, { list: chunks(words, style), style, accent, cy, k: 0, key: "", cv: null }); }
  draw(ctx, t) {
    while (this.k < this.list.length && t >= this.list[this.k].e) this.k++; const c = this.list[this.k]; if (!c || t < c.s) return;
    let a = 0; c.words.forEach((w, i) => { if (t >= w.s - .03) a = i; }); const key = this.k + ":" + a; if (key !== this.key) { this.key = key; this.cv = drawWords(c.words, a, this.style, this.accent); }
    const g = t - c.s, s = this.style === "calm" ? 1 : g < .034 ? .86 : g < .067 ? .96 : g < .1 ? 1.05 : 1; ctx.drawImage(this.cv, W / 2 - W * s / 2, this.cy - 320 * s, W * s, 640 * s);
  }
}
const wrap = (c, t, w) => { const l = [""]; for (const x of t.split(/\s+/)) { const y = (l.at(-1) + " " + x).trim(); if (c.measureText(y).width <= w || !l.at(-1)) l[l.length - 1] = y; else l.push(x); } return l; };
export function headline(text) {
  text = text.trim(); if (!text) return null; const cv = new OffscreenCanvas(W, 420), c = cv.getContext("2d"); let size = 64, l; for (; ; size -= 4) { c.font = `800 ${size}px CapMont`; l = wrap(c, text, 800); if (l.length <= 3 || size <= 40) break; }
  const lh = size * 1.44; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#fff"; l.forEach((t, i) => { const w = c.measureText(t).width; c.fillRect((W - w) / 2 - 28, i * lh, w + 56, lh + 1); }); c.fillStyle = "#000"; l.forEach((t, i) => c.fillText(t, W / 2, i * lh + lh / 2 + 3)); return cv;
}
export function handle(text) { text = (text || "").trim().slice(0, 40); if (!text) return null; const cv = new OffscreenCanvas(W, 64), c = cv.getContext("2d"); c.font = "700 34px CapMont"; c.textAlign = "center"; c.textBaseline = "middle"; c.shadowColor = "rgba(0,0,0,.75)"; c.shadowBlur = 12; c.fillStyle = "rgba(255,255,255,.88)"; c.fillText(text, W / 2, 32); return cv; }
export function chatPanel(ms, card) {
  const cv = new OffscreenCanvas(W, 460), c = cv.getContext("2d"), f = "600 38px CapMont", b = "800 38px CapMont"; c.font = f; let rows = [];
  for (const m of ms) { const u = m.u.slice(0, 20), t = m.m.slice(0, 160).trim(); if (!t) continue; if (card) { rows.push([u, ""]); for (const l of wrap(c, t, 690).slice(0, 4)) rows.push(["", l]); } else { c.font = b; const uw = c.measureText(u + "  ").width; c.font = f; const l = wrap(c, t, 700 - uw); rows.push([u, l[0]]); if (l.length > 1) for (const x of wrap(c, t.slice(l[0].length).trim(), 700).slice(0, 1)) rows.push(["", x]); } }
  if (!rows.length) return null; rows = card ? rows : rows.slice(-7); c.fillStyle = "rgba(0,0,0,.82)"; c.fillRect(60, 0, 800, rows.length * 54 + 56); c.fillStyle = "#fff"; c.fillRect(60, 0, 8, rows.length * 54 + 56); c.textBaseline = "middle";
  rows.forEach(([u, t], i) => { let x = 98; const y = 28 + i * 54 + 27; if (u) { c.font = b; c.fillStyle = "#fff"; c.fillText(u, x, y); x += c.measureText(u + "  ").width; } c.font = f; c.fillStyle = "#cfcfcf"; c.fillText(t, x, y); }); return cv;
}
