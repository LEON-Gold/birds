// «پرنده‌های من», the screens (tab ۲): on four fresh «phones» (390 and 1366 wide, light and dark) the family's first
// sign-in, a bird added through the form, a feeding plan, and the tick on «امروز» that shows as done with who did it; then
// every screen opened with no sideways scroll and no page error; and the ring number read in the same order in the page
// header and in the details list.
// node app/tests/ui.test.mjs   (Chrome: CHROME=<path>; SHOT_DIR=<dir> for screenshots; own ports 8784 (app + GitHub stand-in) / 9354)
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { standIn } from "./gh-standin.mjs";

const root = path.dirname(path.dirname(import.meta.filename)); // app/
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = process.env.SHOT_DIR;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (n, ok, x = "") => { console.log((ok ? "ok   " : "FAIL ") + n + (x ? "  " + x : "")); if (!ok) fails++; };

// a stand-in for GitHub on the app's own address (tests/gh-standin.mjs), made fresh for each look so every look starts on
// «راه‌اندازی» with empty repos and the looks don't pile up data
const KEY = "github_pat_UI_test_owner_key_SECRET1", KEY2 = "github_pat_UI_test_new_key_SECRET2";
let G = null;
async function serverUp() { G = standIn({ root, port: 8784, keys: { [KEY]: { data: 1, keys: 1 }, [KEY2]: { data: 1, keys: 1 } } }); }
async function serverDown() { if (G) { await G.close(); G = null; } }
const allConsole = [];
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
    if (m.method === "Runtime.consoleAPICalled") allConsole.push(m.params.args.map(a => a.value ?? a.description ?? "").join(" "));
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") E.push(m.params.args.map(a => a.value || a.description).join(" "));
    if (m.method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); };
  const phone = async (W, theme) => {
    const { result: { browserContextId } } = await send("Target.createBrowserContext", {});
    const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true }); errs.set(sessionId, []);
    for (const d of ["Page", "Runtime"]) await send(d + ".enable", {}, sessionId);
    await send("Emulation.setDeviceMetricsOverride", { width: W, height: W < 900 ? 844 : 900, deviceScaleFactor: W < 900 ? 2 : 1, mobile: W < 900 }, sessionId);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] }, sessionId);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('birds.theme','${theme}');` + G.boot }, sessionId);
    await send("Page.navigate", { url: G.base + "/" }, sessionId); await sleep(1500);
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
    await serverDown(); await serverUp();
    const tag = `${W} ${theme}`, A = await phone(W, theme);
    // ---- «راه‌اندازی», once, on the first phone ----
    check(`${tag}: a new family's first phone opens on «راه‌اندازی» (key + name + password)`, await A("return !!document.querySelector('#su [name=k]')&&!!document.querySelector('#su [name=n]')&&!!document.querySelector('#su [name=p]')"));
    const g = await A(fits); check(`${tag}: «راه‌اندازی» fits`, g.sw <= g.iw, JSON.stringify(g));
    await A(set("#su [name=k]", KEY) + set("#su [name=n]", "علی") + set("#su [name=p]", "pass123") + "document.getElementById('su').requestSubmit();" + T(300));
    const weak = await A("return document.getElementById('serr').textContent");
    check(`${tag}: a weak password is refused on the screen with the rule in Persian`, /۸/.test(weak) && !G.files.keys["keys.json"], weak);
    await A(set("#su [name=k]", "github_pat_wrong") + set("#su [name=p]", "pass1234a") + "document.getElementById('su').requestSubmit();" + T(1200));
    const wk = await A("return [document.getElementById('serr').textContent,document.querySelector('#su [name=k]').value]");
    check(`${tag}: a wrong key shows a Persian error, and the key field is emptied right away`, /birds-data/.test(wk[0]) && wk[1] === "", JSON.stringify(wk));
    await A(set("#su [name=k]", KEY) + set("#su [name=p]", "pass1234a") + "document.getElementById('su').requestSubmit();" + T(2500));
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
    // ================= v2: medicine → vet visit with 2 prescription photos → water course for cage 1 → «امروز» → «آب عوض شد» =================
    // cage «قفس ۱» through the list screen, and the bird moved into it through its form
    await A(nav("#/list/cages") + set("#lf [name=n]", "قفس ۱") + "document.getElementById('lf').requestSubmit();" + T(400));
    await A(nav(`#/bird/${bird.id}/edit`) + T(200) + `{const s=document.querySelector('#bf [name=cage]');s.value=[...s.options].find(o=>o.textContent.trim()==='قفس ۱').value;s.dispatchEvent(new Event('change',{bubbles:true}))}` + "document.getElementById('bf').requestSubmit();" + T(800));
    const cage = await A(`return __birds.DB.get('birds','${bird.id}').cage`);
    check(`${tag} v2: cage «قفس ۱» made in the list and the bird put in it`, !!cage && (await A(`return [...document.querySelectorAll('#main *')].length>0`)), cage);
    // 1. a medicine in the cabinet
    await A(nav("#/med/new") + set("#mf [name=n]", "آنتی‌بیوتیک") + pick("#mf [name=form]") + set("#mf [name=note]", "یخچال") + "document.getElementById('mf').requestSubmit();" + T(600));
    const med = await A("return __birds.DB.all('meds').find(m=>m.n==='آنتی‌بیوتیک')");
    check(`${tag} v2: the medicine is saved in «داروها» with its form and note, by the signed-in person`, med && !!med.form && med.note === "یخچال" && med.by === me, JSON.stringify(med));
    await A(nav("#/meds"));
    check(`${tag} v2: «داروها» lists it`, await A("return document.getElementById('main').innerText.includes('آنتی‌بیوتیک')"));
    // 2. a vet visit for the bird with 2 prescription photos (one from the camera button, one from the gallery button)
    const jpg = n => `await new Promise(r=>{const c=document.createElement('canvas');c.width=640;c.height=480;const g=c.getContext('2d');g.fillStyle='${"#"}'+(${n}?'c33':'3c3');g.fillRect(0,0,640,480);g.fillStyle='#fff';g.font='80px sans-serif';g.fillText('Rx ${"'+"}${n}${"+'"}',200,260);c.toBlob(b=>{window.__f=new File([b],'rx${"'+"}${n}${"+'"}.jpg',{type:'image/jpeg'});r()},'image/jpeg',.9)});`;
    const feed2 = (i, n) => jpg(n) + `{const inp=document.querySelectorAll('#hf [data-hp]')[${i}];const dt=new DataTransfer();dt.items.add(window.__f);inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}))}` + T(900);
    await A(nav(`#/health/new?kind=vet&bird=${bird.id}`) + T(200) + set("#hf [name=illness]", "اسهال") + feed2(0, 1) + feed2(1, 2));
    const thumbsN = await A("return document.querySelectorAll('#hph img').length");
    await A("document.getElementById('hf').requestSubmit();" + T(800));
    const vet = await A("return __birds.DB.all('health').find(h=>h.kind==='vet')");
    check(`${tag} v2: the vet visit is saved for the bird with «اسهال» and 2 prescription photos (2 thumbs shown before saving)`, vet && vet.bird === bird.id && vet.illness === "اسهال" && (vet.photos || []).length === 2 && thumbsN === 2, JSON.stringify(vet && { ...vet, thumbsN }));
    check(`${tag} v2: both photos are stored on the phone`, await A(`const L=${JSON.stringify((vet && vet.photos) || [])};const u=await Promise.all(L.map(p=>__birds.DB.photoUrl(p)));return u.length===2&&u.every(Boolean)`));
    // the bird page shows them; tapping one opens the full-screen view «۱ از ۲» → «بعدی» → «۲ از ۲»
    await A(nav(`#/bird/${bird.id}`) + T(600));
    const rx = await A("const I=[...document.querySelectorAll('.rx img')];return {n:I.length,loaded:I.filter(i=>i.complete&&i.naturalWidth>0).length}");
    check(`${tag} v2: the bird page shows the 2 prescription photos, loaded`, rx.n === 2 && rx.loaded === 2, JSON.stringify(rx));
    await A("document.querySelector('.rx [data-a=pview]').click();" + T(500));
    const pv1 = await A("const d=document.querySelector('dialog.pv');return d&&d.open?d.innerText:''");
    await A("document.querySelector('dialog.pv [data-p=\"1\"]').click();" + T(400));
    const pv2 = await A("return document.querySelector('dialog.pv').innerText");
    await A.shot(`v2-photo-${W}-${theme}.png`);
    await A("document.querySelector('dialog.pv [data-x]').click();" + T(300));
    check(`${tag} v2: full-screen view «۱ از ۲», «بعدی» → «۲ از ۲», closes`, /۱ از ۲/.test(pv1) && /۲ از ۲/.test(pv2) && !(await A("return !!document.querySelector('dialog.pv')")), `${pv1} → ${pv2}`.replace(/\n/g, " "));
    // 3. from the visit: «+ دوره‌ی دارو از همین نسخه» → for cage 1, in the water
    await A(nav(`#/health/${vet.id}`) + T(200) + "[...document.querySelectorAll('#main a')].find(a=>a.textContent.includes('از همین نسخه')).click();" + T(500));
    await A(`document.querySelector('#hf [data-a=htgt][data-k=cage]').click();` + T(300) + `{const s=document.querySelector('#hf [name=cage]');s.value=${JSON.stringify(cage)};s.dispatchEvent(new Event('change',{bubbles:true}))}`
      + `{const s=document.querySelector('#hf [name=med]');s.value=${JSON.stringify(med.id)};s.dispatchEvent(new Event('change',{bubbles:true}))}`);
    const route = await A("const b=document.querySelector('#hf [data-a=hroute][aria-pressed=true]');return b?b.dataset.k:''");
    await A(set("#hf [name=amount]", "۲ قطره در ۱ لیتر") + "document.getElementById('hf').requestSubmit();" + T(800));
    const crs = await A("return __birds.DB.all('health').find(h=>h.kind==='med')");
    check(`${tag} v2: the course is saved: «در آب» picked by default, for cage 1 (not the bird), the cabinet medicine, amount as typed, from the visit`,
      route === "water" && crs && crs.route === "water" && crs.cage === cage && !crs.bird && crs.med === med.id && crs.amount === "۲ قطره در ۱ لیتر" && crs.from === vet.id, JSON.stringify({ route, crs }));
    // 4. «امروز» shows it under the cage
    await A(nav("#/") + T(400));
    const wc = await A("const c=[...document.querySelectorAll('section.card.water')];return c.map(x=>x.innerText)");
    check(`${tag} v2: «امروز» has a water card for «قفس ۱»: «امشب در آب بریزید: آنتی‌بیوتیک (۲ قطره در ۱ لیتر)», not yet changed`,
      wc.length === 1 && /قفس ۱/.test(wc[0]) && /امشب در آب بریزید/.test(wc[0]) && wc[0].includes("آنتی‌بیوتیک") && wc[0].includes("۲ قطره در ۱ لیتر") && /هنوز/.test(wc[0]), JSON.stringify(wc));
    check(`${tag} v2: a water course is not a dose to tick`, !(await A(`return !!document.querySelector('button.tick[data-ref="${crs.id}"]')`)));
    const gw = await A(fits); check(`${tag} v2: «امروز» with the water card fits`, gw.sw <= gw.iw, JSON.stringify(gw));
    await A.shot(`v2-today-${W}-${theme}.png`);
    // 5. «آب عوض شد» → the form comes pre-filled → saved with who and when
    await A("[...document.querySelectorAll('section.card.water a')].find(a=>a.getAttribute('href').startsWith('#/water')).click();" + T(500));
    const pre = await A("return {h:location.hash,cage:document.querySelector('#wf [name=cage]').value,rows:[...document.querySelectorAll('#wf .wrow')].map(r=>({med:r.querySelector('[data-w=med]').value,amount:r.querySelector('[data-w=amount]').value}))}");
    check(`${tag} v2: «آب عوض شد» opens the form for cage 1, pre-filled with tonight's medicine and amount`, pre.cage === cage && pre.rows.length === 1 && pre.rows[0].med === med.id && pre.rows[0].amount === "۲ قطره در ۱ لیتر", JSON.stringify(pre));
    const t0 = Date.now(); await A(set("#wf [name=note]", "عصر") + "document.getElementById('wf').requestSubmit();" + T(800));
    const wr = await A("return __birds.DB.all('water')[0]");
    check(`${tag} v2: a water row is saved: cage 1, the medicine + amount, by «علی», at the time of saving`,
      wr && wr.cage === cage && wr.by === me && Math.abs(wr.at - t0) < 15000 && wr.meds.length === 1 && wr.meds[0].med === med.id && wr.meds[0].amount === "۲ قطره در ۱ لیتر" && wr.note === "عصر", JSON.stringify(wr));
    const wc2 = await A("return location.hash+' | '+(document.querySelector('section.card.water')||{}).innerText");
    check(`${tag} v2: back on «امروز» the card says «امروز عوض شد» and «آخرین بار: … علی، با آنتی‌بیوتیک»`, /امروز عوض شد/.test(wc2) && /آخرین بار/.test(wc2) && /علی/.test(wc2) && /[۰-۹]{1,2}:[۰-۹]{2}/.test(wc2), wc2.replace(/\n/g, " "));
    await A(nav(`#/cage/${encodeURIComponent(cage)}`) + T(300));
    const hist = await A("return document.getElementById('main').innerText");
    check(`${tag} v2: the cage page lists the change in «تاریخچه‌ی آب» with who`, /تاریخچه‌ی آب/.test(hist) && /آنتی‌بیوتیک \(۲ قطره در ۱ لیتر\)/.test(hist) && /علی/.test(hist), hist.slice(-200).replace(/\n/g, " "));
    // the new screens: no sideways scroll, no page error
    for (const r of ["#/meds", `#/med/${med.id}`, "#/med/new", `#/health/${vet.id}`, `#/health/${crs.id}`, "#/health/new?kind=vet", "#/health/new?kind=sick", "#/health/new?kind=med", `#/water?cage=${encodeURIComponent(cage)}`, `#/cage/${encodeURIComponent(cage)}`, `#/bird/${bird.id}`]) {
      const before = A.errors().length; await A(nav(r) + T(200));
      const f = await A("return {sw:document.documentElement.scrollWidth,iw:innerWidth,h:location.hash,len:document.getElementById('main').innerText.length}");
      check(`${tag} v2 ${r}: opens, no sideways scroll, no page error`, f.h === r && f.len > 20 && f.sw <= f.iw && A.errors().length === before, JSON.stringify({ ...f, err: A.errors().slice(before) }));
    }
    // ================= the sealed key: add a person → she signs in on a 2nd phone → syncs; the key never shows =================
    await A("await __birds.DB.sync();" + nav("#/people") + set("#uf [name=n]", "سارا") + set("#uf [name=p]", "sara2468x") + "document.getElementById('uf').requestSubmit();" + T(2500));
    check(`${tag} key: «افراد» adds سارا (sealed in keys.json, listed on the screen)`, Object.keys(G.json("keys", "keys.json").users).length === 2 && (await A("return document.getElementById('main').innerText.includes('سارا')")));
    await A("await __birds.DB.sync();");
    const P2 = await phone(W, theme);
    const g2 = await P2("return {lg:!!document.getElementById('lg'),su:!!document.getElementById('su'),chips:[...document.querySelectorAll('.users .chip')].map(b=>b.textContent.trim())}");
    check(`${tag} key: a 2nd phone opens on sign-in (not «راه‌اندازی») with name chips علی and سارا`, g2.lg && !g2.su && g2.chips.includes("علی") && g2.chips.includes("سارا"), JSON.stringify(g2));
    await P2("[...document.querySelectorAll('.users .chip')].find(b=>b.textContent.trim()==='سارا').click();" + T(200) + set("#lg [name=p]", "sara2468y") + "document.getElementById('lg').requestSubmit();" + T(2500));
    const wr2 = await P2("return [document.getElementById('lerr')?.textContent||'',!!__birds.DB.me()]");
    check(`${tag} key: a wrong password shows an error and doesn't sign in`, wr2[0].length > 0 && wr2[1] === false, JSON.stringify(wr2));
    await P2(set("#lg [name=n]", "سارا") + set("#lg [name=p]", "sara2468x") + "document.getElementById('lg').requestSubmit();" + T(2500) + "await __birds.DB.sync();" + nav("#/birds") + T(300));
    const s2 = await P2("return [__birds.DB.me()?.name,location.hash,document.getElementById('main').innerText.includes('پری')]");
    check(`${tag} key: سارا signs in with name + password and sees علی's bird after the sync`, s2[0] === "سارا" && s2[2], JSON.stringify(s2));
    await P2(`__birds.DB.save('birds',{...__birds.DB.get('birds','${bird.id}'),notes:'از گوشی سارا'});await __birds.DB.sync();`); await A("await __birds.DB.sync();");
    check(`${tag} key: سارا's edit reaches علی's phone, stamped by her`, (await A(`const b=__birds.DB.get('birds','${bird.id}');return b.notes==='از گوشی سارا'&&b.by!==${JSON.stringify(me)}`)));
    // a new key from «تنظیمات» (the old one expired): saved, field emptied
    await A(nav("#/settings") + set("#kf [name=k]", KEY2) + "document.getElementById('kf').requestSubmit();" + T(1500));
    const nk = await A("return [document.querySelector('#kf [name=k]')?.value,document.getElementById('kerr')?.textContent||'']");
    check(`${tag} key: «کلید جدید» in settings takes the new key and empties the field`, nk[0] === "" && nk[1] === "", JSON.stringify(nk));
    const leak = `const s=[document.documentElement.outerHTML,location.href,document.cookie,...Object.keys(localStorage).map(k=>k+'='+localStorage.getItem(k)),...Object.keys(sessionStorage).map(k=>sessionStorage.getItem(k))].join(' ');return ${JSON.stringify([KEY, KEY2])}.filter(k=>s.includes(k))`;
    check(`${tag} key: the GitHub key is nowhere in either phone's page, URL, cookies or storage`, (await A(leak)).length === 0 && (await P2(leak)).length === 0);
    check(`${tag} key: the console never shows the key; keys.json and db.json don't hold it`, !allConsole.some(t => t.includes(KEY) || t.includes(KEY2)) && ![G.files.keys["keys.json"], G.files.data["db.json"]].some(f => /github_pat/.test(f.buf.toString())));
    check(`${tag} key: phone 2 has no page errors`, P2.errors().length === 0, P2.errors().join(" | "));
    check(`${tag}: no page errors`, A.errors().length === 0, A.errors().join(" | "));
  }
} catch (e) { check("the run finished", false, e.stack); }
finally { ws && ws.close(); chrome.kill(); await serverDown(); }
console.log(fails ? `\n${fails} FAIL` : "\nall ok");
process.exit(fails ? 1 : 0);
