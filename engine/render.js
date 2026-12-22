// Builds one finished clip: 1080 x 1920 MP4, captions burned in.
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource } from "../lib/mediabunny.min.mjs";
import { W, H, clipSound, readyAudio, sink } from "./media.js";
import { analyse, camera, twoPeople } from "./faces.js";
import { Captions, headline, chatPanel, handle, chunks, fonts } from "./captions.js";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const stamp = t => new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace(".", ",");
const srt = words => chunks(words, "calm").map((k, i) => `${i + 1}\n${stamp(k.s)} --> ${stamp(k.e)}\n${k.words.map(w => w.w).join(" ")}\n`).join("\n");
export async function render(vid, clip, words, msgs, detect, progress, alive = () => true) {
  await fonts(); await readyAudio(); const o = clip.opts, start = clip.start, dur = clip.end - start, fps = vid.fps >= 29 ? 30 : clamp(vid.fps, 12, 30), full = Math.max(1, Math.floor(dur * fps)), tall = vid.width / vid.height <= .6;
  let cam = [], pair = null; if (!tall && o.layout !== "fit") { const an = await analyse(vid, start, dur, detect); if (o.layout === "split") pair = twoPeople(an); cam = camera(an, fps, full); } progress(.1);
  const { sound, parts, len } = await clipSound(vid, start, dur, words.filter(w => w.e > start && w.s < clip.end), o.tight), total = Math.max(1, Math.floor(len * fps));
  const when = t => { let p = parts[0]; for (const q of parts) if (q.a <= t + 1e-6) p = q; return p.o + Math.min(Math.max(0, t - p.a), p.b - p.a); };   // time in the video to time in the clip
  const src = [], cutNo = []; for (let i = 0, k = 0; i < total; i++) { const t = i / fps; while (k + 1 < parts.length && parts[k + 1].o <= t + 1e-6) k++; src.push(parts[k].a + t - parts[k].o); cutNo.push(k); }
  const mine = words.filter(w => w.e > start && w.s < clip.end && w.w && !(o.tight && /^(um+|uh+|uhm+|erm*|er+|hmm+|mm+)[,.…]*$/i.test(w.w))).map(w => { const s = when(Math.max(0, w.s - start)); return { w: w.w, s, e: Math.max(s + .06, when(Math.min(dur, w.e - start))) }; });
  const caps = o.captions ? new Captions(mine, o.style, o.accent, pair ? H / 2 : msgs.live || msgs.card ? 1210 : 1290) : null, head = o.headline ? headline(clip.headline) : null, card = msgs.card ? chatPanel([msgs.card], true) : null, live = (msgs.live || []).map(m => ({ ...m, t: when(m.t - start) })), tag = handle(o.handle); let ln = -1, lp = null;
  const cv = new OffscreenCanvas(W, H), c = cv.getContext("2d", { alpha: false }), tiny = new OffscreenCanvas(27, 48), tc = tiny.getContext("2d"); c.imageSmoothingQuality = "high";
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() }), vs = new CanvasSource(cv, { codec: "avc", bitrate: Math.min(12e6, 88 * 8e6 / len), keyFrameInterval: 2, latencyMode: "quality" }), as = new AudioBufferSource({ codec: "aac", bitrate: 192e3 });
  out.addVideoTrack(vs, { frameRate: fps }); out.addAudioTrack(as); await out.start();
  const feed = as.add(sound).then(() => as.close());
  let poster = null, i = 0, last = null; const crop = (f, cx, cy, cw, ch, y, h) => { const x = clamp(cx - cw / 2, 0, f.width - cw), z = clamp(cy - ch / 2, 0, f.height - ch); c.drawImage(f, x, z, cw, ch, 0, y, W, h); };
  for await (const r of sink(vid, 1920).canvasesAtTimestamps(src.map(t => start + t))) {
    if (!alive()) { await out.cancel(); return null; } if (i >= total) break; const f = r?.canvas || last; if (!f) { i++; continue; } last = f; const t = i / fps, w = f.width, h = f.height;
    if (tall) { const cw = Math.min(w, h * W / H); crop(f, w / 2, h / 2, cw, cw * H / W, 0, H); }
    else if (pair) { pair.forEach(([x, y, fh], k) => { const ch = Math.min(h, Math.max(h * .5, fh * h * 2.6), w * .55 * (H / 2) / W); crop(f, x * w, (y + fh * .25) * h, ch * W / (H / 2), ch, k * H / 2, H / 2); }); c.fillStyle = "#000"; c.fillRect(0, H / 2 - 3, W, 6); }
    else if (cam[Math.min(full - 1, Math.round(src[i] * fps))]) { const [x, y, fh] = cam[Math.min(full - 1, Math.round(src[i] * fps))], z = clamp(.24 / Math.max(fh, .01), 1, 1.3) * (cutNo[i] & 1 ? 1.08 : 1), ch = h / z; crop(f, x * w, (y + fh * .7) * h, ch * W / H, ch, 0, H); }
    else { const s = Math.min(W / w, H / h), cw = Math.min(w, h * W / H); tc.drawImage(f, (w - cw) / 2, 0, cw, h, 0, 0, 27, 48); c.drawImage(tiny, 0, 0, W, H); c.fillStyle = "rgba(0,0,0,.55)"; c.fillRect(0, 0, W, H); c.drawImage(f, (W - w * s) / 2, (H - h * s) / 2, w * s, h * s); }
    if (tag) c.drawImage(tag, 0, pair ? 1560 : 168); if (head && t < 5) c.drawImage(head, 0, pair ? 90 : 250); if (card && t > .3 && t < 6) c.drawImage(card, 0, 1370);
    if (live.length) { const seen = live.filter(m => m.t <= t); if (seen.length !== ln) { ln = seen.length; lp = chatPanel(seen.slice(-4)); } if (lp) c.drawImage(lp, 0, 1370); }
    caps?.draw(c, t); if (!poster && t >= Math.min(1.2, len / 3)) { const p = new OffscreenCanvas(540, 960); p.getContext("2d").drawImage(cv, 0, 0, 540, 960); poster = await p.convertToBlob({ type: "image/jpeg", quality: .82 }); }
    await vs.add(t, 1 / fps); if (++i % 10 === 0) progress(.1 + .9 * i / total);
  }
  vs.close(); await feed; await out.finalize(); if (!i) throw Error("The picture for this clip could not be read."); progress(1);
  return { video: new Blob([out.target.buffer], { type: "video/mp4" }), poster, len, trimmed: Math.max(0, dur - len), srt: srt(mine) };
}
