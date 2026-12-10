// «پرنده‌های من», logic and sync (tab ۲). Part 1: birds.js in node, every expected value worked out by hand in the comment
// next to it. Part 2: store.js on two «phones» (two separate headless Chrome profiles) against a stand-in for GitHub:
// sharing, who made each change, newer copy wins, deletes stay deleted.
// node app/tests/logic.test.mjs          (Chrome: CHROME=<path>; own ports 8801 / 8783 / 9353)
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import * as B from "../js/birds.js";
import * as J from "../js/jalali.js";

let fails = 0;
const check = (n, ok, x = "") => { console.log((ok ? "ok   " : "FAIL ") + n + (x ? "  " + x : "")); if (!ok) fails++; };
const D = J.parse("1405/09/19");

// ================= dueToday =================
const birds = [{ id: "b1", name: "پری", status: "alive", cage: "C1" }, { id: "b2", name: "طلا", status: "sold" }, { id: "b3", del: true }, { id: "b4", name: "بی‌وضعیت" }];
const plans = [
  { id: "p1", bird: "b1", food: "ارزن", amount: 2, unit: "قاشق", times: 2, every: 1, start: D - 10 },   // twice a day → 2 rows
  { id: "p2", cage: "C1", food: "میوه", times: 1, every: 2, start: D - 3 },                             // every 2 days, 3 days in → not today
  { id: "p3", cage: "C1", food: "تخم‌مرغ", times: 1, every: 2, start: D - 4 },                           // 4 days in → today
  { id: "p4", bird: "b1", food: "قدیمی", start: D - 9, end: D - 1 },                                     // ended yesterday
  { id: "p5", bird: "b1", food: "فردا", start: D + 1 },                                                  // starts tomorrow
  { id: "p6", bird: "b1", food: "متوقف", start: D - 9, off: true },                                      // paused
  { id: "p7", bird: "b2", food: "فروخته", start: D - 9 },                                                // bird sold
  { id: "p8", bird: "b3", food: "حذف‌شده", start: D - 9 },                                               // bird deleted (tombstone)
  { id: "p9", bird: "b4", food: "بدون وضعیت", start: D - 9 },                                            // no status = alive
  { id: "p10", del: true, bird: "b1", food: "پاک‌شده", start: D - 9 }];                                  // the plan itself deleted
const health = [
  { id: "h1", bird: "b1", kind: "med", med: "ویتامین", dose: "۲ قطره", perDay: 3, start: D - 2, end: D + 4 },
  { id: "h2", bird: "b1", kind: "med", med: "تمام‌شده", perDay: 1, start: D - 9, end: D - 1 },
  { id: "h3", bird: "b1", kind: "sick", day: D, note: "عطسه" },
  { id: "h5", bird: "b2", kind: "med", med: "پرنده‌ی فروخته", perDay: 1, start: D - 1, end: D + 1 }];
