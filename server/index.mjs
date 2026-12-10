// «پرنده‌های من»: the family's own small server. One Node process, no npm packages: it serves app/ and an API under /api/.
// Phones sign in with a name and a password only; the server keeps the shared data and merges every phone's changes the
// same way store.js does (each record's newer `u` wins, deletes stay as tombstones), so two phones can never overwrite
// each other's work. Run: node server/index.mjs   (PORT, DATA_DIR from the environment)
//
// Data dir (back it up as one folder):  db.json   { rev, data: { <collection>: { <id>: record } } }  records carry `s` (rev)
//                                       auth.json { users: { <id>: { salt, hash, fails, lockUntil } }, sessions: { <sha256(token)>: { user, exp } } }
//                                       photos/<id>.jpg
// Both JSON files are written atomically (temp file + rename).
//
// API (JSON unless said otherwise; «auth» = header Authorization: Bearer <token>)
//   GET  /api/state                      → { users: bool (does any user exist), me: user | null }
//   POST /api/signup  { name, pass }     → { token, user }      only while the server has no user (the first-run screen)
//   POST /api/login   { name, pass }     → { token, user } | 401 | 429 { until } (10 wrong passwords lock a name for 15 min)
//   POST /api/logout                     auth
//   POST /api/users   { name, pass }     auth → { user }        add a person (everyone sees and edits everything)
//   POST /api/password { id, pass }      auth                   set anyone's password (own or another person's)
//   POST /api/sync    { since, changes: { col: { id: rec } } }   auth → { rev, changes: { col: { id: rec } }, kept: [col/id] }
//        the server takes each change whose `u` is newer than its copy, then returns every record changed after `since`
//        plus its own copy of any change it did not take (`kept`), so the phone drops what lost
//   PUT  /api/photos/<id>  (image/jpeg body)   auth          GET /api/photos/<id>  auth → image/jpeg
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP = path.join(ROOT, "app");
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, "data"));
const PORT = +process.env.PORT || 3000;
const COLS = ["birds", "plans", "feeds", "health", "doses", "users", "settings", "lists", "meds", "water"];
const YEAR = 365 * 864e5, LOCK_AFTER = 10, LOCK_MS = 15 * 60e3;

fs.mkdirSync(path.join(DATA, "photos"), { recursive: true });
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")); } catch { return d; } };
let db = readJson("db.json", { rev: 0, data: {} }); for (const c of COLS) db.data[c] ||= {};
let auth = readJson("auth.json", { users: {}, sessions: {} });
// atomic writes, one at a time per file, the latest state always wins
const writers = {};
function save(file, obj) {
  const w = writers[file] ||= { busy: false, again: false };
  if (w.busy) { w.again = true; return; }
  w.busy = true;
  (async () => { do { w.again = false; const tmp = path.join(DATA, `.${file}.${process.pid}.tmp`);
    await fsp.writeFile(tmp, JSON.stringify(obj)); await fsp.rename(tmp, path.join(DATA, file)); } while (w.again); w.busy = false; })()
    .catch(e => { w.busy = false; console.error("write", file, e); });
}
const saveDb = () => save("db.json", db), saveAuth = () => save("auth.json", auth);

