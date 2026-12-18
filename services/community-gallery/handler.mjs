import { Problem, checkInput, commit, read, snapshot, write } from "./registry.mjs";
import { MAX_BYTES } from "./public/package.js";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "1800",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
function result(value, status = 200, extra = {}) {
  return Response.json(value, { status, headers: { ...headers, ...extra } });
}
async function parse(req) {
  if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
    throw new Problem("format", 415);
  if (!req.body) throw new Problem("invalid");
  if (Number(req.headers.get("content-length")) > MAX_BYTES) throw new Problem("size", 413);
  const parts = [];
  let size = 0;
  for await (const part of req.body) {
    size += part.byteLength;
    if (size > MAX_BYTES) throw new Problem("size", 413);
    parts.push(part);
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)));
  } catch {
    throw new Problem("invalid");
  }
}

export function galleryHandler(db) {
  return async function handle(request) {
    try {
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
      if (request.method === "GET") {
        const { state } = await snapshot(db);
        const payload = read(state, url.searchParams);
        if (payload.format === "t3-dashboard")
          return result(payload, 200, {
            "Content-Disposition": 'attachment; filename="community-starters.t3dashboard.json"',
          });
        return result(payload);
      }
      if (request.method !== "POST")
        return result({ error: "method" }, 405, { Allow: "GET, POST, OPTIONS" });
      if (url.search) throw new Problem("invalid");
      const key = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!key) throw new Problem("owner", 403);
      const input = await parse(request);
      checkInput(input);
      const ip =
        request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim().slice(0, 64) ||
        "local";
      const payload = await commit(db, (state) => write(state, input, key, ip));
      return result(payload);
    } catch (error) {
      if (error instanceof Problem) return result({ error: error.code }, error.status);
      // Never echo request bodies, credentials, storage errors or internal file addresses.
      return result({ error: "unavailable" }, 503);
    }
  };
}
