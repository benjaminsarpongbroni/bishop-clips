// Schedules posts through your free Buffer account. Buffer refuses calls straight from a web page,
// so they pass through a tiny relay that you own (see relay/worker.js). Your key is only kept in this browser.
export const WANT = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube Shorts" };
export class Unsure extends Error { }
const store = { get: () => { try { return JSON.parse(localStorage.bishopBuffer || "null"); } catch { return null; } }, set: v => { try { v ? localStorage.bishopBuffer = JSON.stringify(v) : localStorage.removeItem("bishopBuffer"); } catch { } } };
export const saved = store.get, forget = () => store.set(null);
async function call(b, path, init, unsure) {
  let r; try { r = await fetch(b.relay + path, { ...init, headers: { ...init.headers, Authorization: "Bearer " + b.key } }); } catch { throw unsure ? new Unsure("The connection dropped while scheduling. Check Buffer before sending this one again.") : Error("Your relay could not be reached. Check its address and your internet."); }
  if (r.status === 401) throw Error("Buffer did not accept that key. Copy it again from Buffer’s API settings."); if (r.status === 403) throw Error("That Buffer key is missing a permission. Make a new key and leave every permission ticked."); if (r.status === 429) throw Error("Buffer’s limit for now has been reached. Wait 15 minutes, then try again.");
  if (!r.ok) { if (unsure && r.status >= 500) throw new Unsure("Buffer had a problem part way. Check Buffer before sending this one again."); throw Error(`Buffer answered with an error (${r.status}).`); }
  return r.json().catch(() => { throw Error("That address is not a Bishop Clips relay. Check it, then try again."); });
}
async function gql(b, query, variables, unsure) { const d = await call(b, "/gql", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }) }, unsure); if (d.errors) throw Error("Buffer said: " + d.errors[0].message); return d.data; }
export async function connect(relay, key) {
  if (!/^https?:\/\//.test(relay)) relay = "https://" + relay; relay = relay.replace(/\/+$/, ""); if (!relay.startsWith("https://") && !/^http:\/\/(localhost|127\.)/.test(relay)) throw Error("The relay address has to start with https://"); const b = { relay, key, channels: [] };
  for (const o of (await gql(b, "query { account { organizations { id } } }")).account.organizations) for (const c of (await gql(b, "query C($input: ChannelsInput!) { channels(input: $input) { id name displayName service isDisconnected isLocked } }", { input: { organizationId: o.id } })).channels) if (WANT[c.service]) b.channels.push({ id: c.id, org: o.id, service: c.service, name: c.displayName || c.name, ok: !c.isDisconnected && !c.isLocked });
  store.set(b); return b;
}
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
export async function post(b, ch, clip, blob, at) {
  if (blob.size > 99e6) throw Error("This clip is too big to send. Make it shorter, or upload it by hand.");
  const asset = await call(b, "/up", { method: "POST", headers: { "Content-Type": "application/offset+octet-stream", "Tus-Resumable": "1.0.0", "Upload-Length": String(blob.size), "Upload-Metadata": `filename ${b64(clip.id + ".mp4")},organizationId ${b64(ch.org)}` }, body: blob });
  if (!asset.id) throw Error("Buffer did not confirm the upload. Try again.");
  const input = { channelId: ch.id, schedulingType: "automatic", mode: "customScheduled", dueAt: at, needsApproval: false, text: clip.caption, assets: [{ video: { id: asset.id } }] };
  if (ch.service === "instagram") input.metadata = { instagram: { type: "reel", shouldShareToFeed: true } }; if (ch.service === "youtube") input.metadata = { youtube: { title: clip.title.slice(0, 100), categoryId: "24", type: "short" } };
  const r = (await gql(b, "mutation P($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }", { input }, true)).createPost; if (!r.post) throw Error("Buffer said: " + (r.message || "it could not schedule this post")); return r.post.id;
}
