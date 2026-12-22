import { Input, BlobSource, ALL_FORMATS, AudioSampleSink, AudioBufferSink, CanvasSink, canEncodeVideo, canEncodeAudio } from "../lib/mediabunny.min.mjs";
export const W = 1080, H = 1920;
export async function canMakeVideo() {
  if (typeof VideoEncoder === "undefined" || typeof OffscreenCanvas === "undefined") return false;
  return canEncodeVideo("avc", { width: W, height: H, bitrate: 7e6 });
}
export async function readyAudio() { if (!(await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: 48000, bitrate: 192e3 }))) (await import("../lib/aac.mjs")).registerAacEncoder(); }
export async function openVideo(file) {
  let input, v, a, duration;
  try { input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }); v = await input.getPrimaryVideoTrack(); a = await input.getPrimaryAudioTrack(); duration = await input.computeDuration(); }
  catch { throw Error("This file could not be read as a video. Export it as an MP4 or MOV and try again."); }
  if (!v) throw Error("There is no picture in this file, only sound.");
  if (!a) throw Error("This video has no sound, so there is no speech to find moments in.");
  if (!(await v.canDecode())) throw Error("Your browser cannot open this type of video. Export it as an H.264 MP4, or try Chrome.");
  if (!(await a.canDecode())) throw Error("Your browser cannot open the sound in this video. Export it as an MP4 with AAC sound.");
  const st = await v.computePacketStats(120).catch(() => null);
  return { file, input, v, a, duration, width: v.displayWidth, height: v.displayHeight, fps: st?.averagePacketRate || 30 };
}
// The whole soundtrack as 16 kHz mono for listening, plus loudness for every half second.
export async function soundtrack(vid, progress) {
  const total = Math.ceil(vid.duration * 16000) + 16000, pcm = new Int16Array(total); let len = 0, tail = new Float32Array(0), tailAt = 0, rate = 0, last = 0;
  for await (const s of new AudioSampleSink(vid.a).samples()) {
    const n = s.numberOfFrames, ch = s.numberOfChannels, mono = new Float32Array(n), one = new Float32Array(n);
    for (let c = 0; c < ch; c++) { s.copyTo(one, { planeIndex: c, format: "f32-planar" }); for (let i = 0; i < n; i++) mono[i] += one[i] / ch; }
    if (rate !== s.sampleRate) { rate = s.sampleRate; tail = new Float32Array(0); tailAt = Math.round(s.timestamp * rate); }
    const buf = new Float32Array(tail.length + n); buf.set(tail); buf.set(mono, tail.length); const t = s.timestamp; s.close();
    const r = rate / 16000, half = Math.max(1, r), end = tailAt + buf.length;
    let o = Math.max(len, Math.max(0, Math.ceil((tailAt + half) / r)));
    for (; (o + 1) * r + half < end && o < total; o++) {
      const c = o * r, a = Math.max(0, Math.ceil(c - half) - tailAt), b = Math.floor(c + half) - tailAt; let v = 0, w = 0;
      for (let i = a; i <= b; i++) { const k = 1 - Math.abs(i + tailAt - c) / (half + 1); v += buf[i] * k; w += k; }
      pcm[o] = Math.max(-1, Math.min(1, v / (w || 1))) * 32767;
    }
    len = o; const from = Math.max(0, Math.floor(len * r - half) - 2 - tailAt); tail = buf.slice(from); tailAt += from;
    if (t - last > 5) { last = t; progress(t / vid.duration); await new Promise(r => setTimeout(r)); }
  }
  const out = pcm.slice(0, len), step = 8000, db = [];
  for (let i = 0; i + step <= out.length; i += step) { let s = 1; for (let k = i; k < i + step; k += 2) s += out[k] ** 2; db.push(10 * Math.log10(s / (step / 2))); }
  const so = [...db].sort((a, b) => a - b), lo = so[so.length * .1 | 0] || 0, hi = so[so.length * .99 | 0] || 1;
  return { pcm: out, energy: db.map(v => Math.max(0, Math.min(1, (v - lo) / Math.max(hi - lo, 1)))) };
}
// Clip sound: 48 kHz stereo, brought up to the level the apps expect, peaks held back.
export async function clipSound(vid, start, dur) {
  const bufs = []; for await (const b of new AudioBufferSink(vid.a).buffers(start, start + dur)) bufs.push(b);
  let sum = 0, n = 0; const rms = [];
  for (const { buffer } of bufs) { const d = buffer.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i++) s += d[i] ** 2; rms.push(s / d.length); }
  const gate = Math.max(...rms, 1e-9) / 300; for (const r of rms) if (r > gate) { sum += r; n++; }
  const gain = Math.min(12, .16 / Math.sqrt(sum / (n || 1) || 1e-9)), ctx = new OfflineAudioContext(2, Math.ceil(dur * 48000), 48000);
  const g = ctx.createGain(), c = ctx.createDynamicsCompressor(), out = ctx.createGain(); g.gain.value = gain; c.threshold.value = -9; c.ratio.value = 14; c.attack.value = .002; c.release.value = .12; c.knee.value = 6; out.gain.value = .82;
  out.gain.setValueAtTime(.82, Math.max(0, dur - .15)); out.gain.linearRampToValueAtTime(0, dur); g.connect(c).connect(out).connect(ctx.destination);
  for (const { buffer, timestamp } of bufs) { const s = ctx.createBufferSource(); s.buffer = buffer; s.connect(g); const at = timestamp - start; at >= 0 ? s.start(at) : s.start(0, -at); }
  return ctx.startRendering();
}
export function* steps(a, b, fps) { const n = Math.floor((b - a) * fps); for (let i = 0; i < n; i++) yield a + i / fps; }
export const sink = (vid, h, pool = 3) => { const hh = Math.round(Math.min(vid.height, h) / 2) * 2; return new CanvasSink(vid.v, { width: Math.round(hh * vid.width / vid.height / 2) * 2, height: hh, fit: "fill", poolSize: pool }); };
