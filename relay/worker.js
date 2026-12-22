// Bishop Clips relay. Paste this into a free Cloudflare Worker.
// It passes your clips and posts on to Buffer, and to nowhere else. It keeps nothing.
const TO = { "/gql": "https://api.buffer.com", "/up": "https://uploads.buffer.com/uploads" };
const PASS = ["authorization", "content-type", "tus-resumable", "upload-length", "upload-metadata"];
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": PASS.join(", "), "Access-Control-Max-Age": "86400" };
export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const to = TO[new URL(request.url).pathname];
    if (!to || request.method !== "POST") return new Response("Your Bishop Clips relay is working. Copy this page's address into Bishop Clips.", { headers: cors });
    const headers = {}; for (const h of PASS) if (request.headers.get(h)) headers[h] = request.headers.get(h);
    const small = Number(request.headers.get("content-length") || 0) < 6e7;   // big clips are streamed straight through
    const r = await fetch(to, small ? { method: "POST", headers, body: await request.arrayBuffer() } : { method: "POST", headers, body: request.body, duplex: "half" });
    return new Response(r.body, { status: r.status, headers: { ...cors, "Content-Type": r.headers.get("content-type") || "application/json" } });
  }
};