const feeds = [{ id: "f1", plan: "p1", day: D, slot: 1, at: 123, by: "u1" }, { id: "f2", plan: "p1", day: D - 1, slot: 0, by: "u1" }, { id: "f3", plan: "p3", day: D, slot: 0, by: "u2", del: true }];
const doses = [{ id: "d1", health: "h1", day: D, slot: 2, at: 456, by: "u2" }, { id: "d2", health: "h1", day: D - 1, slot: 0, by: "u2" }, { id: "d3", health: "h1", day: D - 2, slot: 1, by: "u1", del: true }];
{ const L = B.dueToday(plans, health, feeds, doses, D, birds), keys = L.map(x => x.key);
  // p1 ×2, p3, p9 (food) then h1 ×3 (medicine) = 7
  check("today: p1 twice, p3 (every 2 days, 4 days in), p9, then h1 three doses = 7 rows", keys.join() === "f:p1:0,f:p1:1,f:p3:0,f:p9:0,m:h1:0,m:h1:1,m:h1:2", keys.join());
  check("not today: every-2 plan 3 days in, ended, not started, paused, deleted plan, ended course, sick note", !keys.some(k => /p2|p4|p5|p6|p10|h2|h3/.test(k)));
  check("a sold bird's plan and course are left out", !keys.some(k => /p7|h5/.test(k)));
  check("a deleted bird ({id, del:true}) is left out too", !keys.includes("f:p8:0"), keys.includes("f:p8:0") ? "p8 shows: the bird's tombstone has no status, so it counts as alive" : "");
  const r = Object.fromEntries(L.map(x => [x.key, x]));
  check("ticked: p1 slot 1 done by u1 at 123; slot 0 not (yesterday's tick does not count)", r["f:p1:1"].done && r["f:p1:1"].by === "u1" && r["f:p1:1"].at === 123 && r["f:p1:1"].tick === "f1" && !r["f:p1:0"].done);
  check("a deleted tick does not count (p3 not done)", r["f:p3:0"] && !r["f:p3:0"].done);
  check("dose 3 of 3 done by u2 at 456; doses 1 and 2 not", r["m:h1:2"].done && r["m:h1:2"].by === "u2" && r["m:h1:2"].at === 456 && !r["m:h1:0"].done && !r["m:h1:1"].done);
  check("rows carry the label, amount, unit and «of»", r["f:p1:0"].label === "ارزن" && r["f:p1:0"].amount === 2 && r["f:p1:0"].unit === "قاشق" && r["f:p1:0"].of === 2 && r["m:h1:0"].label === "ویتامین" && r["m:h1:0"].amount === "۲ قطره" && r["m:h1:0"].of === 3);
  check("without the bird list nothing is filtered by status (p7, h5 appear)", (() => { const k = B.dueToday(plans, health, feeds, doses, D).map(x => x.key); return k.includes("f:p7:0") && k.includes("m:h5:0"); })()); }

// a course with a start and no end: what the daily list and course() say must agree
{ const open = { id: "h4", bird: "b1", kind: "med", med: "بی‌پایان", perDay: 1, start: D - 5 };
  const shown = B.dueToday([], [open], [], [], D, birds).length, c = B.course(open, D);
  check("a course with no end date: daily list and course() agree", (shown > 0) === c.active, `daily list shows it: ${shown > 0}; course(): days ${c.days}, active ${c.active}, ended ${c.ended}`); }

// ================= course =================
// h1: day D−2 to D+4 = 7 days, 3 a day = 21 doses. Today D is day 3, 4 days left after today.
{ const c = B.course(health[0], D, doses);
  check("course: 7 days, today day 3, 4 left, active, 21 doses, 2 given (the deleted tick left out)", c.days === 7 && c.day === 3 && c.left === 4 && c.active && !c.ended && !c.upcoming && c.doses === 21 && c.given === 2, JSON.stringify(c));
  const b = B.course(health[0], D - 5), a = B.course(health[0], D + 10), last = B.course(health[0], D + 4);
  check("before the start: day 0, all 7 days left, upcoming", b.day === 0 && b.left === 7 && b.upcoming && !b.active, JSON.stringify(b));
  check("on the last day: day 7, 0 left, still active", last.day === 7 && last.left === 0 && last.active, JSON.stringify(last));
  check("after the end: day 7, 0 left, ended", a.day === 7 && a.left === 0 && a.ended && !a.active, JSON.stringify(a)); }

// ================= age =================
{ const A = (h, d) => B.age(J.parse(h), J.parse(d));
  const x = A("1404/09/19", "1405/09/19"); // 1404 is not a leap year (Esfand 29) → 365 days
  check("age: exactly one year = 1 y 0 m 0 d, 365 days", x.y === 1 && x.m === 0 && x.d === 0 && x.days === 365, JSON.stringify(x));
  const y = A("1404/12/15", "1405/01/10"); // 14 days to the end of Esfand (29) + 10 = 24
  check("age across the year end: 0 y 0 m 24 d", y.y === 0 && y.m === 0 && y.d === 24 && y.days === 24, JSON.stringify(y));
  const z = A("1404/06/31", "1404/07/30"); // Shahrivar 31 → Mehr 30 = 30 days, not yet a month
  check("age from a 31-day month into a 30-day one: 0 m 30 d", z.m === 0 && z.d === 30 && z.days === 30, JSON.stringify(z));
  const w = A("1405/02/10", "1405/09/19"); // 7 months 9 days
  check("age: 7 m 9 d", w.y === 0 && w.m === 7 && w.d === 9, JSON.stringify(w));
  check("age before hatching or with no date: null", B.age(D + 1, D) === null && B.age(0, D) === null); }

