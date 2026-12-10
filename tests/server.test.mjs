// «پرنده‌های من», the family server (server/index.mjs) on its own (tab ۲): started on a free port with a throw-away data dir,
// spoken to over plain HTTP like two phones would. First sign-up, then sign-ups only by a signed-in person; wrong password
// and the lock after 10 tries; two phones editing the same record (newer wins, tombstones stay, an older edit can't revive
// it); a photo up and back down; a restart keeps people, sessions, data and photos.
// node app/tests/server.test.mjs   (own port 8803)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(import.meta.filename), "..", ".."); // the project folder
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "birds-srv-t2-")), PORT = 8803, U = `http://127.0.0.1:${PORT}`;
let fails = 0;
const check = (n, ok, x = "") => { console.log((ok ? "ok   " : "FAIL ") + n + (x ? "  " + x : "")); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let srv;
async function start() {
  srv = spawn(process.execPath, [path.join(ROOT, "server/index.mjs")], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ok, bad) => { srv.stdout.once("data", ok); srv.once("exit", c => bad(new Error("server exited " + c))); });
}
async function stop() { const p = new Promise(r => srv.once("exit", r)); srv.kill("SIGTERM"); await p; }
const api = async (method, p, body, tok, raw) => {
  const r = await fetch(U + "/api/" + p, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), ...(body && !raw ? { "Content-Type": "application/json" } : {}), ...(raw ? { "Content-Type": "image/jpeg" } : {}) },
    body: raw ? body : body ? JSON.stringify(body) : undefined });
  const t = r.headers.get("content-type") || "", j = t.includes("json") ? await r.json().catch(() => ({})) : Buffer.from(await r.arrayBuffer());
  return { st: r.status, j };
};
const sync = (tok, since, changes = {}) => api("POST", "sync", { since, changes }, tok);

