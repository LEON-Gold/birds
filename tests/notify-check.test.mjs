// «پرنده‌های من», push reminders (tab ۲'s own checks on tab ۱'s data-actions/notify.mjs + webpush.mjs). notify.mjs is run
// for real (node data-actions/notify.mjs, LOCAL_DIR + NOW) against a hand-made db.json and a stand-in push service. Every
// message is decrypted here with an independent RFC 8291 decoder built on Web Crypto (ECDH + HKDF + AES-GCM), not with
// webpush.mjs's own decrypt(), and every VAPID header is checked (RFC 8292: ES256 signature, aud, exp ≤ 24 h, sub, k).
// node app/tests/notify-check.test.mjs   (own port 8806)
import http from "node:http";
import crypto, { webcrypto as W } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
process.env.TZ = "Asia/Tehran";
const J = await import("../../data-actions/lib/jalali.js");

const ROOT = path.resolve(path.dirname(import.meta.filename), "..", ".."), NOTIFY = path.join(ROOT, "data-actions/notify.mjs");
let fails = 0;
const check = (n, ok, x = "") => { console.log((ok ? "ok   " : "FAIL ") + n + (x ? "  " + x : "")); if (!ok) fails++; };
const b64u = b => Buffer.from(b).toString("base64url");

// ---- a VAPID pair of our own (not webpush.mjs's helper) ----
const vk = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" }), vj = vk.privateKey.export({ format: "jwk" });
const VPUB = b64u(Buffer.concat([Buffer.from([4]), Buffer.from(vj.x, "base64url"), Buffer.from(vj.y, "base64url")])), VPRIV = vj.d;

// ---- receivers: each phone has a P-256 pair + 16-byte auth secret, made with Web Crypto ----
async function receiver() {
  const kp = await W.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  return { kp, pub: Buffer.from(await W.subtle.exportKey("raw", kp.publicKey)), auth: crypto.randomBytes(16) };
}
// RFC 8291 §3.4 + RFC 8188, independently: header salt(16) rs(4) idlen(1) keyid(as_public) | AES-GCM records
async function decrypt(rx, buf) {
  const salt = buf.subarray(0, 16), rs = buf.readUInt32BE(16), idlen = buf[20], as = buf.subarray(21, 21 + idlen), ct = buf.subarray(21 + idlen);
  if (idlen !== 65 || as[0] !== 4) throw new Error("keyid is not an uncompressed P-256 point");
  if (ct.length > rs) throw new Error("more than one record");
  const asKey = await W.subtle.importKey("raw", as, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = Buffer.from(await W.subtle.deriveBits({ name: "ECDH", public: asKey }, rx.kp.privateKey, 256));
  const hkdf = async (salt, ikm, info, len) => Buffer.from(await W.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info },
    await W.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), len * 8));
  const ikm = await hkdf(rx.auth, ecdh, Buffer.concat([Buffer.from("WebPush: info\0"), rx.pub, as]), 32);
  const cek = await hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), nonce = await hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const plain = Buffer.from(await W.subtle.decrypt({ name: "AES-GCM", iv: nonce }, await W.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), ct));
  let end = plain.length - 1; while (end >= 0 && plain[end] === 0) end--; // padding: zeros after the delimiter
  if (plain[end] !== 2) throw new Error("last-record delimiter 0x02 missing");
  return { text: plain.subarray(0, end).toString("utf8"), rs };
}