// ================= family =================
{ const L = [{ id: "F", name: "پدر", sex: "m" }, { id: "M", name: "مادر", sex: "f" }, { id: "O", name: "مادر دیگر", sex: "f" },
    { id: "K1", name: "جوجه ۱", father: "F", mother: "M" }, { id: "K2", name: "جوجه ۲", father: "F", mother: "M" },
    { id: "K3", name: "ناتنی", father: "F", mother: "O" }, { id: "Kd", father: "F", del: true }, { id: "N", name: "تنها" }];
  const f = B.family(L, "K1"), ids = a => a.map(x => x.id).sort().join();
  check("K1: father F, mother M, siblings K2 + half-sibling K3 (deleted Kd left out)", f.father.id === "F" && f.mother.id === "M" && ids(f.siblings) === "K2,K3" && !f.children.length, ids(f.siblings));
  check("F: children K1, K2, K3", ids(B.family(L, "F").children) === "K1,K2,K3");
  check("M: children K1, K2 only", ids(B.family(L, "M").children) === "K1,K2");
  check("a bird with no parents has no siblings; an unknown id is empty", !B.family(L, "N").siblings.length && B.family(L, "zz").father === null); }

// ================= weights, find, healthOf, planFor =================
{ const H = [{ id: "w3", bird: "b1", kind: "weight", day: D, weight: 30.9 }, { id: "w1", bird: "b1", kind: "weight", day: D - 20, weight: 30.5 },
    { id: "w2", bird: "b1", kind: "weight", day: D - 10, weight: "31.2" }, { id: "w0", bird: "b1", kind: "weight", day: D - 5, weight: 0 }, { id: "wx", bird: "b2", kind: "weight", day: D, weight: 99 }];
  const W = B.weights(H, "b1");
  check("weights: oldest first 30.5 → 31.2 (+0.7) → 30.9 (−0.3); a 0 g entry and other birds left out", W.map(x => x.w).join() === "30.5,31.2,30.9" && W.map(x => x.diff).join() === "0,0.7,-0.3", JSON.stringify(W));
  check("last weight 30.9 g today", (B.lastWeight(H, "b1") || {}).w === 30.9 && B.lastWeight(H, "b9") === null); }
{ const L = [{ id: "1", name: "زرد", ring: "123", sex: "m", species: "قناری", cage: "C1" }, { id: "2", name: "آبی", ring: "777", color: "آبی روشن", species: "مرغ عشق" },
    { id: "3", name: "سبز", notes: "حلقه‌ی ۱۲۳۴", status: "sold" }, { id: "4", name: "قرمز", del: true, ring: "123" }];
  check("find: Persian digits «۱۲۳» match ring 123 and the note «۱۲۳۴»; the deleted bird is left out", B.find(L, { q: "۱۲۳" }).map(b => b.id).sort().join() === "1,3", B.find(L, { q: "۱۲۳" }).map(b => b.id).join());
  check("find: no sex given counts as «u»; species filter; status filter (no status = alive)", B.find(L, { sex: "u" }).map(b => b.id).sort().join() === "2,3" && B.find(L, { species: "قناری" }).length === 1 && B.find(L, { status: "alive" }).map(b => b.id).sort().join() === "1,2");
  check("find: sorted by name (آبی, زرد)", B.find(L, { q: "" }).slice(0, 2).map(b => b.name).join() === "آبی,زرد", B.find(L, {}).map(b => b.name).join()); }
