// «پرنده‌های من», the sealed GitHub key (tab ۲'s own checks on tab ۱'s store.js): a local stand-in for GitHub and several
// «phones» (separate Chrome profiles). The blob is opened again here in Node with Web Crypto, apart from the app's code:
// a wrong password can't open it, the right one gives the family key, and that opens the GitHub key. The key must never be
// in the page, localStorage, sessionStorage, cookies, the console, keys.json or db.json; it lives only in IndexedDB and
// leaves the phone only in the Authorization header. Then the whole family flow: setup → add a person → that person signs
// in on a 2nd phone and syncs; password change, removal, a new key for everyone, sign-out.
// node app/tests/sealed-check.test.mjs   (own ports 8805 / 9356)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { webcrypto as C } from "node:crypto";
import { standIn } from "./gh-standin.mjs";

const root = path.dirname(path.dirname(import.meta.filename)); // app/
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, x = "") => { console.log((ok ? "ok   " : "FAIL ") + n + (x ? "  " + x : "")); if (!ok) fails++; };
const KEY = "github_pat_11TEST_owner_key_SECRET_aaaa", KEY2 = "github_pat_22TEST_new_key_SECRET_bbbb", KEYD = "github_pat_33TEST_data_only_cccc", BADKEY = "github_pat_bad";
const keys = { [KEY]: { data: 1, keys: 1 }, [KEY2]: { data: 1, keys: 1 }, [KEYD]: { data: 1, keys: 0 } };
const G = standIn({ root, port: 8805, keys, pages: { "/__store.html": `<!doctype html><meta charset="utf-8"><title>store</title><script type="module">import * as S from "./js/store.js"; await S.init(); window.S = S; window.ready = 1;</script>` } });
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), "birds-sealed-"))}`, "--remote-debugging-port=9356", "about:blank"], { stdio: "ignore" });

// ---- opening the blob in Node, apart from the app ----
const unb64 = s => Buffer.from(s, "base64"), te = new TextEncoder();
const normPass = p => String(p).normalize("NFC").replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0);
async function openBlob(b, pass, uid = b.uid) {
  const k = await C.subtle.importKey("raw", te.encode(normPass(pass)), "PBKDF2", false, ["deriveKey"]);
  const key = await C.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(b.salt), iterations: 250000 }, k, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  return new Uint8Array(await C.subtle.decrypt({ name: "AES-GCM", iv: unb64(b.iv), additionalData: te.encode("u:" + uid) }, key, unb64(b.ct)));
}
async function openTok(fam, box) { const k = await C.subtle.importKey("raw", fam, "AES-GCM", false, ["decrypt"]);
  return new TextDecoder().decode(await C.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv), additionalData: te.encode("tok") }, k, unb64(box.ct))); }
const fails2 = async f => { try { await f(); return false; } catch { return true; } };

let ws;
try {
  let ver; for (let i = 0; i < 50 && !ver; i++) { await sleep(200); try { ver = await (await fetch("http://127.0.0.1:9356/json/version")).json(); } catch {} }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const wait = new Map(), errors = [], consoleText = [];
  const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled") consoleText.push(m.params.args.map(a => a.value ?? a.description ?? JSON.stringify(a.preview || "")).join(" "));
    if (m.method === "Log.entryAdded") consoleText.push(m.params.entry.text + " " + (m.params.entry.url || "")); };
  const phones = [];
  const phone = async () => {
    const { result: { browserContextId } } = await send("Target.createBrowserContext", {});
    const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
    for (const d of ["Page", "Runtime", "Log"]) await send(d + ".enable", {}, sessionId);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: G.boot }, sessionId);
    await send("Page.navigate", { url: G.base + "/__store.html" }, sessionId);
    for (let i = 0; i < 50; i++) { await sleep(100); const r = await send("Runtime.evaluate", { expression: "!!window.ready", returnByValue: true }, sessionId); if (r.result.result.value) break; }
    await sleep(300); // keys.json is read in the background by init()
    const ev = async js => { const r = await send("Runtime.evaluate", { expression: `(async()=>{const S=window.S;${js}})()`, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "eval failed"); return r.result.result.value; };
    phones.push(ev); return ev;
  };
  const code = js => `try{${js};return 'no error'}catch(e){return e.code||e.message}`;
  const idbTok = "return await new Promise(ok=>{const r=indexedDB.open('birds');r.onsuccess=()=>{const g=r.result.transaction('kv').objectStore('kv').get('tok');g.onsuccess=()=>ok(g.result??null)}})";
  const leakScan = `const s=[document.documentElement.outerHTML,document.cookie,location.href,...Object.keys(localStorage).map(k=>k+'='+localStorage.getItem(k)),...Object.keys(sessionStorage).map(k=>sessionStorage.getItem(k)),JSON.stringify(S.exportAll?await (await S.exportAll()).text():'')].join('\\n');return ${JSON.stringify([KEY, KEY2])}.filter(k=>s.includes(k)||s.includes(btoa(k)))`;

  // ---- first setup on phone A ----
  const A = await phone();
  check("a fresh family: needsSetup() is true, nobody's name to pick", (await A("return [S.needsSetup(),S.names().length]")).join() === "true,0");
  check("setup refuses a weak password (7 chars / letters only / digits only)", (await A(code("await S.setup(" + JSON.stringify(KEY) + ",'علی','abc1234')"))) === "weak" && (await A(code("await S.setup(" + JSON.stringify(KEY) + ",'علی','abcdefgh')"))) === "weak" && (await A(code("await S.setup(" + JSON.stringify(KEY) + ",'علی','12345678')"))) === "weak");
  check("setup refuses a key GitHub doesn't know (code data) and a key that can't write keys.json (code keys)",
    (await A(code(`await S.setup('${BADKEY}','علی','ali12345')`))) === "data" && (await A(code(`await S.setup('${KEYD}','علی','ali12345')`))) === "keys");
  check("nothing was written by the refused setups", !G.files.keys["keys.json"] && !G.files.data["db.json"]);
  const ali = await A(`const u=await S.setup('${KEY}','علی','ali12345');return u&&u.id`);
  const K1 = G.json("keys", "keys.json");
  check("setup signs علی in and writes keys.json: 1 sealed person + the sealed key", !!ali && (await A("return S.me()?.id")) === ali && Object.keys(K1.users).length === 1 && !!K1.tok?.ct, JSON.stringify(K1 && Object.keys(K1)));
  check("db.json reached birds-data with علی's record", !!G.json("data", "db.json")?.users?.[ali], Object.keys(G.json("data", "db.json") || {}).join());
  // ---- the blob, opened apart from the app ----
  const bA = K1.users[ali];
  check("Node: a wrong password can't open علی's blob (AES-GCM refuses)", await fails2(() => openBlob(bA, "ali12346")) && await fails2(() => openBlob(bA, "")) && await fails2(() => openBlob(bA, "ALI12345")));
  const famA = await openBlob(bA, "ali12345");
  check("Node: the right password gives a 32-byte family key, and that opens the GitHub key", famA.length === 32 && (await openTok(famA, K1.tok)) === KEY);
  check("Node: the blob is bound to its person (opened as someone else's uid it fails)", await fails2(() => openBlob(bA, "ali12345", "someone")));
  check("Node: the same password typed with Persian digits opens it too", (await openBlob(bA, "ali۱۲۳۴۵")).length === 32);
  check("keys.json holds no key and no password in the clear", !G.files.keys["keys.json"].buf.toString().match(/github_pat|ali12345/));
  // ---- add a person ----
  const b1 = await A("const b=S.save('birds',{name:'پری',status:'alive'});await S.sync();return b");
  const sara = await A("const u=await S.addUser('سارا','sara2468');return u&&u.id");
  check("علی adds سارا: keys.json now has 2 sealed people", !!sara && Object.keys(G.json("keys", "keys.json").users).length === 2);
  const famS = await openBlob(G.json("keys", "keys.json").users[sara], "sara2468");
  check("Node: سارا's blob opens with her password to the same family key", Buffer.compare(Buffer.from(famS), Buffer.from(famA)) === 0 && await fails2(() => openBlob(G.json("keys", "keys.json").users[sara], "ali12345")));
  check("adding a taken name → taken; a weak password → weak", (await A(code("await S.addUser('سارا','other999x')"))) === "taken" && (await A(code("await S.addUser('رضا','short1')"))) === "weak");
  await A("await S.sync();");
  // ---- سارا on her own phone ----
  const B = await phone();
  check("phone B (new): no setup needed, the sign-in names are علی and سارا", (await B("return [S.needsSetup(),S.names().join('،')]")).join() === "false,سارا،علی", JSON.stringify(await B("return [S.needsSetup(),S.names()]")));
  check("phone B can't run setup again (code exists)", (await B(code(`await S.setup('${KEY}','نیما','nima1234')`))) === "exists");
  check("phone B: a wrong password → null, not signed in, no key kept", (await B("return await S.login('سارا','sara2469')")) === null && (await B("return S.info().connected")) === false && (await B(idbTok)) === null);
  check("phone B: an unknown name → null", (await B("return await S.login('مریم','sara2468')")) === null);
  const lb = await B("const u=await S.login('سارا','sara2468');await S.sync();return [u&&u.id,S.me()?.id]");
  check("phone B: سارا signs in with name + password only", lb[0] === sara && lb[1] === sara, JSON.stringify(lb));
  check("phone B gets علی's bird after syncing, with who made it", (await B(`return S.get('birds','${b1.id}')?.by`)) === ali);
  await B(`S.save('birds',{...S.get('birds','${b1.id}'),cage:'قفس ۱'});await S.sync();`); await A("await S.sync();");
  check("phone B's edit reaches phone A, stamped by سارا", (await A(`return [S.get('birds','${b1.id}')?.cage,S.get('birds','${b1.id}')?.by].join()`)) === `قفس ۱,${sara}`);
  check("the GitHub key sits only in phone B's IndexedDB (that's where the app keeps it)", (await B(idbTok)) === KEY);
  // ---- password change, removal ----
  await A(`await S.setPassword('${sara}','newpass99');`);
  const C3 = await phone();
  check("after علی changes سارا's password: the old one fails on a new phone, the new one works", (await C3("return await S.login('سارا','sara2468')")) === null && (await C3("return (await S.login('سارا','newpass99'))?.id")) === sara);
  check("phone B, already signed in, keeps syncing", (await B("await S.sync();return S.info().status")) === "ok");
  await A(`await S.removeUser('${sara}');await S.sync();`);
  const D = await phone();
  check("after removal سارا can't sign in on a new phone and her name is gone from the chips", (await D("return await S.login('سارا','newpass99')")) === null && !(await D("return S.names()")).includes("سارا"));
  // ---- a new key for everyone (the old one expired) ----
  check("setup(newKey) while signed in swaps the key for the family", (await A(`return await S.setup('${KEY2}')`)) === true && (await openTok(famA, G.json("keys", "keys.json").tok)) === KEY2);
  delete keys[KEY]; // the old key is revoked on GitHub
  const E = await phone();
  const le = await E("const u=await S.login('علی','ali12345');await S.sync();return [u&&u.id,S.info().status,S.all('birds').length]");
  check("with the old key revoked, علی signs in on a new phone and syncs on the new key", le[0] === ali && le[1] === "ok" && le[2] === 1, JSON.stringify(le));
  // ---- sign-out ----
  await E("await S.logout();");
  check("sign-out forgets the key on that phone (IndexedDB empty, not connected, nobody signed in)", (await E(idbTok)) == null && (await E("return [S.info().connected,!!S.me()].join()")) === "false,false");
  // ---- the key never leaks ----
  const leaks = []; for (const [i, P] of phones.entries()) { const l = await P(leakScan); if (l.length) leaks.push(i + ":" + l.length); }
  check("no phone has the key in the page, URL, cookies, localStorage, sessionStorage or the backup file", leaks.length === 0, leaks.join());
  check("the console never shows the key", !consoleText.some(t => t.includes(KEY) || t.includes(KEY2)), consoleText.filter(t => /github_pat/.test(t)).join(" | ").slice(0, 300));
  check("keys.json and db.json never hold the key", ![G.files.keys["keys.json"], G.files.data["db.json"]].some(f => /github_pat/.test(f.buf.toString())));
  const bodies = G.log.filter(l => [KEY, KEY2].some(k => l.body.includes(k) || l.p.includes(k) || l.body.includes(Buffer.from(k).toString("base64"))));
  check("the key leaves a phone only in the Authorization header (never in a URL or a request body)", bodies.length === 0, bodies.map(l => l.m + " " + l.p).join());
  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) { check("the run finished", false, e.stack); }
finally { ws && ws.close(); chrome.kill(); await G.close(); }
console.log(fails ? `\n${fails} FAIL` : "\nall ok");
process.exit(fails ? 1 : 0);
