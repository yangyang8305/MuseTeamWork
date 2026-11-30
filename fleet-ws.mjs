// fleet-ws: shared workspace file service for the Muse fleet.
// Runs on the user's always-on device (same box as GhostBus).
// All fleet members reach it over the tailnet with a shared token.
// API:
//   GET    /list?dir=<rel>      -> JSON [{name, type, size}]
//   GET    /files/<rel path>    -> raw bytes
//   PUT    /files/<rel path>    -> write raw body (creates dirs)
//   DELETE /files/<rel path>    -> delete file
// Auth: header x-fleet-token must match FLEET_WS_TOKEN.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.env.FLEET_WS_ROOT || "/home/radxa/fleet-workspace";
const PORT = Number(process.env.FLEET_WS_PORT || 8378);
const TOKEN = process.env.FLEET_WS_TOKEN || "";
if (!TOKEN) { console.error("FLEET_WS_TOKEN required"); process.exit(1); }
fs.mkdirSync(ROOT, { recursive: true });

function resolveSafe(rel) {
  const p = path.resolve(ROOT, "." + path.sep + rel);
  if (p !== ROOT && !p.startsWith(ROOT + path.sep)) return null;
  return p;
}

const server = http.createServer((req, res) => {
  if (req.headers["x-fleet-token"] !== TOKEN) {
    res.writeHead(403, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "bad token" }));
  }
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/list" && req.method === "GET") {
    const dir = resolveSafe(url.searchParams.get("dir") || ".");
    if (!dir || !fs.existsSync(dir)) { res.writeHead(404); return res.end('{"error":"no dir"}'); }
    const items = fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
      const full = path.join(dir, e.name);
      return { name: e.name, type: e.isDirectory() ? "dir" : "file",
               size: e.isFile() ? fs.statSync(full).size : null };
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(items));
  }
  if (url.pathname.startsWith("/files/")) {
    const rel = decodeURIComponent(url.pathname.slice("/files/".length));
    const p = resolveSafe(rel);
    if (!p) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    if (req.method === "GET") {
      if (!fs.existsSync(p)) { res.writeHead(404); return res.end('{"error":"not found"}'); }
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      return fs.createReadStream(p).pipe(res);
    }
    if (req.method === "PUT") {
      const chunks = [];
      let size = 0;
      req.on("data", (c) => { size += c.length; if (size > 50 * 1024 * 1024) req.destroy(); chunks.push(c); });
      req.on("end", () => {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, Buffer.concat(chunks));
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ written: rel, size }));
      });
      return;
    }
    if (req.method === "DELETE") {
      if (fs.existsSync(p)) fs.unlinkSync(p);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ deleted: rel }));
    }
  }
  res.writeHead(404);
  res.end('{"error":"no route"}');
});
server.listen(PORT, "0.0.0.0", () => console.log("fleet-ws on", PORT, "root", ROOT));