check("healthOf: b1's events newest first, deleted left out", B.healthOf([...health, { id: "hz", bird: "b1", kind: "other", day: D + 9, del: true }], "b1").map(h => h.id).join() === "h3,h1,h2", B.healthOf(health, "b1").map(h => h.id).join());
check("planFor: the bird's own and its cage's plans, not paused or deleted", B.planFor(plans, birds[0]).map(p => p.id).sort().join() === "p1,p2,p3,p4,p5", B.planFor(plans, birds[0]).map(p => p.id).sort().join());

// ================= v2: medicines in the water, cage courses, illness, prescriptions (worked by hand) =================
{ const bd = [{ id: "k1", name: "الف", cage: "C1" }, { id: "k2", name: "ب", cage: "C1", status: "alive" }, { id: "k3", name: "پ", cage: "C1", status: "sold" },
    { id: "k4", name: "ت", cage: "C1", del: true }, { id: "k5", name: "ث", cage: "C2" }, { id: "k7", name: "ج", cage: "C4", status: "lost" }];
  const meds = [{ id: "m1", n: "آنتی‌بیوتیک", form: "قطره" }, { id: "m2", n: "ویتامین", form: "پودر" }];
  const H = [
    { id: "c1", kind: "med", med: "m1", route: "water", target: "C1", amount: "۲ قطره در ۱ لیتر", times: 1, start: D - 3, end: D + 2, from: "v1", for: "s1" }, // on
    { id: "c2", kind: "med", med: "m2", route: "water", target: "C1", amount: "نصف پیمانه", start: D - 10, end: D - 1 },               // ended yesterday
    { id: "c3", kind: "med", med: "m2", route: "water", target: "k2", amount: "۱ پیمانه", start: D },                                 // bird in C1, open-ended
    { id: "c4", kind: "med", med: "m1", route: "water", target: "k3", amount: "x", start: D - 1 },                                    // sold bird in C1
    { id: "c5", kind: "med", med: "m1", route: "water", target: "C2", amount: "y", start: D + 1 },                                    // starts tomorrow
    { id: "c8", kind: "med", med: "m2", route: "water", target: "C4", amount: "z", start: D - 1 },                                    // cage with no living bird
    { id: "c6", kind: "med", med: "m2", route: "direct", target: "C1", amount: "۱ قطره", times: 2, start: D - 1, end: D + 1 },          // by hand, whole cage
    { id: "c7", kind: "med", bird: "k5", med: "قطره چشم", dose: "۱ قطره", perDay: 3, start: D - 2, end: D + 4 },                       // v1: no route, name as text
    { id: "cz", kind: "med", med: "m1", route: "water", target: "C1", amount: "del", start: D - 1, del: true },
    { id: "s1", kind: "sick", cage: "C1", illness: "اسهال", start: D - 2 }, { id: "s2", kind: "sick", bird: "k1", illness: "سرماخوردگی", start: D - 20, end: D - 10 },
    { id: "v1", kind: "vet", bird: "k1", day: D - 3, illness: "اسهال", photos: ["ph1", "ph2"] }, { id: "v2", kind: "vet", cage: "C1", day: D - 1, photos: ["ph3"] }];
  const water = [{ id: "w1", cage: "C1", at: 1000, by: "u1", meds: [] }, { id: "w2", cage: "C1", at: 3000, by: "u2", meds: [{ med: "m1", amount: "۲ قطره در ۱ لیتر" }] },
    { id: "w3", cage: "C1", at: 5000, by: "u1", del: true }, { id: "w4", cage: "C2", at: 9000, by: "u1" }];
  const st = { birds: bd, health: H, meds, water, doses: [] };
  const wt = B.waterTonight(st, "C1", D);
  check("v2 targetOf: target C1 → the cage, target k2 → the bird, v1 bird field kept", JSON.stringify([B.targetOf(H[0], bd), B.targetOf(H[2], bd), B.targetOf(H[7], bd)]) === JSON.stringify([{ bird: "", cage: "C1" }, { bird: "k2", cage: "" }, { bird: "k5", cage: "" }]));
  check("v2 waterTonight C1 today: the cage course (whole cage) + k2's course; the ended one, the sold bird's and the deleted one left out",
    wt.map(w => `${w.course}|${w.name}|${w.amount}|${w.birds.join("+")}`).join(" ; ") === "c1|آنتی‌بیوتیک|۲ قطره در ۱ لیتر| ; c3|ویتامین|۱ پیمانه|k2", JSON.stringify(wt));
  check("v2 waterTonight C1 yesterday: both cage courses (c2 ends that day), k2's not started yet", B.waterTonight(st, "C1", D - 1).map(w => w.course).join() === "c1,c2");
  check("v2 waterTonight C1 in 3 days: c1 has ended (end D+2), only the open one is left", B.waterTonight(st, "C1", D + 3).map(w => w.course).join() === "c3");
  check("v2 waterTonight: tomorrow's course not today; a cage with no living bird gets nothing", B.waterTonight(st, "C2", D).length === 0 && B.waterTonight(st, "C2", D + 1).map(w => w.course).join() === "c5" && B.waterTonight(st, "C4", D).length === 0);
  const wr = B.waterRow(st, "C1", D);
  check("v2 waterRow: a new water record for C1 pre-filled with tonight's medicines and amounts", JSON.stringify(wr) === JSON.stringify({ cage: "C1", meds: [{ med: "m1", amount: "۲ قطره در ۱ لیتر" }, { med: "m2", amount: "۱ پیمانه" }] }), JSON.stringify(wr));
  const lw = B.lastWater(st, "C1");
  check("v2 lastWater C1: the newest not-deleted change (w2, by u2, with m1); unknown cage → null", lw && lw.id === "w2" && lw.by === "u2" && lw.meds[0].med === "m1" && B.lastWater(st, "C9") === null, JSON.stringify(lw));
  const due = B.dueToday([], H, [], [{ id: "t1", health: "c6", day: D, slot: 0, bird: "k1", by: "u1", at: 77 }, { id: "t2", health: "c6", day: D, slot: 1 }], D, bd, meds);
  const m6 = due.filter(r => r.ref === "c6");
  check("v2 dueToday: a cage course by hand gives one row per living bird (k1, k2) × 2 a day, keys m:c6:<slot>:<bird>; sold/deleted birds get none",
    m6.map(r => r.key).sort().join() === "m:c6:0:k1,m:c6:0:k2,m:c6:1:k1,m:c6:1:k2" && m6.every(r => r.cage === "C1" && r.label === "ویتامین" && r.amount === "۱ قطره"), m6.map(r => r.key).join());
  check("v2 dueToday: a tick counts only for the bird it carries (k1 slot 0 done; a tick with no bird marks nobody)",
    m6.filter(r => r.done).map(r => r.key).join() === "m:c6:0:k1" && m6.find(r => r.done).by === "u1");
  check("v2 dueToday: water courses never show as doses", !due.some(r => ["c1", "c2", "c3", "c4", "c5", "c8"].includes(r.ref)), due.map(r => r.ref).join());
  const m7 = due.filter(r => r.ref === "c7"), k7 = B.course(H[7], D);
  check("v2 old course (no route, name as text, dose, perDay): still 3 doses by hand for k5, label and amount as typed", m7.length === 3 && m7.every(r => r.bird === "k5" && r.label === "قطره چشم" && r.amount === "۱ قطره") && m7[0].key === "m:c7:0", JSON.stringify(m7[0]));
  check("v2 old course: course() reads route direct, 3 a day, 7 days, day 3, 4 left", k7.route === "direct" && k7.times === 3 && k7.days === 7 && k7.day === 3 && k7.left === 4 && k7.bird === "k5", JSON.stringify(k7));
  const ids = (b, d = D) => B.activeCourses(st, b, d).map(h => h.id).join();
  check("v2 activeCourses: k1 = cage courses (c6, c1); k2 adds its own (c3, c6, c1); sold k3 only its own (c4), not the cage's", ids("k1") === "c6,c1" && ids("k2") === "c3,c6,c1" && ids("k3") === "c4", `${ids("k1")} | ${ids("k2")} | ${ids("k3")}`);
  const ill = B.activeIllness(st, "k1", D);
  check("v2 activeIllness k1: the cage's «اسهال» (with course c1); the cold that ended is left out", ill.map(h => h.id).join() === "s1" && ill[0].courses.map(c => c.id).join() === "c1", JSON.stringify(ill.map(h => h.id)));
  const px = B.prescriptions(st, "k1");
  check("v2 prescriptions k1: newest first (cage visit v2, then v1 with 2 photos and course c1); k2 sees only the cage's", px.map(h => h.id).join() === "v2,v1" && px[1].photos.length === 2 && px[1].courses.map(c => c.id).join() === "c1" && B.prescriptions(st, "k2").map(h => h.id).join() === "v2");
  check("v2 medName: an id from the cabinet → its name; v1 text stays as typed", B.medName(meds, "m1") === "آنتی‌بیوتیک" && B.medName(meds, "قطره چشم") === "قطره چشم"); }

