// Finds the strongest moments by rule: hook, feeling, voice, pace, chat. An AI reply can replace the picks.
const FILLER = /^(?:(?:so|and|but|like|um+|uh+|well|okay|ok|yeah|right|you know|i mean|basically|honestly|look|listen)[,.]?\s+)+/i;
const STOP = new Set("a an the and or but so if of to in on at for with from by is are was were be been being am it its it's this that these those i i'm im i've you you're he she we they them his her our your my me us as not no do does did have has had just like really very can could would should will what when where who how why there here then than about because into out up down all some any more most one get got go going know think said say says people thing things yeah okay well right gonna want don't didn't that's there's they're over also even actually make made much many every never always something".split(" "));
const HOOKS = [
  [/\b(nobody|no one) (tells|talks|knows|told)/i, 16, "Opens with a secret"],
  [/\b(the truth is|the truth about|here'?s (the thing|what|why|how))/i, 14, "Opens with a promise"],
  [/\b(biggest|worst|best|craziest|hardest|weirdest|scariest|funniest)\b/i, 11, "Uses a superlative"],
  [/\b(never|always|stop|don'?t ever|quit)\b/i, 8, "Makes a bold claim"],
  [/\b(secret|mistake|regret|confess|admit|embarrass\w*)\b/i, 12, "Admits something"],
  [/\b(i was wrong|changed my life|almost (died|quit|lost)|got fired|lost everything)\b/i, 18, "High stakes"],
  [/\b(how (do|did|to|can)|why (do|did|is|are)|what if|have you ever|did you know)\b/i, 11, "Opens with a question"],
  [/[$£€]\s?\d|\b\d[\d,.]*\s*(k|million|thousand|percent|%|pounds|dollars|years|days|hours)?\b/i, 6, "Has a real number"],
  [/\b(imagine|picture this|story|one day|this one time|true story)\b/i, 9, "Starts a story"]];
const FEEL = /\b(love|hate|crazy|insane|wild|shock\w*|terrif\w*|scared|cry\w*|cried|laugh\w*|hilarious|funny|angry|amazing|unbelievable|disgust\w*|obsess\w*|wtf|omg|oh my god|heartbr\w*|proud|ashamed|ridiculous|incredible|weird|literally|swear|dead|died|fight|money|sex|famous|viral)\b/gi;
const WEAK = /^(and|but|so|because|which|that|he|she|they|it|this|those|or|then|also)\b/i;
const feel = t => (t.match(FEEL) || []).length, count_ = t => t.split(/\s+/).length;

export function sentences(w) {
  const out = []; let a = 0;
  for (let i = 0; i < w.length; i++) {
    const gap = i + 1 < w.length ? w[i + 1].s - w[i].e : 9, len = w[i].e - w[a].s;
    if (/[.!?…]["')”’]?$/.test(w[i].w) || gap > .9 || len > 14 && (gap > .25 || w[i].w.endsWith(",")) || len > 22) { out.push({ a, b: i, s: w[a].s, e: w[i].e, before: a ? w[a - 1].e : 0, after: w[i + 1]?.s ?? 1e9, text: w.slice(a, i + 1).map(x => x.w).join(" ") }); a = i + 1; }
  }
  return out;
}
function hook(t) {
  let n = 0; const why = [];
  for (const [re, p, r] of HOOKS) if (re.test(t)) { n += p; why.push([p, r]); }
  if (t.includes("?") && !why.some(x => x[1].includes("question"))) { n += 9; why.push([9, "Opens with a question"]); }
  if (/\byou(r|'re)?\b/i.test(t)) n += 4;
  const k = count_(t); if (k >= 4 && k <= 16) n += 4;
  if (WEAK.test(t)) n -= 7;
  return [Math.min(n, 34), why];
}
export function cleanTitle(t, limit = 58) {
  t = t.trim().replace(/["“”]/g, "").replace(/^['‘’ ]+/, "").replace(FILLER, "").replace(/\b(um+|uh+|you know|i mean)\b,?\s*/gi, "").replace(/\s+/g, " ").replace(/^[ ,.-]+|[ ,.-]+$/g, "");
  if (t.length > limit) {
    const p = t.split(/(?<=[,;:?!])\s/)[0].replace(/[,;:]+$/, "");
    t = p.length >= 18 && p.length <= limit ? p : t.slice(0, limit).replace(/\s+\S*$/, "");
    t = t.replace(/\s+(and|or|but|the|a|an|to|of|in|on|for|with|that|is|was|my|your)$/i, "");
  }
  return t.charAt(0).toUpperCase() + t.slice(1);
}
export function keywords(t, n = 4) {
  const c = {};
  for (const w of t.match(/[A-Za-z][A-Za-z']{3,}/g) || []) { const k = w.toLowerCase().replace("'s", ""); if (!STOP.has(k) && !k.includes("'")) c[k] = (c[k] || 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map(x => x[0]);
}
function titles(ss) {
  const v = s => hook(s.text)[0] + 3 * feel(s.text) + (s === ss[0] ? 10 : 0) - (s.text.endsWith("?") ? 6 : 0), out = [];
  for (const s of [...ss].sort((a, b) => v(b) - v(a))) {
    if (out.length && hook(s.text)[0] < 5 && !feel(s.text)) continue;
    const t = cleanTitle(s.text); if (t.length >= 12 && !out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length === 4) break;
  }
  return out.length ? out : [cleanTitle(ss[0].text) || "Untitled clip"];
}
const edges = (ss, dur) => [+Math.max(0, Math.min(ss[0].s, Math.max(ss[0].s - .12, ss[0].before))).toFixed(2), +Math.min(dur, Math.max(ss.at(-1).e, Math.min(ss.at(-1).e + .35, ss.at(-1).after - .01))).toFixed(2)];
export const span = c => c.cuts?.length ? c.cuts.reduce((n, x) => n + x.b - x.a, 0) : c.end - c.start;
const whole = (c, cuts) => ({ ...c, cuts, start: Math.min(...cuts.map(x => x.a)), end: Math.max(...cuts.map(x => x.b)) });
function make(ss, dur, score, why, ts, caption, tags) {
  ts = ts?.length ? ts : titles(ss);
  tags = (tags?.length ? tags : keywords(ss.map(s => s.text).join(" "))).map(t => String(t).replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean);
  const [start, end] = edges(ss, dur); return { start, end, score: Math.round(score), why, titles: ts, title: ts[0], headline: ts[0], caption: (caption || ts[0]) + (tags.length ? "\n\n" + tags.map(t => "#" + t).join(" ") : "") };
}
const lap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)) / Math.max(.1, Math.min(a.end - a.start, b.end - b.start));

export function pick(w, dur, energy, count, lo, hi, msgs = [], ask = "", learned = null) {
  const want = keywords(ask, 12).map(k => k.replace(/(ing|ies|ed|es|s)$/, "")).filter(k => k.length > 2);
  const ss = sentences(w), pre = ss.map(s => hook(s.text)), fe = ss.map(s => feel(s.text)), ideal = lo + (hi - lo) * .45, c = [];
  const heat = Array(Math.floor(dur / 5) + 2).fill(0);                       // how busy the chat was, every 5 seconds
  for (const m of msgs) if (m.t != null) { const i = Math.floor((m.t - 4) / 5); if (i >= 0 && i < heat.length) heat[i]++; }
  const avg = heat.reduce((a, b) => a + b, 0) / heat.length || 1;
  for (let i = 0; i < ss.length; i++) for (let j = i; j < ss.length; j++) {
    const len = ss[j].e - ss[i].s; if (len > hi) break; if (len < lo && !(j === ss.length - 1 && i === 0)) continue;
    const why = [...pre[i][1]], seg = energy.slice(Math.floor(ss[i].s * 2), Math.floor(ss[j].e * 2) + 1).sort((a, b) => a - b), peak = seg[seg.length * .9 | 0] || 0, swing = peak - (seg[seg.length * .2 | 0] || 0), pace = (ss[j].b - ss[i].a + 1) / Math.max(len, 1);
    let f = 0, inner = 0, gaps = 0, turn = 0;
    for (let k = i; k <= j; k++) { f += 3.5 * fe[k]; if (k > i) { inner = Math.max(inner, pre[k][0]); gaps += Math.max(0, ss[k].s - ss[k - 1].e - .8); } if (k >= i + 2 && ss[k].text.endsWith("?") && count_(ss[k].text) > 4) turn++; }
    f = Math.min(14, f);
    let sc = 26 + pre[i][0] + f + inner * .3 + 9 * peak + 9 * swing + (pace >= 2.2 && pace <= 4 ? 6 : 0) + (/[.!]["”]?$/.test(ss[j].text) ? 5 : ss[j].text.endsWith("?") ? -10 : -3) - 6 * turn - Math.min(16, 2.2 * gaps) - 8 * Math.abs(len - ideal) / Math.max(hi - lo, 1);
    if (f >= 7) why.push([f, "Strong emotion"]); if (swing > .55) why.push([9 * swing, "Voice lifts"]); if (pace > 3.1) why.push([5, "Fast pace"]);
    if (msgs.length) { const h = Math.max(...heat.slice(Math.floor(ss[i].s / 5), Math.floor(ss[j].e / 5) + 1), 0) / avg; if (h > 1.8) { sc += Math.min(12, 3 * h); why.push([10, "Chat went off here"]); } }
    if (want.length) { const t = ss.slice(i, j + 1).map(s => s.text).join(" ").toLowerCase(), n = want.filter(k => t.includes(k)).length; if (n >= Math.max(1, Math.ceil(want.length * .6))) { sc += 10 + 6 * n; why.push([19, "What you asked for"]); } }
    if (learned) for (const x of new Set(why.map(y => y[1]))) sc += Math.max(-8, Math.min(8, learned[x] || 0));
    c.push([sc, i, j, why]);
  }
  c.sort((a, b) => b[0] - a[0]); const out = [];
  for (const [sc, i, j, why] of c) {
    if (out.length >= count) break; if (out.some(o => lap({ start: ss[i].s, end: ss[j].e }, o) >= .08)) continue;
    out.push(make(ss.slice(i, j + 1), dur, 42 + 55 * (1 - Math.exp(-Math.max(0, sc - 25) / 45)), why.length ? [...new Set(why.sort((a, b) => b[0] - a[0]).map(x => x[1]))].slice(0, 3) : ["Stands on its own"]));
  }
  return out;
}
// Interviews: open on the best line, then each question (with a card) and the strongest part of its answer.
const ASK = /\b(?:what|who|why|how|when|where|which)(?:['’]s|['’]d|\s+(?:is|are|was|were|do|does|did|would|will|can|could|should|made|makes|one|two|three|five|advice|kind|words?|things?)\b)|\b(?:three|two|five|one|two) (?:words|things?) (?:to describe|(?:that )?you)|^(?:do|did|are|is|have|has|would|could|can) you\b|^(?:describe|tell me|tell us)\b/gi, LEAD = /^(?:(?:so|and|okay|ok|well|now|alright|all right|right|then|but|um|uh|yeah|lastly|also)[,.]?\s+)+/i;
const TAG = /\b(?:you know|know what|i mean|you mean|i['’]?m saying|feel me|you see|yeah|right|isn['’]?t it|is it|didn['’]?t it|okay|ok|huh)\?["”]?$/i, SMALL = /\b(?:your name|you from|country|how old|social|instagram|tiktok|handle|find you|say it right|can i|could i|do you want me|you want to share|shopping|in a rush|got a (?:minute|second))\b/i;
const YEP = /^(?:(?:oh|yeah|yes|yep|no|nah|ok|okay|all|right|alright|sure|mm+|uh|um|cool|nice|wow|true|fair|enough|thank|you|thanks|amazing|beautiful|exactly|respect|love|like|i|it|that|that['’]s|for|good|great|question|definitely|come|on|man|bro|sir|hey|well|done)[\s,.!?-]*)+$/i, BYE = /\b(?:thank you|thanks|appreciate (?:you|it|that)|nice to meet|take care|follow us|shout ?out|instagram|underscore|last question|next question|have for you|first question)\b/i;
const asks = t => { t = t.replace(LEAD, ""); return count_(t) >= 2 && !TAG.test(t) && !/^(?:i|we|my|that|when i)\b/i.test(t) && t.search(ASK) >= 0 && (t.endsWith("?") || /^(?:describe|tell (?:me|us))\b|words (?:to|would you)|one thing (?:that )?you/i.test(t)); };
export function cardText(t) {
  t = t.trim().replace(LEAD, ""); const at = [...t.matchAll(ASK)].map(m => m.index), i = at.filter(x => t.length - x > 9).at(t.match(/words/i) ? 0 : -1); t = cleanTitle(i > 0 ? t.slice(i) : t, 64);
  t = t.replace(/[.,!?\s]+$/, "").replace(/,\s*(?:\S+\s?){1,2}$/, "").replace(/[,\s]+(?:bro|man|sir|mate|then|again|today)$/i, ""); return t && t + "?";
}
export function interview(w, dur, energy, count, lo, hi, ask = "") {
  const ss = sentences(w), isQ = ss.map(s => asks(s.text));
  const want = keywords(ask, 12), blocks = []; let q = null;
  ss.forEach((s, i) => { if (isQ[i]) { if (SMALL.test(s.text)) q = null; else if (q && !q.a.length) q.q = i; else blocks.push(q = { q: i, a: [] }); } else if (q && BYE.test(s.text)) { if (q.a.length) q = null; } else if (q && !YEP.test(s.text) && !TAG.test(s.text)) q.a.push(i); });
  const val = i => { const s = ss[i], seg = energy.slice(Math.floor(s.s * 2), Math.floor(s.e * 2) + 1), t = s.text.toLowerCase(); return hook(s.text)[0] + 3 * feel(s.text) + 5 * Math.max(0, ...seg) + (/[.!]$/.test(s.text) ? 3 : 0) + (want.some(k => t.includes(k)) ? 12 : 0) - (count_(s.text) < 5 ? 9 : 0) + (/\b(?:i|i['’]m|my|you|your|life|never|always|just)\b/i.test(s.text) ? 5 : 0); };
  const good = blocks.filter(b => b.a.reduce((n, i) => n + count_(ss[i].text), 0) >= 2); if (!good.length) throw Error("I couldn’t hear any questions in this video. Choose One moment instead.");
  const cap = Math.max(7, hi / 4), groups = []; let g = null;
  for (const b of good) {                                      // the best run of the answer that fits
    let best = null; for (let i = 0; i < b.a.length; i++) { let t = 0, v = 0; for (let j = i; j < b.a.length; j++) { t += ss[b.a[j]].e - ss[b.a[j]].s; if (t > cap && j > i) break; v += Math.max(.5, val(b.a[j])) + (i ? 0 : /\bwords\b/i.test(ss[b.q].text) ? 30 / (j - i + 1) : 4 / (j - i + 1)); if (!best || v > best.v) best = { v, t, run: b.a.slice(i, j + 1) }; } }
    const len = best.t + Math.min(7, ss[b.q].e - ss[b.q].s), x = { ...best, q: b.q, len }; if (!g || g.len + len > hi - 5) groups.push(g = { len: 0, v: 0, b: [] }); g.b.push(x); g.len += len; g.v += best.v;
  }
  const out = groups.filter(g => g.len >= Math.min(lo, 10) || groups.length === 1).map(g => {
    const all = g.b.flatMap(b => b.run), open = all.filter(i => { const d = ss[i].e - ss[i].s; return d > 1 && d < 7.5 && !ss[i].text.endsWith("?"); }).sort((a, b) => val(b) - val(a))[0], part = (ix, card = "") => { const [a, b] = edges(ix.map(i => ss[i]), dur); return { a, b, card }; }, cuts = [];
    if (open != null && g.b.length > 1 | open !== g.b[0].run[0]) cuts.push(part([open]));
    for (const b of g.b) { const q = cardText(ss[b.q].text); cuts.push(part([b.q], cuts.some(x => x.card === q) ? "" : q)); let run = []; for (const i of b.run) { if (run.length && i !== run.at(-1) + 1) { cuts.push(part(run)); run = []; } run.push(i); } cuts.push(part(run)); }
    const top = open ?? all[0], c = make([ss[top], ...all.filter(i => i !== top).map(i => ss[i])], dur, 45 + 50 * (1 - Math.exp(-g.v / g.b.length / 30)) , [...new Set([...hook(ss[top].text)[1].sort((a, b) => b[0] - a[0]).map(x => x[1]), `${g.b.length} question${g.b.length > 1 ? "s" : ""}`])].slice(0, 3));
    return whole(c, cuts); });
  return out.sort((a, b) => b.score - a.score).slice(0, count);
}
export function aiPrompt(w, count, lo, hi, ask = "", proof = "", talk = false) {
  return `You are a senior short-form editor. You turn long videos into clips that strangers watch to the end on TikTok, Reels and YouTube Shorts.
Below is a transcript, split into numbered lines with start times.

Work through these steps in your head before you answer:
1. Read the whole transcript. Note every story, confession, argument, joke, surprise and strong opinion.
2. Shortlist about ${count * 2} moments. For each, find the exact line where a stranger would stop scrolling, and the exact line where it pays off. Cut warm-up and small talk from both ends.
3. Judge them hard. Drop any that need context from elsewhere, drift, or end without a payoff. Keep the best ${count}. If fewer are truly good, return fewer.
4. Write three titles for each, then keep improving them until they are sharp.
${ask.trim() ? `
The editor asked for this above all: "${ask.trim().slice(0, 300)}". Choose moments that match it first.
` : ""}${proof}
${talk ? `This is an interview. Build each clip from several parts, played in the order you list them:
- The first part is a cold open: the guest's single strongest line, 1 to 7 seconds, with no card.
- Then, for each question worth keeping, one part for the question with a "card", and one or more parts for the best of the answer. Skip the rest of the answer.
- A card is the question in 2 to 7 plain words, such as "What are you grateful for?". Answers have no card.
- Keep one guest per clip. Never cut an answer so that it says something the guest did not mean.
Rules for clips: all the parts together come to ${lo} to ${hi} seconds. End on a strong line.` : `Rules for clips: ${lo} to ${hi} seconds each. No overlaps. Start on the hook, end on the payoff.`}
Rules for titles: 3 to 8 words. The speaker's own voice, the way a person talks. Open a question in the viewer's mind without giving the answer away. Specific beats general: use the real detail, number or odd word from the clip. No clickbait words such as "shocking" or "you won't believe", no hashtags, no emoji, nothing that is not in the clip.
The transcript was made by a machine. Where a word was clearly misheard, list the correction.

Reply with only JSON, best clip first, in exactly this shape:
{"clips":[{${talk ? `"parts":[{"first_line":19,"last_line":19},{"first_line":12,"last_line":12,"card":"What are you grateful for?"},{"first_line":13,"last_line":15}]` : `"first_line":12,"last_line":19`},"score":88,"why":["short reason","short reason"],"titles":["Best title","Second title","Third title"],"caption":"One or two sentences for the post","hashtags":["one","two","three"]}],"corrections":[{"line":14,"wrong":"additions","right":"auditions"}]}

Transcript:
${sentences(w).map((s, i) => `[${i}] (${Math.floor(s.s / 60)}:${String(Math.floor(s.s % 60)).padStart(2, "0")}) ${s.text}`).join("\n")}`;
}
// Swap misheard words, one word for one word, keeping punctuation. Runs before the clips are cut.
export function correct(text, w) {
  let list; try { list = JSON.parse(text.match(/\{[\s\S]*\}/)[0]).corrections; } catch { return 0; } if (!Array.isArray(list)) return 0;
  const ss = sentences(w), bare = x => x.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""); let n = 0;
  for (const c of list) { const s = ss[+c?.line], a = String(c?.wrong || "").trim(), b = String(c?.right || "").trim(); if (!s || !a || !b || /\s/.test(a) || /\s/.test(b) || b.length > 40) continue; for (let i = s.a; i <= s.b; i++) if (bare(w[i].w) === bare(a)) { const core = w[i].w.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u); w[i].w = core[1] + (/^\p{Lu}/u.test(core[2]) ? b[0].toUpperCase() + b.slice(1) : b) + core[3]; n++; } }
  return n;
}
export function parseAi(text, w, dur, count) {
  const m = text.match(/\{[\s\S]*\}/); if (!m) throw Error("No clip list found. Copy the whole reply, including the curly brackets.");
  let items; try { items = JSON.parse(m[0]).clips; if (!Array.isArray(items)) throw 0; } catch { throw Error("That reply is not in the right shape. Ask the assistant to reply with only the JSON, then paste it again."); }
  const ss = sentences(w), out = [], list = v => Array.isArray(v) ? v.map(String).map(x => x.trim()).filter(Boolean) : [];
  for (const it of items) {
    if (Array.isArray(it?.parts) && it.parts.length) {
      const ps = it.parts.slice(0, 40).filter(p => Number.isInteger(+p?.first_line) && Number.isInteger(+p?.last_line) && +p.first_line >= 0 && +p.first_line <= +p.last_line && +p.last_line < ss.length); if (!ps.length) continue;
      const cuts = ps.map(p => { const [a, b] = edges(ss.slice(+p.first_line, +p.last_line + 1), dur); return { a, b, card: String(p.card || "").trim().slice(0, 70) }; }), len = cuts.reduce((n, c) => n + c.b - c.a, 0); if (len < 5 || len > 170) continue;
      out.push(whole(make(ps.flatMap(p => ss.slice(+p.first_line, +p.last_line + 1)), dur, Math.max(1, Math.min(99, +it.score || 75)), list(it.why).slice(0, 3).map(x => x.slice(0, 60)), list(it.titles).slice(0, 4).map(x => x.slice(0, 90)), String(it.caption || "").slice(0, 400), list(it.hashtags).slice(0, 5)), cuts)); continue;
    }
    const a = +it?.first_line, b = +it?.last_line; if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || a > b || b >= ss.length) continue;
    const len = ss[b].e - ss[a].s; if (len < 5 || len > 170) continue;
    const c = make(ss.slice(a, b + 1), dur, Math.max(1, Math.min(99, +it.score || 75)), list(it.why).slice(0, 3).map(x => x.slice(0, 60)), list(it.titles).slice(0, 4).map(x => x.slice(0, 90)), String(it.caption || "").slice(0, 400), list(it.hashtags).slice(0, 5));
    if (out.every(o => o.cuts || lap(c, o) < .4)) out.push(c);
  }
  if (!out.length) throw Error("None of those clips fit this video. Make sure the reply came from this video’s request.");
  return out.sort((a, b) => b.score - a.score).slice(0, count);
}
const hms = t => t.split(":").reduce((n, x) => n * 60 + +x, 0);
export function parseMessages(raw) {
  raw = raw.trim(); const out = [];
  if (raw.startsWith("{")) {
    try { const d = JSON.parse(raw); if (d.comments) return d.comments.map(c => ({ t: +c.content_offset_seconds, u: c.commenter?.display_name || "viewer", m: c.message.body })); } catch { }
    for (const l of raw.split("\n")) try { const r = JSON.parse(l).replayChatItemAction; for (const a of r.actions) { const x = a.addChatItemAction.item.liveChatTextMessageRenderer, m = x.message.runs.map(q => q.text || "").join(""); if (m.trim()) out.push({ t: r.videoOffsetTimeMsec / 1000, u: x.authorName.simpleText, m }); } } catch { }
    if (!out.length) throw Error("That chat file is not one this app can read. Twitch and YouTube chat downloads both work."); return out;
  }
  for (let l of raw.split("\n")) {
    l = l.trim(); if (!l) continue;
    let m = l.match(/^\[?(\d{1,2}(?::\d{2}){1,2})\]?[\s,;-]+(?:@?([^:]{1,30}):\s*)?(.+)$/); if (m) { out.push({ t: hms(m[1]), u: (m[2] || "viewer").trim(), m: m[3] }); continue; }
    m = l.match(/^@([\w.\-]{1,30})[:\s]+(.+)$/) || l.match(/^([\w.\- ]{1,24}):\s+(.+)$/); out.push({ t: null, u: m ? m[1] : "viewer", m: m ? m[2] : l });
  }
  return out;
}
export function messagesFor(c, w, msgs) {
  const live = msgs.filter(m => m.t != null && m.t >= c.start && m.t <= c.end + 3); if (live.length >= 3) return { live: live.slice(0, 200) }; if (live.length) return { card: live[0] };
  const said = new Set(keywords(w.filter(x => x.s >= c.start && x.s < c.end).map(x => x.w).join(" "), 60)); let best = null, n = 0;
  for (const m of msgs) if (m.t == null) { const k = keywords(m.m, 30).filter(x => said.has(x)).length; if (k > n) { n = k; best = m; } }
  return best ? { card: best } : {};
}
