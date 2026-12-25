import * as Q from "./engine/moments.js";
// The playbook: what your own audience watched. It teaches the picker, and it stays in this browser.
const read = () => { try { return JSON.parse(localStorage.bishopBook || "[]"); } catch { return []; } }, write = b => { try { localStorage.bishopBook = JSON.stringify(b.slice(-300)); } catch { } };
export const all = () => read().sort((a, b) => b.at - a.at);
export function add(c) { const b = read(); if (b.some(x => x.id === c.id)) return; b.push({ id: c.id, at: Date.now(), title: c.title, headline: c.headline, why: c.why, open: c.open || "", len: Math.round(c.len || Q.span(c)), style: c.opts.style, views: null }); write(b); }
export function setViews(id, v) { const b = read(), x = b.find(y => y.id === id); if (x) { x.views = v; write(b); } }
export const drop = id => write(read().filter(x => x.id !== id));
const scored = () => { const r = read().filter(x => x.views > 0); if (r.length < 4) return null; const m = r.reduce((a, x) => a + Math.log(x.views), 0) / r.length; return r.map(x => ({ ...x, z: Math.log(x.views) - m })).sort((a, b) => b.z - a.z); };
export const count = () => read().filter(x => x.views > 0).length;
const group = (r, key) => { const g = {}; for (const x of r) for (const k of key(x)) (g[k] ||= []).push(x.z); return Object.entries(g).filter(([, z]) => z.length >= 2).map(([k, z]) => [k, z.reduce((a, b) => a + b, 0) / (z.length + 2), z.length]).sort((a, b) => b[1] - a[1]); };
const size = x => x.len < 25 ? "Under 25 seconds" : x.len < 45 ? "25 to 45 seconds" : "Over 45 seconds";
// Small samples are pulled towards zero, so one lucky clip cannot take over.
export function learned() { const r = scored(); return r && Object.fromEntries(group(r, x => x.why || []).map(([k, z]) => [k, z * 10])); }
export function lessons() { const r = scored(); if (!r) return null; const pc = z => Math.round((Math.exp(z) - 1) * 100); return { best: r[0], rows: [...group(r, x => x.why || []), ...group(r, x => [size(x)])].map(([k, z, n]) => ({ k, n, pc: pc(z) })).filter(x => Math.abs(x.pc) >= 8).sort((a, b) => b.pc - a.pc) }; }
export function proof() { const r = scored(); if (!r) return ""; const l = x => `- "${x.title}" (${x.len} seconds, opens: "${x.open.slice(0, 110)}") ${x.views.toLocaleString("en-GB")} views`, k = Math.min(5, Math.floor(r.length / 2)); return `\nThis speaker's past clips, with real results. Learn what this audience responds to. Match the kind of moment and title that worked, without copying it.\nWorked:\n${r.slice(0, k).map(l).join("\n")}\nDid not work:\n${r.slice(-Math.min(3, k)).map(l).join("\n")}\n`; }
