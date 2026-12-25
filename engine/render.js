// Builds one finished clip: 1080 x 1920 MP4, captions burned in.
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource } from "../lib/mediabunny.min.mjs";
import { W, H, clipSound, readyAudio, sink } from "./media.js";
import { analyse, camera, twoPeople, side } from "./faces.js";
import { Captions, headline, chatPanel, handle, chunks, fonts, card } from "./captions.js";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const stamp = t => new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace(".", ",");
const srt = words => chunks(words, "calm").map((k, i) => `${i + 1}\n${stamp(k.s)} --> ${stamp(k.e)}\n${k.words.map(w => w.w).join(" ")}\n`).join("\n");
export async function render(vid, clip, words, msgs, detect, progress, alive = () => true) {
  await fonts(); await readyAudio(); const o = clip.opts, fps = vid.fps >= 29 ? 30 : clamp(vid.fps, 12, 30), tall = vid.width / vid.height <= .6, journal = o.cardLook !== "bold";
  const cuts = clip.cuts?.length ? clip.cuts : [{ a: clip.start, b: clip.end }], UMS = /^(um+|uh+|uhm+|erm*|er+|hmm+|mm+)[,.…]*$/i, segs = [], mine = []; let len = 0, no = 0;
  for (const [k, q] of cuts.entries()) {                       // each part gets its own sound, framing and place in the finished clip
    if (!alive()) return null; const dur = q.b - q.a, said = words.filter(w => (w.s + w.e) / 2 > q.a && (w.s + w.e) / 2 < q.b), g = { q, dur, o: len, cam: [], pair: null };
    if (!tall && o.layout !== "fit") { const pad = clip.cuts ? Math.max(0, (6 - dur) / 2) : 0, from = Math.max(0, q.a - pad), to = Math.min(vid.duration, q.b + pad); let an = await analyse(vid, from, to - from, detect, !!clip.cuts); if (o.layout === "split") g.pair = twoPeople(an); if (q.who) an = side(an, q.who); g.off = q.a - from; g.cam = camera(an, fps, Math.max(1, Math.floor((to - from) * fps))); }
    const s = await clipSound(vid, q.a, dur, said, o.tight, k === 0, k === cuts.length - 1); Object.assign(g, { sound: s.sound, parts: s.parts, len: s.len, no }); no += s.parts.length;
    g.when = t => { let p = g.parts[0]; for (const x of g.parts) if (x.a <= t + 1e-6) p = x; return g.o + p.o + Math.min(Math.max(0, t - p.a), p.b - p.a); };   // time in the video to time in the clip
    for (const w of said) if (w.w && !(o.tight && UMS.test(w.w))) { const s = g.when(Math.max(0, w.s - q.a)); mine.push({ w: w.w, part: k, s, e: Math.max(s + .06, g.when(Math.min(dur, w.e - q.a))) }); }
    len += g.len; segs.push(g); progress(.1 * (k + 1) / cuts.length);
  }
  const talk = Math.max(1, Math.floor(len * fps)), bye = o.end ? card(o.end, journal ? "journal" : "bold", 104) : null, total = talk + (bye ? Math.round(1.8 * fps) : 0), src = []; let trimmed = segs.reduce((n, g) => n + g.dur - g.len, 0);
  for (let i = 0, k = 0, j = 0; i < talk; i++) { const t = i / fps; while (k + 1 < segs.length && segs[k + 1].o <= t + 1e-6) { k++; j = 0; } const g = segs[k]; while (j + 1 < g.parts.length && g.o + g.parts[j + 1].o <= t + 1e-6) j++; src.push({ g, no: g.no + j, t: Math.min(g.dur - .001, g.parts[j].a + t - g.o - g.parts[j].o) }); }
  const sound = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(total / fps * 48000), sampleRate: 48000 }); for (const g of segs) for (let ch = 0; ch < 2; ch++) { const at = Math.round(g.o * 48000); if (at < sound.length) sound.getChannelData(ch).set(g.sound.getChannelData(ch).subarray(0, sound.length - at), at); }
  const cards = segs.filter(g => g.q.card?.trim()).map(g => ({ t: g.o, cv: card(g.q.card, journal ? "journal" : "bold") })); cards.forEach((c, i) => c.e = Math.min(c.t + 3.8, cards[i + 1]?.t ?? len)); const paged = journal && (cards.length || bye), first = Math.min(5, cards[0]?.t ?? 5), pair = segs.some(g => g.pair);
  const caps = o.captions ? new Captions(mine, o.style, o.accent, pair ? H / 2 : msgs.live || msgs.card ? 1210 : 1290) : null, head = o.headline && first > .5 ? paged ? card(clip.headline, "journal") : headline(clip.headline) : null, note = msgs.card ? chatPanel([msgs.card], true) : null, live = (msgs.live || []).flatMap(m => { const g = segs.find(g => m.t >= g.q.a && m.t <= g.q.b); return g ? [{ ...m, t: g.when(m.t - g.q.a) }] : []; }).sort((a, b) => a.t - b.t), tag = handle(o.handle, paged); let ln = -1, lp = null;
  const cv = new OffscreenCanvas(W, H), c = cv.getContext("2d", { alpha: false }), tiny = new OffscreenCanvas(27, 48), tc = tiny.getContext("2d"); c.imageSmoothingQuality = "high";
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() }), vs = new CanvasSource(cv, { codec: "avc", bitrate: Math.min(12e6, 88 * 8e6 / (total / fps)), keyFrameInterval: 2, latencyMode: "quality" }), as = new AudioBufferSource({ codec: "aac", bitrate: 192e3 });
  out.addVideoTrack(vs, { frameRate: fps }); out.addAudioTrack(as); await out.start();
  const feed = as.add(sound).then(() => as.close());
  let poster = null, i = 0, last = null; const crop = (f, cx, cy, cw, ch, y, h) => { const x = clamp(cx - cw / 2, 0, f.width - cw), z = clamp(cy - ch / 2, 0, f.height - ch); c.drawImage(f, x, z, cw, ch, 0, y, W, h); };
  const look = sink(vid, 1920);
  for (const g of segs) for await (const r of look.canvasesAtTimestamps(src.filter(x => x.g === g).map(x => g.q.a + x.t))) {
    if (!alive()) { await out.cancel(); return null; } if (i >= talk) break; const f = r?.canvas || last; if (!f) { i++; continue; } last = f; const t = i / fps, w = f.width, h = f.height, { t: at, no } = src[i], cam = g.cam[Math.min(g.cam.length - 1, Math.round((at + (g.off || 0)) * fps))];
    if (tall) { const cw = Math.min(w, h * W / H); crop(f, w / 2, h / 2, cw, cw * H / W, 0, H); }
    else if (g.pair) { g.pair.forEach(([x, y, fh], k) => { const ch = Math.min(h, Math.max(h * .5, fh * h * 2.6), w * .55 * (H / 2) / W); crop(f, x * w, (y + fh * .25) * h, ch * W / (H / 2), ch, k * H / 2, H / 2); }); c.fillStyle = "#000"; c.fillRect(0, H / 2 - 3, W, 6); }
    else if (cam) { const [x, y, fh] = cam, z = clamp(.24 / Math.max(fh, .01), 1, 1.3) * (no & 1 ? 1.08 : 1), ch = h / z; crop(f, x * w, (y + fh * .7) * h, ch * W / H, ch, 0, H); }
    else { const s = Math.min(W / w, H / h), cw = Math.min(w, h * W / H); tc.drawImage(f, (w - cw) / 2, 0, cw, h, 0, 0, 27, 48); c.drawImage(tiny, 0, 0, W, H); c.fillStyle = "rgba(0,0,0,.55)"; c.fillRect(0, 0, W, H); c.drawImage(f, (W - w * s) / 2, (H - h * s) / 2, w * s, h * s); }
    if (tag) c.drawImage(tag, 0, pair ? 1560 : 168); if (head && t < first) c.drawImage(head, 0, paged ? (pair ? 90 : 256) - head.top : pair ? 90 : 250); if (note && t > .3 && t < 6) c.drawImage(note, 0, 1370);
    for (const k of cards) if (k.cv && t >= k.t && t < k.e) { const u = clamp((t - k.t) / .2, 0, 1), v = clamp((k.e - t) / .16, 0, 1); c.globalAlpha = Math.min(u, v); c.drawImage(k.cv, 0, (pair ? 90 : 256) - k.cv.top - 26 * (1 - u) ** 2); c.globalAlpha = 1; }
    if (live.length) { const seen = live.filter(m => m.t <= t); if (seen.length !== ln) { ln = seen.length; lp = chatPanel(seen.slice(-4)); } if (lp) c.drawImage(lp, 0, 1370); }
    caps?.draw(c, t); if (!poster && t >= Math.min(1.2, len / 3)) { const p = new OffscreenCanvas(540, 960); p.getContext("2d").drawImage(cv, 0, 0, 540, 960); poster = await p.convertToBlob({ type: "image/jpeg", quality: .82 }); }
    await vs.add(t, 1 / fps); if (++i % 10 === 0) progress(.1 + .9 * i / total);
  }
  if (bye && i) { const bg = new OffscreenCanvas(W, H), b = bg.getContext("2d"); const sm = new OffscreenCanvas(36, 64), s = sm.getContext("2d"); s.imageSmoothingQuality = "high"; s.drawImage(last, (last.width - Math.min(last.width, last.height * W / H)) / 2, 0, Math.min(last.width, last.height * W / H), last.height, 0, 0, 36, 64); b.imageSmoothingQuality = "high"; b.filter = "blur(24px)"; b.drawImage(sm, -60, -60, W + 120, H + 120); b.filter = "none"; b.fillStyle = "rgba(0,0,0,.5)"; b.fillRect(0, 0, W, H); if (tag) b.drawImage(tag, 0, 168);
    for (let k = 0; i < total; k++, i++) { if (!alive()) { await out.cancel(); return null; } const u = clamp(k / fps / .22, 0, 1); c.drawImage(bg, 0, 0); c.globalAlpha = u; c.drawImage(bye, 0, 580 + 40 * (1 - u) ** 2); c.globalAlpha = 1; await vs.add(i / fps, 1 / fps); } }
  vs.close(); await feed; await out.finalize(); if (!i) throw Error("The picture for this clip could not be read."); progress(1);
  return { video: new Blob([out.target.buffer], { type: "video/mp4" }), poster, len: total / fps, trimmed: Math.max(0, trimmed), srt: srt(mine) };
}
