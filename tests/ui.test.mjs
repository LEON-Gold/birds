// «پرنده‌های من», the screens (tab ۲): on four fresh «phones» (390 and 1366 wide, light and dark) the family's first
// sign-in, a bird added through the form, a feeding plan, and the tick on «امروز» that shows as done with who did it; then
// every screen opened with no sideways scroll and no page error; and the ring number read in the same order in the page
// header and in the details list.
// node app/tests/ui.test.mjs   (Chrome: CHROME=<path>; SHOT_DIR=<dir> for screenshots; own ports 8802 / 8784 / 9354)
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const root = path.dirname(path.dirname(import.meta.filename)); // app/
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = process.env.SHOT_DIR;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, x = "") => { console.log((ok ? "ok   " : "FAIL ") + n + (x ? "  " + x : "")); if (!ok) fails++; };

// stand-in for GitHub (not connected in this test, but the app must never reach the real one)
const gh = http.createServer((q, r) => { r.writeHead(401, { "Access-Control-Allow-Origin": "*" }); r.end("{}"); }).listen(8802);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const site = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, "http://x").pathname), f = path.join(root, p === "/" ? "index.html" : p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory() || p.includes("/tests/")) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); }).listen(8784);
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), "birds-ui-"))}`, "--remote-debugging-port=9354", "about:blank"], { stdio: "ignore" });

let ws;
try {
  let ver; for (let i = 0; i < 50 && !ver; i++) { await sleep(200); try { ver = await (await fetch("http://127.0.0.1:9354/json/version")).json(); } catch {} }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const wait = new Map(), errs = new Map();
  const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
    const E = errs.get(m.sessionId); if (!E) return;
    if (m.method === "Runtime.exceptionThrown") E.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") E.push(m.params.args.map(a => a.value || a.description).join(" "));
    if (m.method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); };
  const phone = async (W, theme) => {
    const { result: { browserContextId } } = await send("Target.createBrowserContext", {});
    const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true }); errs.set(sessionId, []);
    for (const d of ["Page", "Runtime"]) await send(d + ".enable", {}, sessionId);
    await send("Emulation.setDeviceMetricsOverride", { width: W, height: W < 900 ? 844 : 900, deviceScaleFactor: W < 900 ? 2 : 1, mobile: W < 900 }, sessionId);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] }, sessionId);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('birds.testApi','http://127.0.0.1:8802/repo');localStorage.setItem('birds.theme','${theme}')` }, sessionId);
    await send("Page.navigate", { url: "http://127.0.0.1:8784/" }, sessionId); await sleep(1500);
    const ev = async js => { const r = await send("Runtime.evaluate", { expression: `(async()=>{${js}})()`, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "eval failed"); return r.result.result.value; };
    ev.shot = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const { result } = await send("Page.captureScreenshot", { format: "png" }, sessionId); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(result.data, "base64")); };
    ev.errors = () => errs.get(sessionId); return ev;
  };
  const T = ms => `await new Promise(r=>setTimeout(r,${ms}));`;
  const set = (sel, v) => `{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}`;
  const pick = (sel, k = 1) => `{const e=document.querySelector(${JSON.stringify(sel)});e.selectedIndex=${k};e.dispatchEvent(new Event('change',{bubbles:true}))}`;
  const nav = h => `location.hash=${JSON.stringify(h)};` + T(500);
  const fits = "return {sw:document.documentElement.scrollWidth,iw:innerWidth}";
  // where «۱۴۰۲» and «۱۷» of the ring land on screen, in every place the ring is written
  const ringOrder = `const out=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
    while((n=w.nextNode())){const t=n.textContent,i=t.indexOf('۱۴۰۲');if(i<0||!/۱۷/.test(t.slice(i)))continue;const j=t.indexOf('۱۷',i+4);
      const r=(a,b)=>{const g=document.createRange();g.setStart(n,a);g.setEnd(n,b);return g.getBoundingClientRect()};const a=r(i,i+4),b=r(j,j+2);
      if(!a.width)continue;out.push({where:(n.parentElement.closest('header,.top,.kv,h1,.sub,.row')||n.parentElement).className||n.parentElement.tagName,text:t.trim(),yearLeft:a.left<b.left})}
    return out`;

  for (const [W, theme] of [[390, "dark"], [390, "light"], [1366, "dark"], [1366, "light"]]) {
    const tag = `${W} ${theme}`, A = await phone(W, theme);
    // ---- first sign-in ----
    check(`${tag}: a new phone opens on the sign-in page`, await A("return !!document.getElementById('lg')"));
    const g = await A(fits); check(`${tag}: sign-in page fits`, g.sw <= g.iw, JSON.stringify(g));
    await A(set("#lg [name=n]", "علی") + set("#lg [name=p]", "pass-1234") + "document.getElementById('lg').requestSubmit();" + T(2500));
    const me = await A("return (__birds.DB.me()||{}).id");
    check(`${tag}: the first person is made and signed in`, !!me);
    const th = await A("const c=getComputedStyle(document.body).backgroundColor.match(/\\d+/g).map(Number);return {t:document.documentElement.dataset.theme||'',dark:c[0]+c[1]+c[2]<300}");
    check(`${tag}: the ${theme} look is on`, th.dark === (theme === "dark"), JSON.stringify(th));
    // ---- a bird through the form ----
    await A(nav("#/bird/new") + set("#bf [name=name]", "پری") + set("#bf [name=ring]", "1402-17") + pick("#bf [name=species]") + "document.getElementById('bf').requestSubmit();" + T(800));
    const bird = await A("return __birds.DB.all('birds').find(b=>b.name==='پری')");
    check(`${tag}: the bird is saved, ring kept as typed (1402-17), by the signed-in person`, bird && bird.ring === "1402-17" && bird.by === me, JSON.stringify(bird && { ring: bird.ring, by: bird.by === me }));
    // ---- a feeding plan for it ----
    await A(nav("#/plan/new?bird=" + bird.id) + T(200) + pick("#pf [name=food]") + set("#pf [name=amount]", "۲") + "document.getElementById('pf').requestSubmit();" + T(800));
    const plan = await A("return __birds.DB.all('plans')[0]");
    check(`${tag}: the plan is saved for that bird`, plan && plan.bird === bird.id && !!plan.food, JSON.stringify(plan));
    // ---- tick it on «امروز» ----
    await A(nav("#/") + T(300));
    check(`${tag}: «امروز» lists it, not done`, await A(`const b=document.querySelector('button.tick[data-ref="${plan.id}"]');return !!b&&b.getAttribute('aria-pressed')==='false'`));
    await A(`document.querySelector('button.tick[data-ref="${plan.id}"]').click();` + T(500));
    const row = await A(`const b=document.querySelector('button.tick[data-ref="${plan.id}"]');const d=b.closest('.due');return {on:b.getAttribute('aria-pressed'),done:d.classList.contains('done'),t:d.innerText}`);
    const feed = await A("return __birds.DB.all('feeds')[0]");
    check(`${tag}: after the tick it shows as done, «داده شد» with the name «علی» and a time`, row.on === "true" && row.done && /داده شد/.test(row.t) && /علی/.test(row.t) && /[۰-۹]{1,2}:[۰-۹]{2}/.test(row.t), row.t.replace(/\n/g, " | "));
    check(`${tag}: the tick is saved with who and when`, feed && feed.plan === plan.id && feed.by === me && feed.at > 0);
    await A.shot(`today-${W}-${theme}.png`);
    await A(`document.querySelector('button.tick[data-ref="${plan.id}"]').click();` + T(500));
    check(`${tag}: tapping again takes the tick back`, await A(`return document.querySelector('button.tick[data-ref="${plan.id}"]').getAttribute('aria-pressed')==='false'&&!__birds.DB.all('feeds').length`));
    await A(`document.querySelector('button.tick[data-ref="${plan.id}"]').click();` + T(300));
    // a health event, so every screen has something to show
    const h = await A(`return __birds.DB.save('health',{bird:'${bird.id}',kind:'weight',day:(await import('./js/jalali.js')).today(),weight:31.5,note:'وزن'})`);
    // ---- every screen ----
    for (const r of ["#/", "#/birds", "#/bird/new", `#/bird/${bird.id}`, `#/bird/${bird.id}/edit`, "#/food", "#/plan/new", `#/plan/${plan.id}`, "#/health", "#/health/new", `#/health/${h.id}`, "#/people", "#/settings", "#/list/species"]) {
      const before = A.errors().length; await A(nav(r) + T(200));
      const f = await A("return {sw:document.documentElement.scrollWidth,iw:innerWidth,h:location.hash,len:document.getElementById('main').innerText.length}");
      check(`${tag} ${r}: opens, no sideways scroll, no page error`, f.h === r && f.len > 20 && f.sw <= f.iw && A.errors().length === before, JSON.stringify({ ...f, err: A.errors().slice(before) }));
    }
    // ---- the ring, read in the same order everywhere ----
    await A(nav(`#/bird/${bird.id}`) + T(300));
    const ro = await A(ringOrder);
    check(`${tag}: the ring reads «۱۴۰۲-۱۷» (year on the left, as typed) in the header and in the details`, ro.length >= 2 && ro.every(x => x.yearLeft), JSON.stringify(ro));
    await A.shot(`bird-${W}-${theme}.png`);
    // father/mother pickers write «name، ring» in an <option>, where <bdi> can't go: after Persian letters the digits
    // become Arabic numbers and «۱۴۰۲-۱۷» shows as «۱۷-۱۴۰۲» unless the ring is isolated (U+2066 … U+2069)
    const opt = await A(nav("#/bird/new") + T(200) + "return [...document.querySelectorAll('#bf [name=father] option, #bf [name=mother] option')].map(o=>o.textContent).filter(t=>t.includes('۱۴۰۲'))");
    check(`${tag}: parent pickers keep the ring's order (isolated after the name)`, opt.length > 0 && opt.every(t => /⁦۱۴۰۲-۱۷⁩/.test(t)), JSON.stringify(opt));
    check(`${tag}: no page errors`, A.errors().length === 0, A.errors().join(" | "));
  }
} catch (e) { check("the run finished", false, e.stack); }
finally { ws && ws.close(); chrome.kill(); site.close(); gh.close(); }
console.log(fails ? `\n${fails} FAIL` : "\nall ok");
process.exit(fails ? 1 : 0);