// ---- the push service stand-in ----
const RX = {}, got = [], bad = [];
const srv = http.createServer(async (q, r) => {
  const chunks = []; for await (const c of q) chunks.push(c); const body = Buffer.concat(chunks), who = q.url.split("/").pop();
  if (who === "gone") { r.writeHead(410); return r.end(); }
  if (who === "missing") { r.writeHead(404); return r.end(); }
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,\s]+),\s*k=(\S+)$/.exec(q.headers.authorization || "");
  if (!m) { bad.push(who + ": no vapid header"); r.writeHead(401); return r.end(); }
  const head = JSON.parse(Buffer.from(m[1], "base64url")), cl = JSON.parse(Buffer.from(m[2], "base64url"));
  const sigOk = crypto.verify("sha256", Buffer.from(m[1] + "." + m[2]), { key: vk.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(m[3], "base64url"));
  const now = Date.now() / 1000;
  if (!sigOk || head.alg !== "ES256" || m[4] !== VPUB || cl.aud !== "http://127.0.0.1:8806" || !(cl.exp > now && cl.exp <= now + 24 * 3600) || !/^(https:|mailto:)/.test(cl.sub))
    bad.push(who + ": vapid " + JSON.stringify({ sigOk, alg: head.alg, k: m[4] === VPUB, cl }));
  if (q.headers["content-encoding"] !== "aes128gcm" || !(+q.headers.ttl > 0)) bad.push(who + ": headers " + JSON.stringify(q.headers));
  try { const d = await decrypt(RX[who], body); got.push({ who, ...JSON.parse(d.text) }); } catch (e) { bad.push(who + ": decrypt " + e.message); }
  r.writeHead(201); r.end();
}).listen(8806);
const EP = "http://127.0.0.1:8806/p/";

// ---- db.json, worked by hand. Day D = 1405/09/19 (2026-12-10 in Tehran) ----
const D = J.dayOf(new Date("2026-12-10T12:00:00+03:30"));
const at = s => new Date(s).getTime();
for (const n of ["ali1", "ali2", "sara1"]) RX[n] = await receiver();
const sub = (id, user, ep) => ({ id, user, endpoint: EP + ep, keys: { p256dh: b64u(RX[ep] ? RX[ep].pub : RX.ali1.pub), auth: b64u(RX[ep] ? RX[ep].auth : RX.ali1.auth) }, ua: "t", at: 1, u: 1, by: user });
const idx = a => Object.fromEntries(a.map(r => [r.id, { u: 1, by: "u1", ...r }]));
const db = { v: 1, plans: {}, feeds: {}, lists: {},
  users: idx([{ id: "u1", name: "علی" }, { id: "u2", name: "سارا" }]),
  birds: idx([{ id: "k1", name: "پری", cage: "1" }, { id: "k2", name: "طلا", cage: "1" }, { id: "k3", name: "سبز", cage: "2" }]),
  meds: idx([{ id: "m1", n: "آنتی‌بیوتیک" }, { id: "m2", n: "ویتامین" }]),
  health: idx([
    { id: "c1", kind: "med", med: "m1", route: "direct", target: "k3", amount: "۱ قطره", times: 2, start: D - 1, end: D + 5 }, // 08:00 + 20:00
    { id: "c2", kind: "med", med: "m2", route: "water", target: "1", amount: "۲ قطره در ۱ لیتر", start: D - 1 },             // water, cage 1
    { id: "c3", kind: "med", med: "m2", route: "direct", target: "k1", times: 1, start: D, end: D },                          // 08:00, ticked
    { id: "c4", kind: "med", med: "m1", route: "direct", cage: "1", times: 1, start: D, end: D }]),                            // 08:00 cage, k1 ticked
  doses: idx([{ id: "t1", health: "c3", day: D, slot: 0, at: 1 }, { id: "t2", health: "c4", day: D, slot: 0, bird: "k1", at: 1 }]),
  water: idx([{ id: "w0", cage: "1", at: at("2026-12-09T20:10:00+03:30"), meds: [] }]), // yesterday's change doesn't count today
  settings: idx([{ id: "remind:u2", on: false }]),
  subs: idx([sub("s1", "u1", "ali1"), sub("s2", "u1", "ali2"), sub("s3", "u1", "gone"), sub("s4", "u1", "missing"), sub("s5", "u2", "sara1")]) };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "birds-notify-t2-"));
const put = d => fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify(d));
const readDb = () => JSON.parse(fs.readFileSync(path.join(dir, "db.json"), "utf8"));
const sent = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, "sent.json"), "utf8")); } catch { return {}; } };
put(db);
const run = now => new Promise((ok, no) => { got.length = 0; execFile(process.execPath, [NOTIFY], { env: { ...process.env, LOCAL_DIR: dir, NOW: now, VAPID_PRIVATE: VPRIV, VAPID_PUBLIC_TEST: VPUB } }, (e, o, se) => e ? no(new Error(se || e.message)) : ok(o)); });
const titles = (who = "ali1") => got.filter(g => g.who === who).map(g => g.title).sort();

