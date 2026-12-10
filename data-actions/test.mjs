// run: node data-actions/test.mjs — notify.mjs against a fake db.json (local folder) and a push-service stand-in that
// checks the VAPID signature and decrypts every message.
process.env.TZ = "Asia/Tehran";
import http from "node:http"; import crypto from "node:crypto"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { fileURLToPath } from "node:url";
import * as WP from "./webpush.mjs"; import * as J from "./lib/jalali.js";
const HERE = path.dirname(fileURLToPath(import.meta.url));
let f = 0; const ok = (n, c, x = "") => { console.log((c ? "ok   " : "FAIL ") + n + (c ? "" : "  " + JSON.stringify(x))); if (!c) f++; };
const V = WP.vapidKeys(); // a test pair (the real private key is never here)

// phones: each has its own ECDH pair + auth secret
const phone = () => { const e = crypto.createECDH("prime256v1"); e.generateKeys(); return { priv: e.getPrivateKey(), pub: e.getPublicKey(), auth: crypto.randomBytes(16) }; };
const P1 = phone(), P2 = phone(), P3 = phone();
const got = []; let bad = [];
const srv = http.createServer(async (q, r) => {
  const chunks = []; for await (const c of q) chunks.push(c); const body = Buffer.concat(chunks), who = q.url.split("/").pop();
  if (who === "gone") { r.writeHead(410); return r.end(); }
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(q.headers.authorization || "");
  if (!m || m[4] !== V.publicKey || q.headers["content-encoding"] !== "aes128gcm") { bad.push("headers"); r.writeHead(401); return r.end(); }
  const p = Buffer.from(m[4], "base64url"), key = crypto.createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: p.subarray(1, 33).toString("base64url"), y: p.subarray(33).toString("base64url") } });
  const sigOk = crypto.verify("sha256", Buffer.from(m[1] + "." + m[2]), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(m[3], "base64url"));
  const claims = JSON.parse(Buffer.from(m[2], "base64url")); if (!sigOk || claims.aud !== "http://127.0.0.1:3093" || !claims.sub) { bad.push("jwt"); r.writeHead(403); return r.end(); }
  const ua = { p1: P1, p3: P3 }[who]; try { got.push({ who, ...JSON.parse(WP.decrypt(ua, body)) }); } catch (e) { bad.push("decrypt " + e.message); }
  r.writeHead(201); r.end();
}).listen(3093);
const EP = "http://127.0.0.1:3093/p/", sub = (id, user, ep, ph) => ({ id, user, endpoint: EP + ep, keys: { p256dh: ph.pub.toString("base64url"), auth: ph.auth.toString("base64url") }, ua: "test", at: 1, u: 1 });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "birds-notify-")), D = J.dayOf(new Date("2026-12-10T12:00:00+03:30"));
const idx = a => Object.fromEntries(a.map(r => [r.id, { u: 1, by: "u1", ...r }]));
const db = { v: 1,
  users: idx([{ id: "u1", name: "علی" }, { id: "u2", name: "مریم" }, { id: "u3", name: "رفته", off: true }]),
  birds: idx([{ id: "b1", name: "نارنجی", cage: "1" }, { id: "b2", name: "زرد", cage: "1" }, { id: "b3", name: "سبز", cage: "2" }, { id: "b4", name: "آبی", cage: "2" }, { id: "b5", name: "فروخته", cage: "2", status: "sold" }]),
  meds: idx([{ id: "m1", n: "قطره‌ی چشم" }, { id: "m2", n: "آنتی‌بیوتیک" }, { id: "m3", n: "ویتامین" }]),
  health: idx([
    { id: "h1", kind: "med", med: "m1", route: "direct", target: "b1", amount: "1 قطره", times: 2, start: D - 1, end: D + 3 },
    { id: "h2", kind: "med", med: "m3", route: "direct", cage: "2", times: 1, start: D, end: D },
    { id: "h3", kind: "med", med: "m2", route: "water", cage: "1", amount: "5 قطره", times: 1, start: D - 2, end: D + 2 },
    { id: "h4", kind: "med", med: "m1", route: "direct", target: "b2", times: 1, start: D + 1 }]), // starts tomorrow
  doses: {}, water: {}, feeds: {}, plans: {}, lists: {},
  settings: idx([{ id: "remind", doses: { 2: ["۸", "20:00"] }, water: "20:30" }, { id: "remind:u2", on: false }]),
  subs: idx([sub("s1", "u1", "p1", P1), sub("s2", "u1", "gone", P2), sub("s3", "u2", "p3", P3), sub("s4", "u3", "p3", P3)]) };
fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify(db));
const readDb = () => JSON.parse(fs.readFileSync(path.join(dir, "db.json"), "utf8"));
const runAsync = now => new Promise((res, rej) => { got.length = 0; import("node:child_process").then(({ execFile }) =>
  execFile("node", [path.join(HERE, "notify.mjs")], { env: { ...process.env, LOCAL_DIR: dir, NOW: now, VAPID_PRIVATE: V.privateKey, VAPID_PUBLIC_TEST: V.publicKey } }, (e, o, se) => e ? rej(new Error(se || e.message)) : res(o))); });

let o = await runAsync("2026-12-10T08:10:00+03:30");
ok("08:10 → 2 reminders, to phone 1 only", got.length === 2 && got.every(g => g.who === "p1"), { o, got, bad });
ok("bird dose text", got.some(g => g.title === "داروی نارنجی: قطره‌ی چشم" && /۱ قطره/.test(g.body) && /ساعت ۸:۰۰/.test(g.body) && g.url === "#/today"), got);
ok("cage dose names the living birds", got.some(g => g.title === "داروی قفس ۲: ویتامین" && /سبز/.test(g.body) && /آبی/.test(g.body) && !/فروخته/.test(g.body)), got);
ok("signature + encryption checked", bad.length === 0, bad);
ok("gone phone removed from db.json (tombstone)", readDb().subs.s2.del === true && readDb().subs.s2.by === "bot" && !readDb().subs.s1.del);
ok("sent.json written", Object.keys(JSON.parse(fs.readFileSync(path.join(dir, "sent.json")))).length === 2);
o = await runAsync("2026-12-10T08:25:00+03:30");
ok("next run: nothing twice", got.length === 0, { o, got });
// 20:00 dose already given + an evening run that comes 40 min late
const d2 = readDb(); d2.doses.t1 = { id: "t1", health: "h1", day: D, slot: 1, at: 1, u: 2, by: "u1" }; fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify(d2));
o = await runAsync("2026-12-10T20:40:00+03:30");
ok("20:40: dose ticked → only water", got.length === 1 && got[0].title === "آب قفس ۱: آنتی‌بیوتیک بریزید" && /آنتی‌بیوتیک ۵ قطره/.test(got[0].body) && /ساعت ۲۰:۳۰/.test(got[0].body), { o, got });
// next day: water already changed → no water reminder; dose slot 0 again
const d3 = readDb(); d3.water.w1 = { id: "w1", cage: "1", at: new Date("2026-12-11T19:00:00+03:30").getTime(), meds: [{ med: "m2" }], u: 3 }; fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify(d3));
o = await runAsync("2026-12-11T20:45:00+03:30");
ok("next day 20:45: water done today → only the 20:00 dose", got.length === 1 && got[0].title === "داروی نارنجی: قطره‌ی چشم" && /۲۰:۰۰/.test(got[0].body), { o, got });
o = await runAsync("2026-12-11T08:05:00+03:30");
ok("next day 08:05: tomorrow-course starts, cage course ended", got.length === 2 && got.some(g => g.title === "داروی زرد: قطره‌ی چشم") && got.some(g => g.title === "داروی نارنجی: قطره‌ی چشم"), got.map(g => g.title));
o = await runAsync("2026-12-11T10:00:00+03:30");
ok("outside any window → nothing", got.length === 0, got);
// sent.json keeps 3 days only
o = await runAsync("2026-12-15T09:00:00+03:30");
ok("sent.json pruned after 3 days", Object.keys(JSON.parse(fs.readFileSync(path.join(dir, "sent.json")))).every(k => !k.startsWith(D + ":")), JSON.parse(fs.readFileSync(path.join(dir, "sent.json"))));
console.log(f ? `${f} FAILED` : "all passed"); srv.close(); process.exit(f ? 1 : 0);