// ================= sync: two phones against a stand-in for GitHub =================
const root = path.dirname(path.dirname(import.meta.filename)); // app/
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const files = new Map(); let n = 0;
const gh = http.createServer(async (q, r) => {
  const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type, If-None-Match, Accept", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS", "Access-Control-Expose-Headers": "ETag" };
  if (q.method === "OPTIONS") { r.writeHead(204, H); return r.end(); }
  if (q.headers.authorization !== "Bearer good-key") { r.writeHead(401, H); return r.end("{}"); }
  const m = /^\/repo(?:\/contents\/(.+))?$/.exec(new URL(q.url, "http://x").pathname);
  if (!m) { r.writeHead(404, H); return r.end("{}"); }
  if (!m[1]) { r.writeHead(200, { ...H, "Content-Type": "application/json" }); return r.end(JSON.stringify({ permissions: { push: true } })); }
  const f = files.get(m[1]);
  if (q.method === "GET") { if (!f) { r.writeHead(404, H); return r.end("{}"); }
    if (/raw/.test(q.headers.accept || "")) { r.writeHead(200, H); return r.end(Buffer.from(f.b64, "base64")); }
    if (q.headers["if-none-match"] === '"' + f.sha + '"') { r.writeHead(304, H); return r.end(); }
    r.writeHead(200, { ...H, "Content-Type": "application/json", ETag: '"' + f.sha + '"' }); return r.end(JSON.stringify({ sha: f.sha, content: f.b64, encoding: "base64" })); }
  let b = ""; for await (const c of q) b += c; const j = JSON.parse(b);
  if (f && j.sha !== f.sha) { r.writeHead(f && !j.sha ? 422 : 409, H); return r.end("{}"); }
  const s = "s" + (++n); files.set(m[1], { sha: s, b64: j.content }); r.writeHead(200, { ...H, "Content-Type": "application/json" }); r.end(JSON.stringify({ content: { sha: s } }));
}).listen(8801);
// the app's own files, plus one test page that loads only the store (the screens are tab ۰'s, not needed here)
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
const site = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (p === "/__store.html") { r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return r.end(`<!doctype html><meta charset="utf-8"><script type="module">import * as S from "./js/store.js"; await S.init(); window.S = S; window.ready = 1;</script>`); }
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory() || p.includes("/tests/")) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); }).listen(8783);
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), "birds-logic-"))}`, "--remote-debugging-port=9353", "about:blank"], { stdio: "ignore" });
let ws;
try {
  let ver; for (let i = 0; i < 50 && !ver; i++) { await sleep(200); try { ver = await (await fetch("http://127.0.0.1:9353/json/version")).json(); } catch {} }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const wait = new Map(), errors = [];
  const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const phone = async () => { // a browser profile of its own, like a separate phone
    const { result: { browserContextId } } = await send("Target.createBrowserContext", {});
    const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
    for (const d of ["Page", "Runtime"]) await send(d + ".enable", {}, sessionId);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('birds.testApi','http://127.0.0.1:8801/repo')" }, sessionId);
    await send("Page.navigate", { url: "http://127.0.0.1:8783/__store.html" }, sessionId);
    for (let i = 0; i < 40; i++) { await sleep(100); const r = await send("Runtime.evaluate", { expression: "!!window.ready", returnByValue: true }, sessionId); if (r.result.result.value) break; }
    return async js => { const r = await send("Runtime.evaluate", { expression: `(async()=>{const S=window.S;${js}})()`, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "eval failed"); return r.result.result.value; };
  };
  const A = await phone(), Bp = await phone();
  const bad = await A("try{await S.connect('bad-key');return 'connected'}catch(e){return 'refused '+(e.status||'')}");
  check("sync: a wrong GitHub key is refused", /^refused/.test(bad), bad);
  const ali = await A("const u=await S.addUser('علی','pass-1234');await S.login('علی','pass-1234');return S.me()&&S.me().id");
  const b1 = await A("return S.save('birds',{name:'پری',species:'قناری',status:'alive'})");
  check("save stamps id, u and by (the signed-in user)", !!b1.id && b1.u > 0 && b1.by === ali, JSON.stringify(b1));
  await A("await S.connect('good-key');");
  check("phone A shared its data (db.json on GitHub, no password in clear)", files.has("db.json") && !Buffer.from(files.get("db.json").b64, "base64").toString().includes("pass-1234"));
  await Bp("await S.connect('good-key');");
  check("phone B joins with the key and gets the bird, with who made it", (await Bp(`return S.get('birds','${b1.id}')`) || {}).by === ali);
  const bLogin = await Bp("const u=await S.login('علی','pass-1234');const w=await S.login('علی','wrong');return [!!u, !w]");
  check("on phone B the same name + password signs in; a wrong one does not", bLogin[0] && bLogin[1], JSON.stringify(bLogin));
  const sara = await Bp("const u=await S.addUser('سارا','pass-5678');await S.login('سارا','pass-5678');return S.me().id");
  // both phones change the same bird without syncing in between: A first, B 50 ms later → B's copy is newer and wins
  await A(`S.save('birds',{...S.get('birds','${b1.id}'),cage:'قفس A'});`); await sleep(50);
  await Bp(`S.save('birds',{...S.get('birds','${b1.id}'),cage:'قفس B'});`);
  for (let k = 0; k < 2; k++) { await A("await S.sync();"); await Bp("await S.sync();"); }
  const ca = await A(`return S.get('birds','${b1.id}')`), cb = await Bp(`return S.get('birds','${b1.id}')`);
  check("newer copy wins on both phones (قفس B, by سارا)", ca.cage === "قفس B" && cb.cage === "قفس B" && ca.by === sara && ca.u === cb.u, JSON.stringify({ A: ca.cage, B: cb.cage, by: ca.by === sara }));
  // a feeding tick on each phone at once: different records, both kept
  await A(`S.save('feeds',{plan:'p1',day:${D},slot:0,at:Date.now()});`); await Bp(`S.save('feeds',{plan:'p1',day:${D},slot:1,at:Date.now()});`);
  for (let k = 0; k < 2; k++) { await A("await S.sync();"); await Bp("await S.sync();"); }
  const fa = await A("return S.all('feeds').map(f=>f.slot+':'+(f.by===" + JSON.stringify(ali) + "?'A':'B')).sort().join()"), fb = await Bp("return S.all('feeds').length");
  check("two ticks at the same time on two phones: both kept, each with its own «by»", fa === "0:A,1:B" && fb === 2, fa);
  // a delete on A, while B still holds an older copy: after sync the bird is gone on both and the tombstone stays
  const b2 = await A("return S.save('birds',{name:'موقت'})"); for (let k = 0; k < 2; k++) { await A("await S.sync();"); await Bp("await S.sync();"); }
  await sleep(30); await A(`S.remove('birds','${b2.id}');`);
  for (let k = 0; k < 2; k++) { await A("await S.sync();"); await Bp("await S.sync();"); }
  check("delete on A: gone on A and B, the tombstone (del:true) is kept and shared", !(await A(`return S.get('birds','${b2.id}')`)) && !(await Bp(`return S.get('birds','${b2.id}')`)) && JSON.parse(Buffer.from(files.get("db.json").b64, "base64").toString()).birds[b2.id].del === true);
  // an edit on B made BEFORE the delete (older) must not bring it back
  const b3 = await A("return S.save('birds',{name:'دوم'})"); for (let k = 0; k < 2; k++) { await A("await S.sync();"); await Bp("await S.sync();"); }
  await Bp(`S.save('birds',{...S.get('birds','${b3.id}'),notes:'قدیمی‌تر'});`); await sleep(50); await A(`S.remove('birds','${b3.id}');`);
  await A("await S.sync();"); await Bp("await S.sync();"); await A("await S.sync();");
  check("an older edit on B does not bring back a bird A deleted later", !(await A(`return S.get('birds','${b3.id}')`)) && !(await Bp(`return S.get('birds','${b3.id}')`)));
  // and the other way round: an edit made AFTER the delete is newer, so it wins (newer copy wins, same rule)
  const b4 = await A("return S.save('birds',{name:'سوم'})"); for (let k = 0; k < 2; k++) { await A("await S.sync();"); await Bp("await S.sync();"); }
  await A(`S.remove('birds','${b4.id}');`); await sleep(50); await Bp(`S.save('birds',{...S.get('birds','${b4.id}'),notes:'بعد از حذف'});`);
  await A("await S.sync();"); await Bp("await S.sync();"); await A("await S.sync();");
  check("an edit made after the delete is newer and wins on both (same rule)", (await A(`return (S.get('birds','${b4.id}')||{}).notes`)) === "بعد از حذف" && (await Bp(`return (S.get('birds','${b4.id}')||{}).notes`)) === "بعد از حذف");
  // v2: a medicine made on A and a water change on B (with that medicine) reach the other phone, with who and when
  const md = await A("return S.save('meds',{n:'آنتی‌بیوتیک',form:'قطره'})"); for (let k = 0; k < 2; k++) { await A("await S.sync();"); await Bp("await S.sync();"); }
  const wa = await Bp(`return S.save('water',{cage:'قفس B',at:Date.now(),meds:[{med:'${md.id}',amount:'۲ قطره در ۱ لیتر'}]})`);
  for (let k = 0; k < 2; k++) { await Bp("await S.sync();"); await A("await S.sync();"); }
  const wA = await A(`return [S.get('meds','${md.id}')?.n, S.get('water','${wa.id}')]`);
  check("v2 sync: the medicine (from A) is on B and the water change (from B) is on A with its medicine, «by» سارا and the time",
    (await Bp(`return S.get('meds','${md.id}')?.n`)) === "آنتی‌بیوتیک" && wA[1] && wA[1].by === sara && wA[1].meds[0].med === md.id && wA[1].at > 0, JSON.stringify(wA));
  // backup and restore on a third phone keeps everything, tombstones included
  const bk = await A("return await (await S.exportAll()).text()"), C3 = await phone();
  await C3(`await S.importAll(new File([${JSON.stringify(bk)}],'b.json'));`);
  check("a backup restored on a new phone has the birds, ticks and users", (await C3("return [S.all('birds').length,S.all('feeds').length,S.all('users').length].join()")) === (await A("return [S.all('birds').length,S.all('feeds').length,S.all('users').length].join()")));
  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) { check("the sync part finished", false, e.message); }
finally { ws && ws.close(); chrome.kill(); site.close(); gh.close(); }
console.log(fails ? `\n${fails} FAIL` : "\nall ok");
process.exit(fails ? 1 : 0);