// ---------- people ----------
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString("hex").slice(0, 5);
const normName = n => String(n || "").trim().replace(/\s+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک");
const latinDigits = s => String(s ?? "").replace(/[۰-۹]/g, c => "۰۱۲۳۴۵۶۷۸۹".indexOf(c)).replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c));
const pw = p => latinDigits(p); // a password typed with Persian digits works the same as with Latin ones
const scrypt = (pass, salt) => new Promise((ok, bad) => crypto.scrypt(pw(pass), salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => e ? bad(e) : ok(k.toString("hex"))));
const users = () => Object.values(db.data.users).filter(u => !u.del);
const byName = n => users().find(u => normName(u.name) === normName(n));
const pub = u => u && { id: u.id, name: u.name, off: !!u.off };
const tokHash = t => crypto.createHash("sha256").update(String(t)).digest("hex");
function stamp(col, rec) { db.rev++; const r = { ...rec, s: db.rev }; db.data[col][r.id] = r; return r; }
async function makeUser(name, pass, by) {
  name = normName(name); if (!name || !String(pass || "")) throw Object.assign(new Error("name and password needed"), { code: 400 });
  if (byName(name)) throw Object.assign(new Error("name taken"), { code: 409 });
  const id = newId(), salt = crypto.randomBytes(16).toString("hex");
  auth.users[id] = { salt, hash: await scrypt(pass, salt), fails: 0, lockUntil: 0 };
  const u = stamp("users", { id, name, u: Date.now(), by: by || id }); saveDb(); saveAuth(); return u;
}
function session(uid) { const t = crypto.randomBytes(32).toString("hex"); auth.sessions[tokHash(t)] = { user: uid, exp: Date.now() + YEAR }; saveAuth(); return t; }
function whoIs(req) {
  const t = (req.headers.authorization || "").replace(/^Bearer\s+/i, ""); if (!t) return null;
  const s = auth.sessions[tokHash(t)]; if (!s || s.exp < Date.now()) return null;
  const u = db.data.users[s.user]; return u && !u.del && !u.off ? u : null;
}

// ---------- sync: the newer copy of each record wins ----------
const strip = r => { const { s, ...x } = r; return x; };
function syncIn(changes, uid) {
  const kept = [];
  for (const c of COLS) for (const [id, rec] of Object.entries((changes || {})[c] || {})) {
    if (!rec || typeof rec !== "object" || String(id).length > 64) continue;
    const cur = db.data[c][id];
    // people are made and renamed through /api/users; a phone may only switch someone off or on, or rename
    if (c === "users") { if (!cur || rec.del) { kept.push(c + "/" + id); continue; } if ((+rec.u || 0) > (cur.u || 0)) stamp(c, { ...strip(cur), name: normName(rec.name) || cur.name, off: !!rec.off, u: +rec.u, by: rec.by || uid }); else kept.push(c + "/" + id); continue; }
    if (!cur || (+rec.u || 0) > (cur.u || 0)) stamp(c, { ...rec, id, u: +rec.u || Date.now() });
    else kept.push(c + "/" + id);
  }
  return kept;
}
function since(rev) {
  const out = {}; for (const c of COLS) for (const [id, r] of Object.entries(db.data[c])) if ((r.s || 0) > rev) (out[c] ||= {})[id] = strip(r);
  return out;
}

// ---------- http ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8" };
const send = (res, code, body, type = "application/json") => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }); res.end(type === "application/json" ? JSON.stringify(body) : body); };
async function body(req, max) {
  const parts = []; let n = 0;
  for await (const ch of req) { n += ch.length; if (n > max) throw Object.assign(new Error("too big"), { code: 413 }); parts.push(ch); }
  return Buffer.concat(parts);
}
const json = async req => { try { return JSON.parse((await body(req, 25e6)).toString("utf8") || "{}"); } catch (e) { throw e.code ? e : Object.assign(new Error("bad json"), { code: 400 }); } };
const photoPath = id => /^[A-Za-z0-9_-]{1,64}$/.test(id) ? path.join(DATA, "photos", id + ".jpg") : null;

