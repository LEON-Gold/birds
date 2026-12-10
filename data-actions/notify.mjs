// «پرنده‌های من» reminders: runs in LEON-Gold/birds-data (GitHub Actions, every 15 min). Reads db.json, finds what came due
// in the last WINDOW minutes (Tehran time) and isn't done, and sends a web push to every phone that asked for reminders.
//   - a direct medicine dose not ticked: at the course's dose time (settings "remind".doses[times a day][slot])
//   - tonight's water for a cage (water courses): at settings "remind".water (default 20:00), only if no water row today
// Never twice: sent.json { key: ms } (kept 3 days). A phone whose subscription is gone (404/410) is removed from db.json.
// Who gets them: every live record in `subs` whose person hasn't turned reminders off (settings "remind:<user>".on === false).
// Env: VAPID_PRIVATE (secret), GITHUB_TOKEN + GITHUB_REPOSITORY (the workflow gives them).
// Tests: LOCAL_DIR=<folder with db.json> reads/writes files there instead of GitHub; NOW=<ISO time>; WINDOW_MIN.
// lib/ holds copies of app/js/birds.js + jalali.js (cp them again when birds.js changes).
process.env.TZ = "Asia/Tehran"; // before any Date: Jalali days and hours are Tehran's
const B = await import("./lib/birds.js"), J = await import("./lib/jalali.js");
import fs from "node:fs"; import path from "node:path";
import * as WP from "./webpush.mjs";

export const VAPID_PUBLIC = "BMVdKAbvubegqYt8yLT22Q45RtdiKslmE9sbpqAQAlLEvPKGGGNSHHAFcMagENtq5Q8CH_qSwrHg1WTn5oSvTvk";
const SUBJECT = "https://leon-gold.github.io/birds/";
const DEF_DOSES = { 1: ["08:00"], 2: ["08:00", "20:00"], 3: ["08:00", "14:00", "20:00"], 4: ["08:00", "12:00", "16:00", "20:00"], 5: ["08:00", "11:00", "14:00", "17:00", "20:00"], 6: ["08:00", "10:30", "13:00", "15:30", "18:00", "20:30"] };
const DEF_WATER = "20:00", KEEP_DAYS = 3;
const NOW = process.env.NOW ? new Date(process.env.NOW) : new Date();
const WINDOW = +(process.env.WINDOW_MIN || 60); // GitHub's cron often runs late: look back an hour, sent.json stops repeats
const LOCAL = process.env.LOCAL_DIR, REPO = process.env.GITHUB_REPOSITORY, GH = process.env.GITHUB_TOKEN;
const log = (...a) => console.log(...a);

// ---------- files: GitHub Contents API (or a local folder in tests) ----------
const api = (p, o = {}) => fetch(`https://api.github.com/repos/${REPO}/${p}`, { ...o, headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + GH, "Content-Type": "application/json", ...(o.headers || {}) } });
async function read(file) {
  if (LOCAL) { const f = path.join(LOCAL, file); return fs.existsSync(f) ? { doc: JSON.parse(fs.readFileSync(f, "utf8")), sha: String(fs.statSync(f).mtimeMs) } : { doc: null, sha: null }; }
  const r = await api(`contents/${file}?ref=main`, { cache: "no-store" }); if (r.status === 404) return { doc: null, sha: null }; if (!r.ok) throw new Error(`read ${file}: ${r.status}`);
  const j = await r.json(); let c = j.content;
  if (!c || j.encoding === "none") { const b = await api(`git/blobs/${j.sha}`); if (!b.ok) throw new Error(`blob ${file}: ${b.status}`); c = (await b.json()).content; }
  return { doc: JSON.parse(Buffer.from(c, "base64").toString("utf8")), sha: j.sha };
}
async function write(file, doc, sha, message) { // false = someone wrote in between
  const s = JSON.stringify(doc);
  if (LOCAL) { const f = path.join(LOCAL, file); if (sha && fs.existsSync(f) && String(fs.statSync(f).mtimeMs) !== sha) return false; fs.writeFileSync(f, s); return true; }
  const r = await api(`contents/${file}`, { method: "PUT", body: JSON.stringify({ message, branch: "main", content: Buffer.from(s).toString("base64"), ...(sha ? { sha } : {}) }) });
  if (r.status === 409 || r.status === 422) return false; if (!r.ok) throw new Error(`write ${file}: ${r.status}`); return true;
}
async function change(file, fn, message) { for (let i = 0; i < 5; i++) { const { doc, sha } = await read(file); const next = fn(doc); if (!next) return; if (await write(file, next, sha, message)) return; } throw new Error(`write ${file}: kept clashing`); }