try {
  await start();
  // ---- people ----
  check("empty server: «no one yet», nobody signed in", JSON.stringify((await api("GET", "state")).j) === JSON.stringify({ users: false, me: null }));
  const s1 = await api("POST", "signup", { name: "  علي  ", pass: "pass-1234" });
  check("the first sign-up makes the person and signs them in (name tidied: ي → ی, spaces)", s1.st === 200 && !!s1.j.token && s1.j.user.name === "علی", JSON.stringify(s1.j.user));
  const ali = s1.j.user.id, tA = s1.j.token;
  check("state now: people exist, the token says who", (await api("GET", "state", null, tA)).j.me?.id === ali && (await api("GET", "state")).j.users === true);
  check("a second sign-up from outside is refused (403)", (await api("POST", "signup", { name: "غریبه", pass: "x" })).st === 403);
  check("adding a person without signing in is refused (401)", (await api("POST", "users", { name: "غریبه", pass: "x" })).st === 401);
  check("a forged token is refused (401)", (await api("POST", "users", { name: "غریبه", pass: "x" }, "f".repeat(64))).st === 401);
  const s2 = await api("POST", "users", { name: "سارا", pass: "pass-5678" }, tA);
  check("a signed-in person adds another", s2.st === 200 && s2.j.user.name === "سارا", JSON.stringify(s2.j));
  const sara = s2.j.user.id;
  check("the same name twice is refused (409); empty password refused (400)", (await api("POST", "users", { name: "سارا", pass: "z" }, tA)).st === 409 && (await api("POST", "users", { name: "نیما", pass: "" }, tA)).st === 400);
  const l2 = await api("POST", "login", { name: "سارا", pass: "pass-5678" });
  check("سارا signs in on her own phone", l2.st === 200 && l2.j.user.id === sara);
  const tB = l2.j.token;
  check("a password typed with Persian digits is the same as Latin ones", (await api("POST", "users", { name: "رضا", pass: "1234" }, tA)).st === 200 && (await api("POST", "login", { name: "رضا", pass: "۱۲۳۴" })).st === 200);
  // ---- wrong password and the lock ----
  check("wrong password → 401; unknown name → 401 (same answer)", (await api("POST", "login", { name: "سارا", pass: "nope" })).st === 401 && (await api("POST", "login", { name: "هیچکس", pass: "nope" })).st === 401);
  const codes = []; for (let i = 0; i < 9; i++) codes.push((await api("POST", "login", { name: "سارا", pass: "nope" + i })).st);
  check("tries 2–10 wrong: all 401 (10 wrong in all)", codes.every(c => c === 401), codes.join());
  const lk = await api("POST", "login", { name: "سارا", pass: "pass-5678" });
  check("after 10 wrong passwords the name is locked: even the right password gets 429 with «until» ≈ 15 min", lk.st === 429 && Math.abs(lk.j.until - Date.now() - 15 * 60e3) < 60e3, JSON.stringify(lk));
  check("the lock is only on that name: علی still signs in", (await api("POST", "login", { name: "علی", pass: "pass-1234" })).st === 200);
  check("سارا's phone that was already signed in keeps working", (await sync(tB, 0)).st === 200);
  check("no password in the clear anywhere in the data dir", ![fs.readFileSync(path.join(DATA, "db.json"), "utf8"), fs.readFileSync(path.join(DATA, "auth.json"), "utf8")].some(t => t.includes("pass-1234") || t.includes("pass-5678")));
  // ---- two phones ----
  check("sync without signing in is refused (401)", (await sync("", 0)).st === 401);
  const r1 = await sync(tA, 0, { birds: { x1: { id: "x1", name: "پری", cage: "قفس ۱", u: 1000, by: ali } } });
  check("phone A sends a bird: taken, rev goes up, nothing «kept»", r1.st === 200 && r1.j.rev > 0 && r1.j.kept.length === 0 && r1.j.changes.birds?.x1?.name === "پری", JSON.stringify(r1.j.kept));
  const revA = r1.j.rev;
  const rB0 = await sync(tB, 0); const revB = rB0.j.rev;
  check("phone B gets the bird with who made it; the server's own «s» is not sent", rB0.j.changes.birds?.x1?.by === ali && !("s" in rB0.j.changes.birds.x1));
  // same bird edited on both phones before either syncs: A at u=2000, B at u=2500 → B is newer
  const [ea, eb] = await Promise.all([sync(tA, revA, { birds: { x1: { id: "x1", name: "پری", cage: "قفس A", u: 2000, by: ali } } }),
    sync(tB, revB, { birds: { x1: { id: "x1", name: "پری", cage: "قفس B", u: 2500, by: sara } } })]);
  const both = await sync(tA, 0);
  check("same bird edited on both at once: the newer copy (B, u 2500) is what the server keeps", both.j.changes.birds.x1.cage === "قفس B" && both.j.changes.birds.x1.u === 2500, JSON.stringify(both.j.changes.birds.x1));
  const late = await sync(tA, both.j.rev, { birds: { x1: { id: "x1", name: "پری", cage: "قفس قدیمی", u: 2200, by: ali } } });
  check("an older edit is not taken: «kept» names it and the server's newer copy comes back to the phone", late.j.kept.includes("birds/x1") && late.j.changes.birds.x1.cage === "قفس B", JSON.stringify(late.j));
  // two different records at the same moment: both kept
  await Promise.all([sync(tA, 0, { feeds: { f1: { id: "f1", plan: "p1", slot: 0, u: Date.now(), by: ali } } }), sync(tB, 0, { feeds: { f2: { id: "f2", plan: "p1", slot: 1, u: Date.now(), by: sara } } })]);
  const fd = (await sync(tA, 0)).j.changes.feeds || {};
  check("two ticks sent at the same moment from two phones: both kept, each with its own «by»", fd.f1?.by === ali && fd.f2?.by === sara);
  // delete on A (u 3000); B still edits an older copy (u 2800) → the delete stays; a later edit (u 4000) wins
  await sync(tA, 0, { birds: { x1: { id: "x1", del: true, u: 3000, by: ali } } });
  const rv = await sync(tB, 0, { birds: { x1: { id: "x1", name: "پری", cage: "قفس B", notes: "قدیمی‌تر", u: 2800, by: sara } } });
  check("delete on A: the tombstone (del:true) stays; B's older edit does not bring the bird back", rv.j.changes.birds.x1.del === true && rv.j.kept.includes("birds/x1"), JSON.stringify(rv.j.changes.birds.x1));
  const rev0 = rv.j.rev, inc = await sync(tB, rev0);
  check("«since» works: asking from the last rev gives nothing new", Object.keys(inc.j.changes).length === 0 && inc.j.rev === rev0, JSON.stringify(inc.j));
  await sync(tB, rev0, { birds: { x2: { id: "x2", name: "طلا", u: 5000 } } }); await sync(tA, 0, { birds: { x2: { id: "x2", del: true, u: 5100 } } });
  await sync(tB, 0, { birds: { x2: { id: "x2", name: "طلا", notes: "بعد از حذف", u: 6000 } } });
  check("an edit made after a delete is newer and wins (same rule)", (await sync(tA, 0)).j.changes.birds.x2.notes === "بعد از حذف");
  const ud = await sync(tB, 0, { users: { [ali]: { id: ali, del: true, u: Date.now() + 1e6 } } });
  check("a phone can't delete a person through sync (kept, علی still there)", ud.j.kept.includes("users/" + ali) && !ud.j.changes.users[ali].del);
  const big = await sync(tA, 0, { birds: { ["y".repeat(80)]: { name: "x", u: 1 } } });
  check("a record id over 64 characters is ignored", !big.j.changes.birds["y".repeat(80)]);
  // ---- photos ----
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("birds-photo-" + "x".repeat(5000)), Buffer.from([0xff, 0xd9])]);
  check("photo up: PUT with a session → 200; without one → 401", (await api("PUT", "photos/phTEST1", jpg, tA, true)).st === 200 && (await api("PUT", "photos/phTEST2", jpg, "", true)).st === 401);
  const dn = await api("GET", "photos/phTEST1", null, tB);
  check("photo down on the other phone: the same bytes, as image/jpeg", dn.st === 200 && Buffer.compare(dn.j, jpg) === 0, `${dn.st} ${dn.j.length}/${jpg.length}`);
  await api("PUT", "photos/phTEST1", Buffer.from("other"), tB, true);
  check("a photo, once up, is not overwritten", Buffer.compare((await api("GET", "photos/phTEST1", null, tA)).j, jpg) === 0);
  check("unknown photo → 404; a bad id (../) → 400 or 404; no session → 401", (await api("GET", "photos/nope", null, tA)).st === 404 && [400, 404].includes((await api("GET", "photos/..%2Fdb", null, tA)).st) && (await api("GET", "photos/phTEST1")).st === 401);
  // ---- the app's files ----
  const home = await fetch(U + "/"), tst = await fetch(U + "/tests/server.test.mjs"), up = await fetch(U + "/%2e%2e/server/index.mjs");
  check("the server serves the app; tests and files outside app/ are not served", home.status === 200 && (await home.text()).includes("<") && tst.status === 404 && up.status !== 200, `${home.status} ${tst.status} ${up.status}`);
  // ---- a password change by someone else signs that person out ----
  const tR = (await api("POST", "login", { name: "رضا", pass: "1234" })).j.token;
  const rz = (await api("GET", "state", null, tR)).j.me.id;
  await api("POST", "password", { id: rz, pass: "new-pass" }, tA);
  check("علی changes رضا's password: رضا's phone is signed out, the new password works", (await sync(tR, 0)).st === 401 && (await api("POST", "login", { name: "رضا", pass: "new-pass" })).st === 200);
  // ---- restart ----
  const before = (await sync(tA, 0)).j;
  await stop(); await start();
  const after = await sync(tA, 0);
  check("after a restart the old session still works (sessions kept)", after.st === 200);
  check("after a restart: same rev and the same records (tombstone included)", after.j.rev === before.rev && JSON.stringify(after.j.changes) === JSON.stringify(before.changes) && after.j.changes.birds.x1.del === true, `${before.rev} → ${after.j.rev}`);
  check("after a restart: people, logins and the photo are still there", (await api("GET", "state")).j.users === true && (await api("POST", "login", { name: "علی", pass: "pass-1234" })).st === 200 && Buffer.compare((await api("GET", "photos/phTEST1", null, tB)).j, jpg) === 0);
  check("after a restart سارا is still locked (the lock is kept too)", (await api("POST", "login", { name: "سارا", pass: "pass-5678" })).st === 429);
  // a hard stop (no SIGTERM handler) right after a change: the change was already on disk
  await sync(tA, 0, { birds: { x3: { id: "x3", name: "سبز", u: Date.now() } } }); await sleep(300);
  { const p = new Promise(r => srv.once("exit", r)); srv.kill("SIGKILL"); await p; } await start();
  check("a hard kill 300 ms after a change: the change survives", (await sync(tA, 0)).j.changes.birds?.x3?.name === "سبز");
} catch (e) { check("the run finished", false, e.stack); }
finally { if (srv && srv.exitCode === null) await stop().catch(() => {}); fs.rmSync(DATA, { recursive: true, force: true }); }
console.log(fails ? `\n${fails} FAIL` : "\nall ok");
process.exit(fails ? 1 : 0);
