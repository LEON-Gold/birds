// run: node app/tests/bio.test.mjs — Face ID / Touch ID (WebAuthn) in store.js on Chrome virtual authenticators, with PRF and without; GitHub stand-in
import { spawn } from "node:child_process"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import os from "node:os"; import { fileURLToPath } from "node:url";
const SP = os.tmpdir(), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let f = 0; const ok = (n, c, x = "") => { console.log((c ? "ok   " : "FAIL ") + n + (c ? "" : "  " + JSON.stringify(x))); if (!c) f++; };
const KEY_A = "github_pat_AAAA_secret_owner_key_1", KEY_B = "github_pat_BBBB_secret_new_key_2", KEY_D = "github_pat_DDDD_data_only";
const tokens = { [KEY_A]: { data: 1, keys: 1 }, [KEY_D]: { data: 1, keys: 0 } };
const files = { data: {}, keys: {} }; // path → { buf, sha }
let page = null, rateLimit = false; const log = [];
const sha = b => crypto.createHash("sha1").update(b).digest("hex");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const srv = http.createServer(async (q, r) => {
  const u = new URL(q.url, "http://x"); let body = ""; for await (const c of q) body += c; log.push({ m: q.method, p: u.pathname, body });
  const send = (st, j, h = {}) => { r.writeHead(st, { "Content-Type": "application/json", ...h }); r.end(j === undefined ? "" : typeof j === "string" || Buffer.isBuffer(j) ? j : JSON.stringify(j)); };
  if (u.pathname === "/t.html") return send(200, "<!doctype html><meta charset=utf-8><title>t</title>", { "Content-Type": "text/html; charset=utf-8" });
  if (u.pathname.startsWith("/app/")) { const p = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(p)) return send(404); return send(200, fs.readFileSync(p), { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" }); }
  if (u.pathname === "/page/keys.json") return page ? send(200, page) : send(404, { message: "Not Found" });
  const m = u.pathname.match(/^\/(data|keys)(?:\/(contents|git\/blobs)\/(.+))?$/); if (!m) return send(404);
  const [, repo, kind, fp] = m, auth = (q.headers.authorization || "").replace(/^Bearer /, ""), t = tokens[auth];
  if (auth && !t) return send(401, { message: "Bad credentials" });
  if (repo === "data" && !t) return send(404, { message: "Not Found" });           // private repo
  if (repo === "data" && !t.data) return send(404, { message: "Not Found" });
  if (!kind) return send(200, { name: repo, permissions: { push: true } });
  if (repo === "keys" && !auth && rateLimit) return send(403, { message: "API rate limit exceeded" });
  const want = repo === "data" ? "main" : "pages";
  if (q.method === "GET") { if ((u.searchParams.get("ref") || want) !== want) return send(404);
    const x = files[repo][fp]; if (!x) return send(404, { message: "Not Found" });
    if (/raw/.test(q.headers.accept || "")) return send(200, x.buf, { "Content-Type": "application/octet-stream" });
    const et = '"' + x.sha + '"'; if (q.headers["if-none-match"] === et) return send(304);
    return send(200, { sha: x.sha, encoding: "base64", content: x.buf.toString("base64") }, { ETag: et }); }
  if (q.method === "PUT") { if (!t || (repo === "keys" && !t.keys)) return send(repo === "keys" ? 403 : 404, { message: "Resource not accessible by personal access token" });
    const j = JSON.parse(body); if ((j.branch || want) !== want) return send(422); const x = files[repo][fp];
    if (x && j.sha !== x.sha) return send(x && !j.sha ? 422 : 409, { message: "sha" });
    const buf = Buffer.from(j.content, "base64"); files[repo][fp] = { buf, sha: sha(buf) }; return send(x ? 200 : 201, { content: { sha: sha(buf) } }); }
  send(405);
}).listen(3094);
const B = "http://localhost:3094";
const prof = fs.mkdtempSync(SP + "/bio-");
const ch = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--disable-gpu", "--user-data-dir=" + prof, "--remote-debugging-port=9394", "about:blank"], { stdio: "ignore" });
let v; for (let i = 0; i < 50 && !v; i++) { await new Promise(r => setTimeout(r, 200)); try { v = await (await fetch("http://127.0.0.1:9394/json/version")).json(); } catch {} }
const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const W = new Map(), errs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && W.has(m.id)) { W.get(m.id)(m); W.delete(m.id); } if (m.method === "Runtime.exceptionThrown") errs.push(m.params.exceptionDetails.exception?.description || "err"); if (m.method === "Runtime.consoleAPICalled") log.push({ console: JSON.stringify(m.params.args.map(a => a.value)) }); };
const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; W.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
async function phone(hasPrf) {
  const ctx = (await send("Target.createBrowserContext", {})).result.browserContextId;
  const { result: { targetId } } = await send("Target.createTarget", { url: B + "/t.html", browserContextId: ctx });
  const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId); await send("Page.enable", {}, sessionId); await send("WebAuthn.enable", { enableUI: false }, sessionId);
  const au = await send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf } }, sessionId);
  if (au.error) throw new Error(JSON.stringify(au.error));
  const authenticatorId = au.result.authenticatorId;
  await new Promise(r => setTimeout(r, 400));
  const ev = async (code) => { const r = await send("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (r.result.exceptionDetails) return { THROWN: r.result.exceptionDetails.exception?.description }; return r.result.result.value; };
  const boot = () => ev(`localStorage.setItem("birds.testApi","${B}/data");localStorage.setItem("birds.testKeysApi","${B}/keys");localStorage.setItem("birds.testKeysPage","${B}/page/keys.json");
    window.S=await import("/app/js/store.js"); await S.init(); window.LOCKS=0; S.subscribe(w=>{if(w==="lock")LOCKS++}); window.E=async p=>{try{return await p}catch(e){return {code:e.code,status:e.status,msg:e.message}}};`);
  await boot();
  ev.reopen = async () => { await send("Page.reload", {}, sessionId); await new Promise(r => setTimeout(r, 1200)); await boot(); };
  ev.uv = ok => send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: ok }, sessionId);
  return ev;
}
const keys = () => JSON.parse(files.keys["keys.json"].buf);
const kv = k => `return await new Promise(r=>{const o=indexedDB.open("birds");o.onsuccess=()=>{const g=o.result.transaction("kv").objectStore("kv").get("${k}");g.onsuccess=()=>r(g.result===undefined?null:g.result)}})`;

