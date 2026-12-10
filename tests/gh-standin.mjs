// tab ۲ test helper: one local HTTP server that is both the app's address and a stand-in for GitHub, so the store talks to
// it on the same origin (no CORS). /gh/data = private LEON-Gold/birds-data (branch main), /gh/keys = public LEON-Gold/birds
// (branch pages), /gh/page/keys.json = the copy GitHub Pages serves. Every request is logged (method, path, auth header).
//   const G = standIn({ root, port, keys: { "<token>": { data: 1, keys: 1 } }, pages: { "/__store.html": "<html…>" } })
//   G.files.data["db.json"] / G.files.keys["keys.json"] → { buf, sha }     G.log → [{ m, p, auth, body }]     G.close()
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };
const sha1 = b => crypto.createHash("sha1").update(b).digest("hex");

export function standIn({ root, port, keys, pages = {} }) {
  const files = { data: {}, keys: {} }, log = [];
  const server = http.createServer(async (q, r) => {
    const u = new URL(q.url, "http://x"), p = decodeURIComponent(u.pathname); let body = ""; for await (const c of q) body += c;
    const auth = (q.headers.authorization || "").replace(/^Bearer /, "");
    if (p.startsWith("/gh/")) log.push({ m: q.method, p, auth, body });
    const send = (st, j, h = {}) => { r.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store", ...h }); r.end(j === undefined ? "" : typeof j === "string" || Buffer.isBuffer(j) ? j : JSON.stringify(j)); };
    if (pages[p]) return send(200, pages[p], { "Content-Type": "text/html; charset=utf-8" });
    if (p === "/gh/page/keys.json") { const x = files.keys["keys.json"]; return x ? send(200, x.buf) : send(404, { message: "Not Found" }); }
    const m = p.match(/^\/gh\/(data|keys)(?:\/(contents|git\/blobs)\/(.+))?$/);
    if (m) {
      const [, repo, kind, fp] = m, t = keys[auth];
      if (auth && !t) return send(401, { message: "Bad credentials" });
      if (repo === "data" && !(t && t.data)) return send(404, { message: "Not Found" }); // private repo
      if (!kind) return send(200, { name: repo, permissions: { push: !!(t && (repo === "data" ? t.data : t.keys)) } });
      const want = repo === "data" ? "main" : "pages";
      if (kind === "git/blobs") { const x = Object.values(files[repo]).find(f => f.sha === fp); return x ? send(200, { sha: x.sha, encoding: "base64", content: x.buf.toString("base64") }) : send(404); }
      if (q.method === "GET") { if ((u.searchParams.get("ref") || want) !== want) return send(404);
        const x = files[repo][fp]; if (!x) return send(404, { message: "Not Found" });
        if (/raw/.test(q.headers.accept || "")) return send(200, x.buf, { "Content-Type": "application/octet-stream" });
        const et = '"' + x.sha + '"'; if (q.headers["if-none-match"] === et) return send(304);
        return send(200, { sha: x.sha, encoding: "base64", content: x.buf.toString("base64") }, { ETag: et }); }
      if (q.method === "PUT") { if (!t || !(repo === "data" ? t.data : t.keys)) return send(repo === "keys" ? 403 : 404, { message: "Resource not accessible by personal access token" });
        const j = JSON.parse(body); if ((j.branch || want) !== want) return send(422); const x = files[repo][fp];
        if (x && j.sha !== x.sha) return send(x && !j.sha ? 422 : 409, { message: "sha" });
        const buf = Buffer.from(j.content, "base64"); files[repo][fp] = { buf, sha: sha1(buf) }; return send(x ? 200 : 201, { content: { sha: sha1(buf) } }); }
      return send(405);
    }
    // the app's own files (never the tests)
    const f = path.join(root, p === "/" ? "index.html" : p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory() || p.includes("/tests/")) return send(404, "", { "Content-Type": "text/plain" });
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); r.end(fs.readFileSync(f));
  }).listen(port);
  const base = `http://127.0.0.1:${port}`;
  // localStorage lines that point store.js at this stand-in (set before the page's scripts run)
  const boot = `localStorage.setItem('birds.testApi','${base}/gh/data');localStorage.setItem('birds.testKeysApi','${base}/gh/keys');localStorage.setItem('birds.testKeysPage','${base}/gh/page/keys.json');`;
  return { files, log, base, boot, server, close: () => new Promise(r => server.close(r)), json: (repo, f) => { const x = files[repo][f]; return x ? JSON.parse(x.buf.toString()) : null; } };
}