// ---------- what is due ----------
const fa = s => String(s).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[d]);
const hm = m => fa(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`);
const toMin = s => { const m = String(s || "").replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)).match(/^(\d{1,2})(?::(\d{2}))?$/); return m && +m[1] < 24 ? +m[1] * 60 + +(m[2] || 0) : null; };
const live = (doc, c) => Object.values((doc && doc[c]) || {}).filter(r => !r.del);
const getRec = (doc, c, id) => { const r = ((doc && doc[c]) || {})[id]; return r && !r.del ? r : null; };
function doseMin(R, of, s) {
  const L = (R.doses && (R.doses[of] || R.doses[String(of)])) || DEF_DOSES[of];
  const t = L && toMin(L[s]); if (t != null) return t;
  return of === 1 ? 480 : Math.round(480 + (720 * s) / (of - 1)); // more than the table has: spread 8:00 … 20:00
}
const join = a => a.filter(Boolean).join("، ");
const amountTxt = a => (a === "" || a == null ? "" : fa(a));

/** everything that came due in (now - windowMin, now]; the window may cross Tehran midnight, so each day it touches is
 *  checked on its own, with the window measured in that day's minutes (yesterday's 23:30 = 1410, today's 00:10 = 1450) */
export function dueNow(doc, now = NOW, windowMin = WINDOW) {
  const st = Object.fromEntries(["birds", "health", "doses", "meds", "water"].map(c => [c, live(doc, c)]));
  const R = getRec(doc, "settings", "remind") || {}, today = J.dayOf(now), mins = now.getHours() * 60 + now.getMinutes(), out = [];
  for (let day = J.dayOf(new Date(now.getTime() - windowMin * 60000)); day <= today; day++) {
    const hi = mins + (today - day) * 1440, lo = hi - windowMin; // the window in minutes from the start of `day`
    dueOn(st, R, day, t => t != null && t <= hi && t > lo, out);
  }
  return out;
}
function dueOn(st, R, day, inWin, out) {
  const birdName = id => (st.birds.find(b => b.id === id) || {}).name || "";
  // direct doses: one reminder per course and dose; a cage course names the birds still waiting
  const rows = B.dueToday([], st.health, [], st.doses, day, st.birds, st.meds).filter(r => r.type === "med");
  const groups = new Map(); for (const r of rows) { const k = `m:${r.ref}:${r.slot}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  for (const [k, G] of groups) {
    const left = G.filter(r => !r.done), r = G[0], t = doseMin(R, r.of, r.slot);
    if (!left.length || !inWin(t)) continue;
    const h = st.health.find(x => x.id === r.ref) || {}, T = B.targetOf(h, st.birds);
    const who = T.bird ? birdName(T.bird) : `قفس ${fa(T.cage || "")}`;
    const body = join([amountTxt(r.amount), T.bird ? "" : join(left.map(x => birdName(x.bird))), `ساعت ${hm(t)}`]);
    out.push({ key: `${day}:${k}`, title: `داروی ${who}: ${r.label || "دارو"}`, body });
  }
  // tonight's water, per cage with living birds
  const tw = toMin(R.water) ?? toMin(DEF_WATER);
  if (inWin(tw)) for (const cage of [...new Set(st.birds.filter(b => (b.status || "alive") === "alive" && b.cage).map(b => b.cage))]) {
    const W = B.waterTonight(st, cage, day); if (!W.length) continue;
    if (st.water.some(w => w.cage === cage && J.dayOf(new Date(w.at || w.u || 0)) === day)) continue; // already changed today
    out.push({ key: `${day}:w:${cage}`, title: `آب قفس ${fa(cage)}: ${join(W.map(w => w.name || "دارو"))} بریزید`, body: join([...W.map(w => [w.name, amountTxt(w.amount)].filter(Boolean).join(" ")), `ساعت ${hm(tw)}`]) });
  }
}

// ---------- send ----------
export async function run() {
  const { doc } = await read("db.json"); if (!doc) return log("no db.json");
  const due = dueNow(doc); const sentDoc = (await read("sent.json")).doc || {};
  const fresh = due.filter(d => !sentDoc[d.key]);
  const subs = live(doc, "subs").filter(s => s.endpoint && s.keys && (getRec(doc, "settings", "remind:" + s.user) || {}).on !== false && !(getRec(doc, "users", s.user) || {}).off);
  log(`due ${due.length}, new ${fresh.length}, phones ${subs.length}`);
  const dead = new Set();
  if (fresh.length && subs.length) {
    const V = { subject: SUBJECT, publicKey: process.env.VAPID_PUBLIC_TEST || VAPID_PUBLIC, privateKey: process.env.VAPID_PRIVATE || "" };
    for (const d of fresh) for (const s of subs) { if (dead.has(s.id)) continue;
      try { const st = await WP.send(s, JSON.stringify({ title: d.title, body: d.body, tag: d.key, url: "#/today" }), V);
        if (st === 404 || st === 410) dead.add(s.id); else if (st >= 300) log(`push failed ${st} (${s.id})`); }
      catch (e) { log(`push failed ${e.message} (${s.id})`); } }
  }
  const cut = NOW.getTime() - KEEP_DAYS * 864e5;
  if (fresh.length || Object.values(sentDoc).some(t => t < cut)) await change("sent.json", cur => { const n = { ...(cur || {}) };
    for (const d of fresh) n[d.key] = NOW.getTime(); for (const k of Object.keys(n)) if (n[k] < cut) delete n[k]; return n; }, `reminders: ${fresh.length}`);
  if (dead.size) await change("db.json", cur => { if (!cur || !cur.subs) return null; const t = Date.now(); let any = false;
    for (const id of dead) { const r = cur.subs[id]; if (r && !r.del && (r.u || 0) < t) { cur.subs[id] = { id, del: true, u: t, by: "bot" }; any = true; } } return any ? cur : null; }, `reminders: ${dead.size} phone(s) gone`);
  log(`sent ${fresh.length} × ${subs.length}, removed ${dead.size}`);
}
if (process.argv[1] && import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1]).href) await run();