try {
  // ---- 08:05: the morning doses ----
  let o = await run("2026-12-10T08:05:00+03:30");
  check("08:05: علی's two phones each get the untaken 08:00 doses (سبز's own course, and cage 1 for طلا only)",
    JSON.stringify(titles("ali1")) === JSON.stringify(["داروی سبز: آنتی‌بیوتیک", "داروی قفس ۱: آنتی‌بیوتیک"]) && JSON.stringify(titles("ali2")) === JSON.stringify(titles("ali1")), JSON.stringify(got.map(g => g.who + " " + g.title)) + " | " + o.trim());
  const cg = got.find(g => g.title.startsWith("داروی قفس ۱"));
  check("the cage message names طلا (still waiting), not پری (already ticked)", cg && /طلا/.test(cg.body) && !/پری/.test(cg.body), cg && cg.body);
  check("a dose already ticked (پری's ویتامین at 08:00) is not sent", !got.some(g => g.title.includes("ویتامین")));
  check("the message reads «۱ قطره، ساعت ۸:۰۰», opens #/today, tagged with its key", got.some(g => g.title === "داروی سبز: آنتی‌بیوتیک" && g.body === "۱ قطره، ساعت ۸:۰۰" && g.url === "#/today" && g.tag === `${D}:m:c1:0`), JSON.stringify(got[0]));
  check("سارا turned reminders off: her phone gets nothing", !got.some(g => g.who === "sara1"));
  check("independent RFC 8291 decrypt + RFC 8292 VAPID check: every message is valid (no bad ones)", bad.length === 0 && got.length === 4, bad.join(" | "));
  const d1 = readDb();
  check("the 410 phone and the 404 phone are removed from db.json (tombstone by «bot»); the live ones stay",
    d1.subs.s3.del === true && d1.subs.s3.by === "bot" && d1.subs.s4.del === true && !d1.subs.s1.del && !d1.subs.s2.del && !d1.subs.s5.del, JSON.stringify(d1.subs.s3));
  check("sent.json has the 2 keys sent", JSON.stringify(Object.keys(sent()).sort()) === JSON.stringify([`${D}:m:c1:0`, `${D}:m:c4:0`]), JSON.stringify(sent()));
  // ---- the same window again, then later ----
  await run("2026-12-10T08:20:00+03:30");
  check("08:20 (same 08:00 dose still inside the window): nothing sent twice", got.length === 0, JSON.stringify(got));
  await run("2026-12-10T08:59:00+03:30");
  check("08:59 (window end): still nothing", got.length === 0);
  await run("2026-12-10T09:01:00+03:30");
  check("09:01 (outside the window): nothing", got.length === 0);
  // a dose ticked between runs isn't sent even if sent.json lost its key
  // ---- evening: 20:00 dose + tonight's water ----
  await run("2026-12-10T20:05:00+03:30");
  check("20:05: the 20:00 dose and cage 1's water (yesterday's change doesn't count)", JSON.stringify(titles()) === JSON.stringify(["آب قفس ۱: ویتامین بریزید", "داروی سبز: آنتی‌بیوتیک"]), JSON.stringify(titles()));
  const wm = got.find(g => g.title.startsWith("آب"));
  check("the water message: «ویتامین ۲ قطره در ۱ لیتر، ساعت ۲۰:۰۰»", wm && wm.body === "ویتامین ۲ قطره در ۱ لیتر، ساعت ۲۰:۰۰", wm && wm.body);
  // next day: the water is changed at 19:50 → no water reminder at 20:05; the 20:00 dose is ticked → nothing at all
  const d2 = readDb();
  d2.water.w1 = { id: "w1", cage: "1", at: at("2026-12-11T19:50:00+03:30"), meds: [{ med: "m2" }], u: 5, by: "u1" };
  d2.doses.t3 = { id: "t3", health: "c1", day: D + 1, slot: 1, at: 1, u: 5, by: "u1" }; put(d2);
  await run("2026-12-11T20:05:00+03:30");
  check("next day 20:05: water already changed today and the dose ticked → nothing", got.length === 0, JSON.stringify(got.map(g => g.title)));
  // ---- Tehran time across midnight ----
  const d3 = readDb(); d3.settings.remind = { id: "remind", doses: { 1: ["00:00"] }, water: "23:50", u: 6 };
  d3.health.c5 = { id: "c5", kind: "med", med: "m2", route: "direct", target: "k2", times: 1, start: D + 2, end: D + 2, u: 6 }; put(d3);
  await run("2026-12-11T20:40:00Z"); // = 00:10 on 2026-12-12 in Tehran (UTC+3:30), still the 11th in UTC
  check("20:40 UTC = 00:10 Tehran next day: the 00:00 dose of a course that starts that Tehran day is sent, keyed to that day",
    titles().includes("داروی طلا: ویتامین") && Object.keys(sent()).includes(`${D + 2}:m:c5:0`), JSON.stringify(titles()) + " " + JSON.stringify(Object.keys(sent()).filter(k => k.includes("c5"))));
  await run("2026-12-11T19:30:00Z"); // = 23:00 on the 11th in Tehran
  check("19:30 UTC = 23:00 Tehran: the next day's 00:00 dose is not sent early", !got.some(g => g.title.includes("طلا")), JSON.stringify(titles()));
  // water at 23:50 on the 12th (no change that day); the cron run comes 30 min late, at 00:20 on the 13th
  await run("2026-12-12T23:55:00+03:30");
  const onTime = titles().filter(t => t.startsWith("آب قفس ۱"));
  check("23:55 on the 12th: the 23:50 water reminder is sent on time", onTime.length === 1, JSON.stringify(titles()));
  const d3b = readDb(); delete (d3b.water || {}).zz; put(d3b);
  const sj = sent(); delete sj[`${D + 2}:w:1`]; fs.writeFileSync(path.join(dir, "sent.json"), JSON.stringify(sj)); // as if the 23:55 run never happened
  await run("2026-12-13T00:20:00+03:30");
  check("the same 23:50 water reminder, when the only run comes 30 min late after midnight (00:20), is still sent",
    titles().some(t => t.startsWith("آب قفس ۱")), JSON.stringify(titles()) + " sent.json: " + JSON.stringify(Object.keys(sent()).filter(k => k.includes(":w:"))));
  // ---- turned off: all of that person's phones; back on ----
  const d4 = readDb(); d4.settings["remind:u1"] = { id: "remind:u1", on: false, u: 7 }; d4.health.c6 = { id: "c6", kind: "med", med: "m1", route: "direct", target: "k3", times: 1, start: D + 3, end: D + 3, u: 7 }; put(d4);
  d4.settings.remind.doses = { 1: ["08:00"] }; put(d4);
  await run("2026-12-13T08:05:00+03:30");
  check("علی turns reminders off: none of his phones get anything (and سارا is still off)", got.length === 0, JSON.stringify(got.map(g => g.who)));
  check("a dose nobody wants is still marked in sent.json (it won't burst out later when someone turns reminders on)", Object.keys(sent()).includes(`${D + 3}:m:c6:0`), JSON.stringify(Object.keys(sent())));
  const d5 = readDb(); d5.settings["remind:u2"] = { id: "remind:u2", on: true, u: 8 }; d5.health.c7 = { id: "c7", kind: "med", med: "m1", route: "direct", target: "k3", times: 1, start: D + 4, end: D + 4, u: 8 }; put(d5);
  await run("2026-12-14T08:05:00+03:30");
  check("سارا turns them back on: only her phone gets the 08:00 doses (c1 slot 0 and c7, both «داروی سبز: آنتی‌بیوتیک»)", got.length === 2 && got.every(g => g.who === "sara1") && got[0].tag !== got[1].tag, JSON.stringify(got.map(g => g.who + " " + g.title)));
  check("no bad message in the whole run", bad.length === 0, bad.join(" | "));
} catch (e) { check("the run finished", false, e.stack); }
finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
console.log(fails ? `\n${fails} FAIL` : "\nall ok");
process.exit(fails ? 1 : 0);
