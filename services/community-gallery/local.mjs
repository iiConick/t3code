import * as NodeHttp from "node:http";
import * as NodeFSP from "node:fs/promises";
import * as NodeStream from "node:stream";
import * as NodeCrypto from "node:crypto";
import { galleryHandler } from "./handler.mjs";

// Use only memory in local development. The private production store is never opened.
export function memory() {
  let copy = null;
  return {
    async load() {
      return structuredClone(copy);
    },
    async save(data, etag) {
      if ((copy?.etag ?? null) !== etag) return false;
      copy = { state: JSON.parse(data), etag: NodeCrypto.randomUUID() };
      return true;
    },
  };
}
const handler = galleryHandler(memory());
const files = new Map([
  ["index.html", "text/html"],
  ["gallery.css", "text/css"],
  ["gallery.js", "text/javascript"],
  ["package.js", "text/javascript"],
  ["mark.svg", "image/svg+xml"],
  ["inter.woff2", "font/woff2"],
  ["inter-license.txt", "text/plain"],
]);
const server = NodeHttp.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/api/gallery") {
      const request = new Request(url, {
        headers: req.headers,
        method: req.method,
        ...(["POST", "PUT"].includes(req.method)
          ? { body: NodeStream.Readable.toWeb(req), duplex: "half" }
          : {}),
      });
      const reply = await handler(request);
      res.writeHead(reply.status, Object.fromEntries(reply.headers));
      res.end(Buffer.from(await reply.arrayBuffer()));
      return;
    }
    const file =
      url.pathname === "/" || /^\/add-ons\/\d+$/.test(url.pathname)
        ? "index.html"
        : url.pathname.slice(1);
    if (!files.has(file)) {
      res.writeHead(404).end();
      return;
    }
    const bytes = await NodeFSP.readFile(new URL("./public/" + file, import.meta.url));
    res.writeHead(200, {
      "Content-Type": files.get(file) + "; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(bytes);
  } catch {
    res.writeHead(500).end();
  }
});
server.listen(Number(process.env.PORT ?? 4429), "127.0.0.1", () =>
  console.log("Local gallery on http://127.0.0.1:" + server.address().port),
);