async function api(req, res, p) {
  const me = whoIs(req);
  if (p === "/api/state" && req.method === "GET") return send(res, 200, { users: users().length > 0, me: pub(me) });
  if (p === "/api/signup" && req.method === "POST") {
    const b = await json(req); if (users().length) return send(res, 403, { error: "server has users" });
    const u = await makeUser(b.name, b.pass); return send(res, 200, { token: session(u.id), user: pub(u) }); }
  if (p === "/api/login" && req.method === "POST") {
    const b = await json(req), u = byName(b.name), a = u && auth.users[u.id];
    if (!u || !a || u.off) { await scrypt(b.pass || "", "x".repeat(32)); return send(res, 401, { error: "wrong" }); } // same time either way
    if (a.lockUntil > Date.now()) return send(res, 429, { error: "locked", until: a.lockUntil });
    if ((await scrypt(b.pass || "", a.salt)) !== a.hash) { a.fails = (a.fails || 0) + 1; if (a.fails >= LOCK_AFTER) { a.lockUntil = Date.now() + LOCK_MS; a.fails = 0; } saveAuth(); return send(res, 401, { error: "wrong" }); }
    a.fails = 0; a.lockUntil = 0; return send(res, 200, { token: session(u.id), user: pub(u) }); }
  if (!me) return send(res, 401, { error: "sign in" });
  if (p === "/api/logout" && req.method === "POST") { delete auth.sessions[tokHash((req.headers.authorization || "").replace(/^Bearer\s+/i, ""))]; saveAuth(); return send(res, 200, {}); }
  if (p === "/api/users" && req.method === "POST") { const b = await json(req); const u = await makeUser(b.name, b.pass, me.id); return send(res, 200, { user: pub(u) }); }
  if (p === "/api/password" && req.method === "POST") {
    const b = await json(req), u = db.data.users[b.id]; if (!u || u.del || !String(b.pass || "")) return send(res, 400, { error: "bad" });
    const salt = crypto.randomBytes(16).toString("hex"); auth.users[u.id] = { salt, hash: await scrypt(b.pass, salt), fails: 0, lockUntil: 0 };
    // the other phones of that person stay signed in, except when someone else changed it: then sign them out everywhere
    if (u.id !== me.id) for (const [k, s] of Object.entries(auth.sessions)) if (s.user === u.id) delete auth.sessions[k];
    saveAuth(); return send(res, 200, {}); }
  if (p === "/api/sync" && req.method === "POST") {
    const b = await json(req), rev0 = db.rev, kept = syncIn(b.changes, me.id), from = Math.max(0, +b.since || 0);
    if (db.rev !== rev0) saveDb();
    const out = since(from > db.rev ? 0 : from); // a phone that saw a newer rev (server data restored) starts over
    for (const k of kept) { const [c, id] = k.split("/"); const r = db.data[c][id]; if (r) (out[c] ||= {})[id] = strip(r); }
    return send(res, 200, { rev: db.rev, changes: out, kept }); }
  const m = /^\/api\/photos\/([^/]+)$/.exec(p);
  if (m) { const f = photoPath(m[1]); if (!f) return send(res, 400, { error: "bad id" });
    if (req.method === "PUT") { if (!fs.existsSync(f)) { const b = await body(req, 15e6); const tmp = f + ".tmp"; await fsp.writeFile(tmp, b); await fsp.rename(tmp, f); } else await body(req, 15e6); return send(res, 200, {}); }
    if (req.method === "GET") { if (!fs.existsSync(f)) return send(res, 404, { error: "no photo" }); res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" }); return fs.createReadStream(f).pipe(res); } }
  return send(res, 404, { error: "no such api" });
}
function file(req, res, p) {
  let f = path.normalize(path.join(APP, decodeURIComponent(p)));
  if (!f.startsWith(APP)) return send(res, 403, "no", "text/plain");
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f) || /(^|\/)(tests?)\//.test(path.relative(APP, f))) return send(res, 404, "not found", "text/plain");
  res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
  fs.createReadStream(f).pipe(res);
}
const server = http.createServer(async (req, res) => {
  try { const p = new URL(req.url, "http://x").pathname;
    if (p.startsWith("/api/")) return await api(req, res, p);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "no", "text/plain");
    return file(req, res, p);
  } catch (e) { if (!res.headersSent) send(res, e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.code ? e.message : "server error" }); if (!e.code) console.error(e); }
});
server.listen(PORT, () => console.log(`birds server on :${PORT}, data in ${DATA}`));
// on stop: the last state, written the same safe way (temp file + rename), so a kill mid-write never leaves half a file
const saveNow = (file, obj) => { const tmp = path.join(DATA, `.${file}.${process.pid}.exit.tmp`); fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, path.join(DATA, file)); };
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { try { saveNow("db.json", db); saveNow("auth.json", auth); } catch (e) { console.error("exit save", e); } process.exit(0); });
