// run: node app/tests/sealed.test.mjs — GitHub stand-in (birds-data private + birds public, branch pages) + 6 phones in headless Chrome → store.js with the sealed key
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
}).listen(3091);
const B = "http://127.0.0.1:3091";
const prof = fs.mkdtempSync(SP + "/ch3-");
const ch = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--disable-gpu", "--user-data-dir=" + prof, "--remote-debugging-port=9391", "about:blank"], { stdio: "ignore" });
let v; for (let i = 0; i < 50 && !v; i++) { await new Promise(r => setTimeout(r, 200)); try { v = await (await fetch("http://127.0.0.1:9391/json/version")).json(); } catch {} }
const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const W = new Map(), errs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && W.has(m.id)) { W.get(m.id)(m); W.delete(m.id); } if (m.method === "Runtime.exceptionThrown") errs.push(m.params.exceptionDetails.exception?.description || "err"); if (m.method === "Runtime.consoleAPICalled") log.push({ console: JSON.stringify(m.params.args.map(a => a.value)) }); };
const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; W.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
async function phone() {
  const ctx = (await send("Target.createBrowserContext", {})).result.browserContextId;
  const { result: { targetId } } = await send("Target.createTarget", { url: B + "/t.html", browserContextId: ctx });
  const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId); await new Promise(r => setTimeout(r, 400));
  const ev = async (code) => { const r = await send("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.result.exceptionDetails) return { THROWN: r.result.exceptionDetails.exception?.description }; return r.result.result.value; };
  await ev(`localStorage.setItem("birds.testApi","${B}/data");localStorage.setItem("birds.testKeysApi","${B}/keys");localStorage.setItem("birds.testKeysPage","${B}/page/keys.json");
    window.S=await import("/app/js/store.js"); await S.init(); window.E=async p=>{try{return await p}catch(e){return {code:e.code,status:e.status,msg:e.message}}};`);
  return ev;
}
const db = () => JSON.parse(files.data["db.json"].buf); const keys = () => JSON.parse(files.keys["keys.json"].buf);
const idbTok = `return await new Promise(r=>{const o=indexedDB.open("birds");o.onsuccess=()=>{const g=o.result.transaction("kv").objectStore("kv").get("tok");g.onsuccess=()=>r(g.result||"")}})`;
const lsDump = `return JSON.stringify({...localStorage})`;

const A = await phone();
ok("fresh: needsSetup", await A(`return S.needsSetup() && !S.hasUsers() && !S.me()`));
await A(`S.save("birds",{name:"زرد",cage:"1"})`);
ok("setup weak pass refused", (await A(`return E(S.setup("${KEY_A}","علی","1234567"))`)).code === "weak");
ok("setup letters-only refused", (await A(`return E(S.setup("${KEY_A}","علی","abcdefgh"))`)).code === "weak");
ok("setup bad key → data", (await A(`return E(S.setup("nope","علی","pass1234"))`)).code === "data");
const rD = await A(`return E(S.setup("${KEY_D}","علی","pass1234"))`);
ok("setup data-only key → keys, nothing kept", rD.code === "keys" && !(await A(`return S.info().connected`)) && !files.keys["keys.json"], rD);
const u1 = await A(`const u=await S.setup("${KEY_A}"," علی ","pass1234"); return {u, me:S.me()&&S.me().name, st:S.info().status}`);
ok("setup ok, signed in, synced", u1.me === "علی" && u1.st === "ok", u1);
ok("db.json: bird + owner record", Object.values(db().birds).some(b => b.name === "زرد") && db().users[u1.u.id]?.name === "علی");
const k1 = keys(); ok("keys.json: tok + 1 blob {name,uid,salt,iv,ct}", k1.tok && Object.keys(k1.users).length === 1 && ["name", "uid", "salt", "iv", "ct"].every(x => k1.users[u1.u.id][x]));
ok("token sealed in IndexedDB", (await A(idbTok)) === KEY_A);
const B1 = await phone();
ok("other phone: setup again → exists", (await B1(`return E(S.setup("${KEY_A}","x","pass12345"))`)).code === "exists");
ok("other phone: not set up any more, names()", await B1(`return !S.needsSetup() && S.names().join()==="علی"`));
ok("addUser weak", (await A(`return E(S.addUser("مریم","abc"))`)).code === "weak");
const m = await A(`return S.addUser("مریم","abc12345")`);
ok("addUser ok", m && m.id && Object.keys(keys().users).length === 2, m);
ok("addUser same name (Arabic ye) → taken", (await A(`return E(S.addUser("مريم","xyz98765"))`)).code === "taken");
ok("not signed in: addUser → signin", (await B1(`return E(S.addUser("x","abc12345"))`)).code === "signin");
ok("login wrong password → null", (await B1(`return await S.login("مریم","abc12346")`)) === null);
ok("login unknown → null", (await B1(`return await S.login("کسی","abc12345")`)) === null);
const lb = await B1(`const u=await S.login("مريم","abc۱۲۳۴۵"); await S.sync(); return {id:u&&u.id, me:S.me()&&S.me().name, birds:S.all("birds").length, st:S.info().status}`);
ok("login (Arabic ye + Persian digits) → synced", lb.id === m.id && lb.me === "مریم" && lb.birds === 1 && lb.st === "ok", lb);
await B1(`S.save("feeds",{bird:"x",day:1}); await S.sync()`); await A(`await S.sync()`);
ok("by = who changed it", await A(`return S.all("feeds")[0].by==="${m.id}"`));
// photo across phones
const ph = await A(`const c=document.createElement("canvas");c.width=40;c.height=30;c.getContext("2d").fillRect(0,0,9,9);const b=await new Promise(r=>c.toBlob(r,"image/png"));const id=await S.addPhoto(new File([b],"a.png",{type:"image/png"}));await S.sync();return id`);
ok("photo up + other phone gets it", !!files.data[`photos/${ph}.jpg`] && (await B1(`return (await S.photoUrl("${ph}")).startsWith("blob:")`)));
// Pages fallback when the API refuses (rate limit)
page = files.keys["keys.json"].buf; rateLimit = true;
const C = await phone();
ok("rate-limited API: Pages copy → login", (await C(`const u=await S.login("علی","pass1234"); return u&&u.name`)) === "علی");
rateLimit = false;
// password change
await A(`await S.setPassword("${m.id}","newpass99")`);
const D = await phone();
ok("old password refused after change", (await D(`return await S.login("مریم","abc12345")`)) === null);
ok("new password works", (await D(`const u=await S.login("مریم","newpass99"); return u&&u.id`)) === m.id);
// key swap: old key revoked, A puts a new one in, B picks it up by itself
delete tokens[KEY_A]; tokens[KEY_B] = { data: 1, keys: 1 };
ok("signed-in setup(newKey) → true", (await A(`return await S.setup("${KEY_B}")`)) === true);
const sb = await B1(`S.save("birds",{name:"سبز"}); await S.sync(); return {st:S.info().status}`);
ok("other phone renews key by itself, sync ok", sb.st === "ok" && Object.values(db().birds).some(b => b.name === "سبز"), sb);
ok("renewed key in IndexedDB", (await B1(idbTok)) === KEY_B);
// remove a person
await A(`await S.removeUser("${m.id}")`); await A(`await S.sync()`);
ok("removeUser: blob gone, record off", !keys().users[m.id] && db().users[m.id].off === true);
const E2 = await phone();
ok("removed person can't sign in", (await E2(`return await S.login("مریم","newpass99")`)) === null);
// logout
const lo = await B1(`await S.logout(); return {c:S.info().connected, me:S.me()}`);
ok("logout: key forgotten", lo.c === false && lo.me === null && (await B1(idbTok)) === "");
// reminders (web push), with a stand-in PushManager: headless Chrome has no push service
const stub = perm => `window.SUBD=null; window.FAKE={endpoint:"https://push.example/abc",toJSON(){return{endpoint:this.endpoint,keys:{p256dh:"PUBKEY",auth:"AUTHKEY"}}},unsubscribe:async()=>{SUBD=null;return true}};
  Object.defineProperty(window,"Notification",{configurable:true,value:{permission:"default",requestPermission:async()=>{Notification.permission="${perm}";return "${perm}"}}});
  window.PushManager=window.PushManager||function(){};
  Object.defineProperty(navigator,"serviceWorker",{configurable:true,value:{ready:Promise.resolve({pushManager:{getSubscription:async()=>SUBD,subscribe:async o=>{window.KEYLEN=o.applicationServerKey.length;SUBD=FAKE;return FAKE}}})}});`;
ok("reminders: blocked → denied", (await A(stub("denied") + `return E(S.setReminders(true))`)).code === "denied");
const ron = await A(stub("granted") + `const r=await S.setReminders(true); await S.sync(); return {r, k:KEYLEN}`);
const uA = u1.u.id, subsOf = () => Object.values(db().subs || {});
ok("reminders on: subscribed with the 65-byte VAPID key, saved in subs + settings", ron.r.on && ron.r.person && ron.k === 65 && subsOf().some(x => !x.del && x.user === uA && x.endpoint === "https://push.example/abc" && x.keys.auth === "AUTHKEY") && db().settings["remind:" + uA].on === true, ron);
const roff = await A(`const r=await S.setReminders(false); await S.sync(); return {r, subd:SUBD}`);
ok("reminders off: unsubscribed, subs tombstone, person off", !roff.r.on && !roff.r.person && roff.subd === null && subsOf().every(x => x.del) && db().settings["remind:" + uA].on === false, roff);
ok("remind times: defaults, then saved", await A(`const a=S.remindTimes(); S.saveRemindTimes({water:"21:00",doses:{2:["07:30","19:30"]}}); await S.sync(); const b=S.remindTimes(); return a.water==="20:00"&&a.doses[2][1]==="20:00"&&b.water==="21:00"&&b.doses[2][0]==="07:30"&&b.doses[1][0]==="08:00"`) && db().settings.remind.water === "21:00");
await A(`await S.setReminders(true); await S.sync()`);
ok("on again", subsOf().some(x => !x.del && x.user === uA));
const loA = await A(`await S.logout(); return {c:S.info().connected, subd:SUBD}`);
ok("logout takes the phone's subscription away (synced first)", !loA.c && loA.subd === null && subsOf().every(x => x.del), subsOf());
// the plain key never outside IndexedDB
const all = JSON.stringify(Object.values(files.keys).map(x => x.buf.toString())) + JSON.stringify(Object.values(files.data).map(x => x.buf.toString("latin1")));
const lss = (await Promise.all([B1, C, D].map(p => p(lsDump)))).join();
const bodies = log.filter(x => x.body || x.console).map(x => (x.body || "") + (x.console || "")).join();
ok("key not in repo files / localStorage / request bodies / console", ![KEY_A, KEY_B].some(k => all.includes(k) || lss.includes(k) || bodies.includes(k)));
ok("no page errors", errs.length === 0, errs);
console.log(f ? `${f} FAILED` : "all passed");
ws.close(); ch.kill(); srv.close(); process.exit(f ? 1 : 0);