// ---- PRF phone: the owner
const A = await phone(true);
const u0 = await A(`return (await S.setup("${KEY_A}","علی","pass1234")).id`);
ok("signed in, bio off", (await A(`return S.bio().on===false && await S.bioSupported()`)) === true);
ok("not signed in: enableBio → signin", (await (await phone(true))(`return E(S.enableBio())`)).code === "signin");
const en = await A(`return await S.enableBio()`);
ok("enableBio → prf", en === "prf", en);
const bA = await A(`return S.bio()`);
ok("bio(): on, prf, canLogin me", bA.on && bA.mode === "prf" && bA.canLogin.length === 1 && bA.canLogin[0].uid === u0, bA);
ok("bio box in IndexedDB holds no plain key", !JSON.stringify(await A(kv("bio"))).includes(KEY_A));
await A.reopen();
ok("reopen → needsUnlock", await A(`return S.needsUnlock()`));
ok("unlock with Face ID", (await A(`return await S.unlock()`)) === true && !(await A(`return S.needsUnlock()`)));
await A(`S.lock()`); ok("lock() → locked + 'lock' event", await A(`return S.needsUnlock() && LOCKS===1`));
await A(`await S.unlock()`);
await A(`await S.logout()`);
ok("after logout: signed out, prf entry kept", await A(`return !S.me() && !S.info().connected && S.bio().canLogin.length===1`));
const bl = await A(`const u=await S.bioLogin(); await S.sync(); return {id:u&&u.id, st:S.info().status, lock:S.needsUnlock()}`);
ok("bioLogin with no password → signed in + synced", bl.id === u0 && bl.st === "ok" && !bl.lock, bl);
await A(`await S.setPassword("${u0}","another77")`); await A(`await S.logout()`);
ok("password changed → bioLogin still works", (await A(`const u=await S.bioLogin(); return u&&u.id`)) === u0);
// new GitHub key while the bio box holds the old one
tokens[KEY_B] = { data: 1, keys: 1 }; await A(`await S.setup("${KEY_B}")`); delete tokens[KEY_A]; await A(`await S.logout()`);
const nk = await A(`const u=await S.bioLogin(); await S.sync(); return {id:u&&u.id, st:S.info().status}`);
ok("old key in the box → takes the new one from keys.json, sync ok", nk.id === u0 && nk.st === "ok", nk);
ok("box re-sealed with the new key", (await A(kv("tok"))) === KEY_B);
await A(`await S.disableBio()`); ok("disableBio", await A(`return !S.bio().on && S.bio().people.length===0`));
await A(`await S.enableBio()`);
// ---- people for the other phones
const mId = await A(`return (await S.addUser("مریم","abc12345")).id`), rId = await A(`return (await S.addUser("رضا","rez12345")).id`);
// ---- phone without PRF: «gate» mode
const G = await phone(false);
await G(`await S.login("مریم","abc12345")`);
ok("no PRF → gate", (await G(`return await S.enableBio()`)) === "gate" && (await G(`return S.bio().canLogin.length`)) === 0);
await G.reopen();
ok("gate: reopen → locked, Face ID unlocks", (await G(`return S.needsUnlock()`)) && (await G(`return await S.unlock()`)) === true);
await G(`await S.logout()`);
ok("gate: logout forgets bio, bioLogin → null", (await G(`return S.bio().people.length===0 && (await S.bioLogin())===null`)));
await G(`await S.login("مریم","abc12345"); await S.enableBio()`);
await A(`await S.removeUser("${mId}"); await S.sync()`); await G(`await S.sync()`);
ok("gate: person removed → bio gone", await G(`return S.bio().people.length===0 && !S.bio().on`));
// ---- PRF phone of a person who is then removed
const C = await phone(true);
await C(`await S.login("رضا","rez12345"); await S.enableBio(); await S.logout()`);
ok("prf: rezā can bio-login", (await C(`const u=await S.bioLogin(); await S.logout(); return u&&u.id`)) === rId);
await A(`await S.removeUser("${rId}")`);
ok("prf: removed from keys.json → bioLogin refused", (await C(`return await S.bioLogin()`)) === null && (await C(`return S.info().connected`)) === false);
// ---- face not recognised (last: Chrome's virtual authenticator refuses everything after one failed check)
const F = await phone(true);
await F(`await S.login("علی","another77"); await S.enableBio(); S.lock()`); await F.uv(false);
ok("face not recognised → stays locked", (await F(`return await S.unlock()`)) === false && await F(`return S.needsUnlock()`));
await F(`await S.logout()`);
ok("face not recognised → bioLogin null, still signed out", (await F(`return (await S.bioLogin())===null && !S.info().connected`)));
ok("no page errors", errs.length === 0, errs);
console.log(f ? `${f} FAILED` : "all passed");
ws.close(); ch.kill(); srv.close(); process.exit(f ? 1 : 0);
