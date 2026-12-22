// The optional automatic brain: your own AI key, called straight from this browser. The key is only kept here.
export const BRAINS = { claude: { name: "Claude", keys: "https://platform.claude.com/settings/keys" }, gemini: { name: "Google Gemini", keys: "https://aistudio.google.com/apikey" } };
export const saved = () => { try { return JSON.parse(localStorage.bishopBrain || "null"); } catch { return null; } };
export const save = v => { try { v ? localStorage.bishopBrain = JSON.stringify(v) : localStorage.removeItem("bishopBrain"); } catch { } };
async function ask(url, headers, body) {
  let r; try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }); } catch { throw Error("The AI could not be reached. Check your internet, then try again."); }
  const d = await r.json().catch(() => ({})); if (r.ok) return d; const m = d.error?.message || "";
  if (r.status === 401 || r.status === 403 || /api key/i.test(m)) throw Error("The AI did not accept that key. Copy it again, then try once more."); if (r.status === 429) throw Error("The AI is at its limit for now. Wait a minute, then try again."); if (/credit|billing/i.test(m)) throw Error("That AI account is out of credit. Top it up, or use the free route.");
  throw Error("The AI could not answer. " + m.slice(0, 160));
}
async function think({ brain, key }, prompt) {
  if (brain === "gemini") { const d = await ask("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent", { "x-goog-api-key": key }, { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } }); return (d.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join(""); }
  const d = await ask("https://api.anthropic.com/v1/messages", { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, { model: "claude-opus-5-6", max_tokens: 16000, messages: [{ role: "user", content: prompt }] }); return (d.content || []).filter(p => p.type === "text").map(p => p.text).join("");
}
// Two passes, because quality comes first: choose, then come back with fresh eyes and sharpen.
export async function choose(brain, prompt, say) {
  say("Reading the whole story"); const first = await think(brain, prompt);
  say("Second look, sharper titles"); const second = await think(brain, `${prompt}\n\nHere is a first draft of the answer from another editor:\n${first}\n\nBe a tough reviewer. Swap out any weak clip for a better one, tighten the first and last lines, and rewrite any title that is flat, vague or gives away the ending. Reply with only the final JSON in the same shape.`).catch(() => first);
  return /"clips"/.test(second) ? second : first;
}
