// «پرنده‌های من»: the data. Kept on each phone (IndexedDB) so the app works offline, and shared between the family's
// phones through one JSON file (db.json) in the PRIVATE GitHub repo LEON-Gold/birds-data. Every record carries `u` (when
// it last changed, ms) and `by` (who changed it): the newer copy of each record wins; deleting leaves a tombstone
// ({ del: true }). Photos are files under photos/ in the same repo. Same pattern as Vellor's store.js.
//
// Nobody in the family types a GitHub key. The owner pastes one fine-grained key once («راه‌اندازی»); after that each
// person signs in with name + password only. How: a random family key F seals the GitHub key, and each person's
// password (PBKDF2-SHA256, 250 000 rounds, own salt) seals F. All of it sits in keys.json, which must be readable
// before sign-in, so it lives in the PUBLIC app repo LEON-Gold/birds, branch `pages` (served by Pages too):
//   { v: 1, tok: { iv, ct },                                   GitHub key sealed with F
//     users: { <uid>: { name, uid, salt, iv, ct } } }          F sealed with that person's password
// Wrong password = the blob doesn't open = refused. The plain GitHub key and F are kept only in this phone's IndexedDB
// (never localStorage, never logged or shown). Because keys.json is public, passwords must be at least 8 characters
// with letters and digits (Persian digits count). A new GitHub key (the old one expired) needs only one signed-in phone:
// setup(newKey) re-seals it with F and nobody else has to do anything.
//
// The GitHub key needs Contents: read + write on BOTH LEON-Gold/birds-data and LEON-Gold/birds (keys.json).
//
// API (for the screens, tab ۰):
//   await init()                    open the phone's database, start syncing if signed in, read keys.json in the back
//   COLS                            ["birds","plans","feeds","health","doses","users","settings","lists","meds","water","subs"]
//   all(col) → [rec]                live records (no tombstones)        get(col, id) → rec | null
//   save(col, rec) → rec            new (no id) or changed record; sets id, u, by (the signed-in user)
//   remove(col, id)                 tombstone
//   subscribe(fn) → unsubscribe     fn("data") after any change (here or synced), fn("status") when sync status changes
//   info() → { status: local|sync|ok|offline|error|auth, lastSync, waiting, connected (= signed in) }
//   sync()                          send and fetch now (runs by itself every 15 s and when the app comes back)
//   addPhoto(file) → photo id (shrunk JPEG)              photoUrl(id) → object URL ("" if not found)
//   exportAll() → Blob (backup file)                     importAll(file)  merge a backup in (nothing is lost)
//   setup: needsSetup() → true when keys.json has nobody yet (show «راه‌اندازی» instead of sign-in)
//          setup(key, name, pass) → user    first time: checks the key on both repos, makes the family key, the
//                                           owner's blob and user record, signs him in and sends this phone's data.
//          setup(key) while signed in → true   swaps in a new GitHub key for everyone (old one expired / revoked).
//   users: hasUsers() (= !needsSetup()), names() → [name] from keys.json (for the sign-in chips on a new phone),
//          login(name, pass) → user | null (null = wrong name or password),
//          addUser(name, pass) → user        signed-in only; makes the person's record and blob
//          setPassword(id, pass)             signed-in only; re-seals that person's blob with the new password
//          removeUser(id)                    signed-in only; marks the record off and drops the blob (they can't sign in
//                                           on a new phone; a phone already signed in keeps working until the
//                                           GitHub key is replaced with setup(newKey))
//          logout() (forgets the key on this phone), me() → user | null, normName(name), passOk(pass) → bool
//   reminders (web push; sent by data-actions/notify.mjs in birds-data every 15 min; iPhone: only from the home-screen app):
//          reminders() → { supported, homeScreen, permission: "default"|"granted"|"denied", on (this phone gets them),
//                          person (this person hasn't turned them off) }
//          await setReminders(true|false)   on: asks permission (call it straight from the tap), subscribes this phone,
//                                           saves it in `subs` { id, user, endpoint, keys, ua, at } and
//                                           settings "remind:<user>" { on: true }; off: unsubscribes this phone, removes
//                                           its `subs` record, settings "remind:<user>" { on: false } (all their phones)
//          remindTimes() → { doses: { 1: ["08:00"], 2: ["08:00","20:00"], … }, water: "20:00" }  (defaults filled in)
//          saveRemindTimes({ doses, water })   family-wide: dose times by «times a day», tonight's water time ("HH:MM")
//          logout() also takes this phone's subscription away.
//   Face ID / Touch ID (WebAuthn passkey on this phone, platform authenticator, userVerification "required"):
//          await bioSupported() → bool        this phone has Face ID / Touch ID / a screen lock for passkeys
//          bio() → { on (for the signed-in person), mode: "prf" | "gate" | null, people: [{ uid, name, mode }] (set up on
//                    this phone), canLogin: [{ uid, name }] (can sign in with no password: "prf" ones), lockAfter (min) }
//          await enableBio() → "prf" | "gate"  signed-in only; makes the passkey (one Face ID prompt, two on some iPhones)
//            "prf":  the passkey's PRF secret seals the family key + GitHub key on this phone, so bioLogin() signs in with
//                    no password, even after logout. Real protection: without the face/finger nothing opens.
//            "gate": no PRF (older iOS / browser): the keys stay in IndexedDB as before and Face ID only unlocks the
//                    app (lock screen). After logout the password is needed again.
//          await bioLogin() → user | null     the Face ID prompt; null = cancelled, failed or that person was removed
//          await disableBio(uid = me)         forget this phone's passkey record for that person
//          lock() · needsUnlock() → bool · await unlock() → bool    the app lock: on with bio, the app is locked when
//            it opens and after lockAfter minutes in the background (setLockAfter(min), this phone; default 5, 0 = only
//            on open). subscribe fn gets "lock" when it locks. The lock is a screen in front: the data stays readable
//            inside the phone's own storage.
//          A password change keeps bio working; removing the person kills it (record off / not in keys.json).
//   Errors are Error objects with .code and a Persian .message:
//     setup (nobody yet: use setup) · weak (password rule) · taken (name exists) · exists (already set up) · signin (needs a signed-in phone)
//     nobio (no Face ID / Touch ID / passkeys here) · denied (notifications blocked) · nopush (this browser can't; on iPhone add to home screen first) ·
//     data (key can't read/write birds-data) · keys (key can't write keys.json in LEON-Gold/birds) · offline

const CFG = { owner: "LEON-Gold", repo: "birds-data", branch: "main", file: "db.json" };
const KEYS = { owner: "LEON-Gold", repo: "birds", branch: "pages", file: "keys.json" };
const ROUNDS = 250000;
export const COLS = ["birds", "plans", "feeds", "health", "doses", "users", "settings", "lists", "meds", "water", "subs"];
const P = "birds."; // localStorage prefix (nothing secret is kept there)
const lsGet = k => { try { return localStorage.getItem(P + k); } catch { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(P + k) : localStorage.setItem(P + k, v); } catch {} };
// tests point these at a stand-in for GitHub
const API = lsGet("testApi") || `https://api.github.com/repos/${CFG.owner}/${CFG.repo}`;
const KAPI = lsGet("testKeysApi") || `https://api.github.com/repos/${KEYS.owner}/${KEYS.repo}`;
const KPAGE = lsGet("testKeysPage") || KEYS.file; // the copy Pages serves next to index.html (up to ~10 min old)

const empty = () => Object.fromEntries(COLS.map(c => [c, {}]));
let data = empty(), pending = new Set(), pendingPhotos = new Set(), idb = null;
let remote = { sha: null, etag: null };
let status = "local", lastSync = "", busy = null, again = false;
let tok = "", fam = null, keysDoc = null; // the GitHub key and the family key: memory + IndexedDB only
const subs = new Set(), photoUrls = new Map();

// ---------- IndexedDB ----------
function openDb() {
  return new Promise((ok, bad) => {
    const r = indexedDB.open("birds", 1);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ["kv", "photos"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
  });
}
const tx = (store, mode, fn) => new Promise((ok, bad) => { const t = idb.transaction(store, mode), s = t.objectStore(store), r = fn(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => bad(t.error); });
const kvGet = k => tx("kv", "readonly", s => s.get(k));
const kvPut = (k, v) => tx("kv", "readwrite", s => s.put(v, k));
const kvDel = k => tx("kv", "readwrite", s => s.delete(k));
let saveTimer = 0;
function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { kvPut("data", data); kvPut("pending", [...pending]); kvPut("pendingPhotos", [...pendingPhotos]); }, 50); }
async function persistNow() { clearTimeout(saveTimer); await kvPut("data", data); await kvPut("pending", [...pending]); await kvPut("pendingPhotos", [...pendingPhotos]); }

export async function init() {
  idb = await openDb();
  const d = await kvGet("data"); if (d) { data = empty(); for (const c of COLS) data[c] = d[c] || {}; }
  pending = new Set((await kvGet("pending")) || []); pendingPhotos = new Set((await kvGet("pendingPhotos")) || []);
  tok = (await kvGet("tok")) || ""; fam = (await kvGet("fam")) || null;
  if (!tok) lsSet("user", null);
  bioDoc = (await kvGet("bio")) || { users: {} };
  if (tok && bioDoc.users[meId()]) locked = true; // asks for Face ID when the app opens
  for (const k of ["key", "token", "userName", "api"]) lsSet(k, null); // older versions kept a key / server session here
  lastSync = lsGet("lastSync") || "";
  if (tok) { status = "sync"; sync(); }
  const first = readKeys(false).then(k => { keysDoc = k; emit("data"); }, () => {});
  if (!tok) await Promise.race([first, new Promise(r => setTimeout(r, 4000))]); // a new phone: know «set up or sign in» before the first screen
  const tick = () => { if (document.visibilityState !== "visible") return; if (tok) sync(); else readKeys(false).then(k => { const was = keysCount(); keysDoc = k; if (keysCount() !== was) emit("data"); }, () => {}); };
  if (tok) checkSub();
  setInterval(() => { if (tok && document.visibilityState === "visible") sync(); }, 15000);
  document.addEventListener("visibilitychange", tick);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") hiddenAt = Date.now();
    else if (hiddenAt && tok && bioDoc.users[meId()] && lockAfter() > 0 && Date.now() - hiddenAt >= lockAfter() * 60000) lock(); });
  addEventListener("online", () => { if (tok) sync(); });
}

// ---------- records ----------
const emit = what => subs.forEach(f => f(what));
export const subscribe = f => (subs.add(f), () => subs.delete(f));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const get = (col, id) => { const r = data[col][id]; return r && !r.del ? r : null; };
export const all = col => Object.values(data[col]).filter(r => !r.del);
export const count = () => COLS.reduce((n, c) => n + all(c).length, 0);
export function save(col, rec) {
  const r = { ...rec, id: rec.id || newId(), u: Math.max(Date.now(), ((data[col][rec.id] || {}).u || 0) + 1), by: meId() || rec.by || "" };
  data[col][r.id] = r; pending.add(col + "/" + r.id); persist(); emit("data"); soonPush(); return r;
}
export function remove(col, id) { const r = data[col][id]; if (!r || r.del) return; save(col, { id, del: true }); }

// ---------- sealing ----------
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = u => { u = new Uint8Array(u); let o = ""; for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(o); };
const unb64 = s => { const t = atob(String(s).replace(/\s/g, "")), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
// Persian/Arabic digits → 0-9, so a password typed on either keyboard opens the same blob
const normPass = p => String(p ?? "").normalize("NFC").replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660);
export const passOk = p => { p = normPass(p); return [...p].length >= 8 && /\p{L}/u.test(p) && /\d/.test(p); };
async function passKey(pass, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(normPass(pass)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const famKey = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
async function seal(key, bytes, aad) { const iv = rnd(12); return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, bytes)) }; }
async function open(key, box, aad) { return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv), additionalData: enc.encode(aad) }, key, unb64(box.ct))); }
async function userBlob(uid, name, pass, famRaw) { const salt = rnd(16); return { name, uid, salt: b64(salt), ...(await seal(await passKey(pass, salt), famRaw, "u:" + uid)) }; }
const sealTok = async (famRaw, t) => seal(await famKey(famRaw), enc.encode(t), "tok");
const openTok = async (famRaw, box) => dec.decode(await open(await famKey(famRaw), box, "tok"));

// ---------- keys.json ----------
const emptyKeys = () => ({ v: 1, tok: null, users: {} });
const keysCount = () => keysDoc ? Object.keys(keysDoc.users || {}).length : -1;
/** fresh copy through the GitHub API (no key needed, the repo is public); the Pages copy if the API refuses (rate limit) */
async function readKeys(fresh = true) {
  const tries = [() => fetch(`${KAPI}/contents/${KEYS.file}?ref=${KEYS.branch}`, { headers: { Accept: "application/vnd.github.raw" }, cache: "no-store" }),
                 () => fetch(KPAGE, { cache: "no-store" })];
  if (!fresh) tries.reverse(); // only «is anyone there?»: the cheap Pages copy first
  let lastErr = fail("offline");
  for (const t of tries) {
    try { const r = await t(); if (r.status === 404) { lastErr = null; continue; } if (!r.ok) { lastErr = err(r.status); continue; }
      const j = await r.json(); if (j && j.users) return j; } catch { lastErr = fail("offline"); }
  }
  if (lastErr) throw lastErr;
  return emptyKeys();
}
/** read with the key (to get the sha), change, write back; retries when another phone wrote in between */
async function writeKeys(change, message, key = tok) {
  const h = { Accept: "application/vnd.github+json", Authorization: "Bearer " + key };
  for (let i = 0; i < 5; i++) {
    const r = await fetch(`${KAPI}/contents/${KEYS.file}?ref=${KEYS.branch}`, { headers: h, cache: "no-store" }).catch(() => { throw err(0, "offline"); });
    let doc = emptyKeys(), sha = null;
    if (r.ok) { const j = await r.json(); sha = j.sha; doc = JSON.parse(dec.decode(unb64(j.content || ""))); }
    else if (r.status !== 404) throw fail("keys", r.status);
    const next = await change(doc); if (!next) return doc;
    const w = await fetch(`${KAPI}/contents/${KEYS.file}`, { method: "PUT", headers: { ...h, "Content-Type": "application/json" },
      body: JSON.stringify({ message, content: b64(enc.encode(JSON.stringify(next, null, 1) + "\n")), branch: KEYS.branch, ...(sha ? { sha } : {}) }) }).catch(() => { throw err(0, "offline"); });
    if (w.ok) { keysDoc = next; return next; }
    if (w.status !== 409 && w.status !== 422) throw fail("keys", w.status);
  }
  throw fail("keys", 409);
}

// ---------- users: name + password; everyone sees and edits everything ----------
export const normName = n => String(n || "").trim().replace(/\s+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک");
const meId = () => (tok && lsGet("user")) || "";
export const me = () => { const u = meId() && get("users", meId()); return u && !u.off ? u : null; };
export const needsSetup = () => keysDoc ? keysCount() === 0 : all("users").length === 0;
export const hasUsers = () => !needsSetup();
export const names = () => Object.values((keysDoc || {}).users || {}).map(b => b.name).sort((a, b) => a.localeCompare(b, "fa"));
const MSG = { nobio: "این گوشی Face ID / Touch ID برای این برنامه ندارد", denied: "اعلان‌ها برای این برنامه بسته است؛ از تنظیمات گوشی باز کنید", nopush: "این مرورگر اعلان ندارد؛ در آیفون اول «افزودن به صفحهٔ اصلی» و از همان‌جا باز کنید", name: "نام را بنویسید", setup: "اول راه‌اندازی را انجام دهید", weak: "رمز دست‌کم ۸ نویسه، هم حرف و هم عدد", taken: "این نام هست", exists: "راه‌اندازی قبلاً انجام شده؛ وارد شوید",
  signin: "اول وارد شوید", data: "این کلید به birds-data دسترسی خواندن و نوشتن ندارد", keys: "این کلید به LEON-Gold/birds دسترسی نوشتن ندارد", offline: "به اینترنت وصل نشد" };
const fail = (code, st) => Object.assign(new Error(MSG[code] || code), { code, status: st ?? 0 });
const nameTaken = (doc, name, but) => Object.values(doc.users || {}).some(b => b.uid !== but && normName(b.name) === normName(name)) || all("users").some(u => u.id !== but && !u.off && normName(u.name) === normName(name));

async function keep(t, f, uid) { tok = t; fam = f; await kvPut("tok", t); await kvPut("fam", f); lsSet("user", uid); remote = { sha: null, etag: null }; }

/** first setup (owner, once), or a new GitHub key while signed in */
export async function setup(key, name, pass) {
  key = String(key || "").trim(); if (!key) throw fail("data", 0);
  if (tok && fam) { // swap the key: check it, re-seal with the family key, keep it
    await checkKey(key);
    await writeKeys(async doc => ({ ...doc, tok: await sealTok(fam, key) }), "new key", key);
    tok = key; await kvPut("tok", key); remote = { sha: null, etag: null }; await sync(); return true;
  }
  name = normName(name); if (!name) throw fail("name"); if (!passOk(pass)) throw fail("weak");
  await checkKey(key);
  const famRaw = rnd(32), uid = newId();
  await writeKeys(async doc => { if (Object.keys(doc.users || {}).length) throw fail("exists");
    return { v: 1, tok: await sealTok(famRaw, key), users: { [uid]: await userBlob(uid, name, pass, famRaw) } }; }, "setup", key);
  await keep(key, famRaw, uid);
  const u = save("users", { id: uid, name });
  for (const c of COLS) for (const id of Object.keys(data[c])) pending.add(c + "/" + id); // this phone's data goes up
  for (const id of await tx("photos", "readonly", s => s.getAllKeys())) pendingPhotos.add(id);
  emit("data"); await sync(); return get("users", uid) || u;
}
async function checkKey(key) {
  const h = { Accept: "application/vnd.github+json", Authorization: "Bearer " + key };
  const a = await fetch(API, { headers: h, cache: "no-store" }).catch(() => { throw fail("offline"); });
  if (!a.ok) throw fail("data", a.status);
  const k = await fetch(KAPI, { headers: h, cache: "no-store" }).catch(() => { throw fail("offline"); });
  if (!k.ok) throw fail("keys", k.status);
}

export async function login(name, pass) {
  const doc = await readKeys(true); keysDoc = doc;
  const b = Object.values(doc.users || {}).find(x => normName(x.name) === normName(name));
  if (!b || !doc.tok) return null;
  let famRaw, t;
  try { famRaw = await open(await passKey(pass, unb64(b.salt)), b, "u:" + b.uid); t = await openTok(famRaw, doc.tok); }
  catch { return null; } // wrong password: the blob doesn't open
  await keep(t, famRaw, b.uid);
  if (!data.users[b.uid]) data.users[b.uid] = { id: b.uid, name: b.name, u: 0 }; // until the first sync brings the record
  emit("data"); sync(); return get("users", b.uid);
}
export async function addUser(name, pass) {
  if (!tok || !fam) throw fail(needsSetup() ? "setup" : "signin");
  name = normName(name); if (!name) throw fail("name"); if (!passOk(pass)) throw fail("weak");
  const uid = newId();
  await writeKeys(async doc => { if (nameTaken(doc, name)) throw fail("taken"); return { ...doc, users: { ...doc.users, [uid]: await userBlob(uid, name, pass, fam) } }; }, "add " + uid);
  const u = save("users", { id: uid, name }); return u;
}
export async function setPassword(id, pass) {
  if (!tok || !fam) throw fail("signin"); if (!passOk(pass)) throw fail("weak");
  const u = get("users", id); if (!u) return null;
  await writeKeys(async doc => ({ ...doc, users: { ...doc.users, [id]: await userBlob(id, normName(u.name), pass, fam) } }), "password " + id);
  return u;
}
export async function removeUser(id) {
  if (!tok || !fam) throw fail("signin");
  await writeKeys(doc => { if (!doc.users[id]) return null; const users = { ...doc.users }; delete users[id]; return { ...doc, users }; }, "remove " + id);
  const u = get("users", id); if (u) save("users", { ...u, off: true });
  if (bioDoc.users[id]) await disableBio(id);
}
export async function logout() {
  const was = meId(); if (was && bioDoc.users[was] && bioDoc.users[was].mode === "gate") await disableBio(was); // "gate" can't sign in without the stored key
  locked = false;
  if (tok) { await dropSub().catch(() => {}); await Promise.race([sync(), new Promise(r => setTimeout(r, 5000))]); } // the removal goes up before the key is forgotten
  tok = ""; fam = null; lsSet("user", null); await kvDel("tok"); await kvDel("fam"); setStatus("local"); emit("data"); }

// ---------- Face ID / Touch ID (WebAuthn) ----------
let bioDoc = { users: {} }, locked = false, hiddenAt = 0;
const b64u = u => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => unb64(String(s).replace(/-/g, "+").replace(/_/g, "/"));
export const lockAfter = () => { const v = lsGet("lockAfter"); return v == null ? 5 : Math.max(0, +v || 0); };
export const setLockAfter = min => lsSet("lockAfter", String(Math.max(0, Math.round(+min || 0))));
export async function bioSupported() {
  try { return typeof PublicKeyCredential !== "undefined" && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}
export function bio() {
  const P = Object.entries(bioDoc.users).map(([uid, x]) => ({ uid, name: x.name, mode: x.mode })), mine = bioDoc.users[meId()];
  return { on: !!(tok && mine), mode: tok && mine ? mine.mode : null, people: P, canLogin: P.filter(x => x.mode === "prf").map(({ uid, name }) => ({ uid, name })), lockAfter: lockAfter() };
}
const saveBio = () => kvPut("bio", bioDoc);
/** the PRF secret → an AES key (HKDF), bound to this person */
async function prfKey(out, uid) { const k = await crypto.subtle.importKey("raw", out, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode("birds-bio"), info: enc.encode("u:" + uid) }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]); }
const bioSalt = () => { if (!bioDoc.salt) bioDoc.salt = b64(rnd(32)); return unb64(bioDoc.salt); };
async function assert(creds) { // one Face ID prompt; → { id (b64u), prf (bytes | null) } or null when cancelled / failed
  try { const a = await navigator.credentials.get({ publicKey: { challenge: rnd(32), rpId: location.hostname, userVerification: "required", timeout: 60000,
      allowCredentials: creds.map(id => ({ type: "public-key", id: unb64u(id), transports: ["internal", "hybrid"] })), extensions: { prf: { eval: { first: bioSalt() } } } } });
    if (!a || !a.response || !a.response.authenticatorData) return null;
    if (!(new Uint8Array(a.response.authenticatorData)[32] & 4)) return null; // UV flag: the face / finger was checked
    const r = (a.getClientExtensionResults().prf || {}).results; return { id: b64u(a.rawId), prf: r && r.first ? new Uint8Array(r.first) : null };
  } catch { return null; }
}
export async function enableBio() {
  if (!tok || !fam) throw fail("signin");
  if (!(await bioSupported())) throw fail("nobio");
  const uid = meId(), name = (me() || {}).name || "", salt = bioSalt();
  let c; try { c = await navigator.credentials.create({ publicKey: { rp: { name: "پرنده‌های من", id: location.hostname }, user: { id: enc.encode(uid), name, displayName: name },
    challenge: rnd(32), pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], timeout: 60000, attestation: "none",
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
    extensions: { prf: { eval: { first: salt } } } } }); } catch { return null; }
  if (!c) return null;
  const id = b64u(c.rawId), px = c.getClientExtensionResults().prf || {};
  let out = px.results && px.results.first ? new Uint8Array(px.results.first) : null;
  if (!out && px.enabled) { const a = await assert([id]); out = a && a.id === id ? a.prf : null; } // iPhone: PRF only on get()
  const rec = { mode: out ? "prf" : "gate", cred: id, name, at: Date.now() };
  if (out) rec.box = await seal(await prfKey(out, uid), enc.encode(JSON.stringify({ fam: b64(fam), tok })), "bio:" + uid);
  bioDoc.users[uid] = rec; await saveBio(); locked = false; emit("data"); return rec.mode;
}
export async function disableBio(uid = meId()) { if (!bioDoc.users[uid]) return; delete bioDoc.users[uid]; await saveBio(); if (uid === meId()) locked = false; emit("data"); }
/** removed people lose bio: their record is off (synced) */
async function bioPrune() { let any = false; for (const uid of Object.keys(bioDoc.users)) { const u = data.users[uid]; if (u && (u.off || u.del)) { delete bioDoc.users[uid]; any = true; } } if (any) { await saveBio(); emit("data"); } }
export async function bioLogin() {
  await bioPrune();
  const P = Object.entries(bioDoc.users).filter(([, x]) => x.mode === "prf"); if (!P.length) return null;
  const a = await assert(P.map(([, x]) => x.cred)); if (!a || !a.prf) return null;
  const hit = P.find(([, x]) => x.cred === a.id); if (!hit) return null;
  const [uid, x] = hit;
  let inner; try { inner = JSON.parse(dec.decode(await open(await prfKey(a.prf, uid), x.box, "bio:" + uid))); } catch { return null; }
  const famRaw = unb64(inner.fam); let t = inner.tok;
  try { const doc = await readKeys(true); keysDoc = doc; // online: is the person still there, and is there a newer GitHub key?
    if (!doc.users || !doc.users[uid]) return null;
    if (doc.tok) { const t2 = await openTok(famRaw, doc.tok).catch(() => ""); if (t2 && t2 !== t) { t = t2; x.box = await seal(await prfKey(a.prf, uid), enc.encode(JSON.stringify({ fam: inner.fam, tok: t })), "bio:" + uid); await saveBio(); } }
  } catch {} // offline: the sealed copy is enough to open the app
  await keep(t, famRaw, uid); locked = false;
  if (!data.users[uid]) data.users[uid] = { id: uid, name: x.name, u: 0 };
  emit("data"); sync(); return get("users", uid);
}
export function lock() { if (tok && bioDoc.users[meId()]) { locked = true; emit("lock"); } }
export const needsUnlock = () => !!(locked && tok && bioDoc.users[meId()]);
export async function unlock() {
  const x = bioDoc.users[meId()]; if (!x) { locked = false; return true; }
  const a = await assert([x.cred]); if (!a || a.id !== x.cred) return false;
  if (x.mode === "prf") { try { await open(await prfKey(a.prf, meId()), x.box, "bio:" + meId()); } catch { return false; } }
  locked = false; emit("data"); return true;
}

// ---------- reminders (web push) ----------
export const VAPID_PUBLIC = "BMVdKAbvubegqYt8yLT22Q45RtdiKslmE9sbpqAQAlLEvPKGGGNSHHAFcMagENtq5Q8CH_qSwrHg1WTn5oSvTvk"; // private half: Actions secret in birds-data
const REMIND = { doses: { 1: ["08:00"], 2: ["08:00", "20:00"], 3: ["08:00", "14:00", "20:00"], 4: ["08:00", "12:00", "16:00", "20:00"] }, water: "20:00" }; // = notify.mjs
const canPush = () => typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof PushManager !== "undefined" && typeof Notification !== "undefined";
const homeScreen = () => !!(navigator.standalone || (typeof matchMedia !== "undefined" && matchMedia("(display-mode: standalone)").matches));
const subId = async endpoint => "s" + hex(await crypto.subtle.digest("SHA-256", enc.encode(endpoint))).slice(0, 16);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const pushReg = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, bad) => setTimeout(() => bad(fail("nopush")), 8000))]);
export function reminders() {
  const id = lsGet("pushSub"), s = id && get("subs", id), p = get("settings", "remind:" + meId());
  return { supported: canPush(), homeScreen: homeScreen(), permission: canPush() ? Notification.permission : "denied",
    on: !!(s && s.user === meId() && canPush() && Notification.permission === "granted" && (!p || p.on !== false)), person: !p || p.on !== false };
}
export async function setReminders(on) {
  if (!tok) throw fail("signin");
  if (!on) { await dropSub(); save("settings", { ...(get("settings", "remind:" + meId()) || {}), id: "remind:" + meId(), on: false }); return reminders(); }
  if (!canPush()) throw fail("nopush");
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission(); // first, while the tap still counts (iPhone)
  if (perm !== "granted") throw fail("denied");
  const reg = await pushReg();
  const ps = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(VAPID_PUBLIC.replace(/-/g, "+").replace(/_/g, "/")) });
  await keepSub(ps);
  save("settings", { ...(get("settings", "remind:" + meId()) || {}), id: "remind:" + meId(), on: true }); return reminders();
}
async function keepSub(ps) {
  const j = ps.toJSON(), id = await subId(j.endpoint), old = lsGet("pushSub");
  if (old && old !== id && get("subs", old)) remove("subs", old);
  const cur = get("subs", id);
  if (!cur || cur.user !== meId() || cur.keys?.p256dh !== j.keys.p256dh) save("subs", { id, user: meId(), endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, ua: navigator.userAgent.slice(0, 160), at: Date.now() });
  lsSet("pushSub", id);
}
async function dropSub() {
  const id = lsGet("pushSub"); lsSet("pushSub", null); if (id) remove("subs", id);
  if (canPush()) { const reg = await pushReg().catch(() => null), ps = reg && await reg.pushManager.getSubscription(); if (ps) await ps.unsubscribe().catch(() => {}); }
}
/** the browser may renew a subscription by itself: keep `subs` in step (and drop ours if permission was taken back) */
async function checkSub() {
  if (!lsGet("pushSub") || !canPush()) return;
  try { const reg = await pushReg(), ps = await reg.pushManager.getSubscription();
    if (!ps || Notification.permission !== "granted") { remove("subs", lsGet("pushSub")); lsSet("pushSub", null); } else await keepSub(ps); } catch {}
}
export function remindTimes() { const r = get("settings", "remind") || {}; return { doses: { ...REMIND.doses, ...(r.doses || {}) }, water: r.water || REMIND.water }; }
export function saveRemindTimes({ doses, water } = {}) { const r = get("settings", "remind") || { id: "remind" }; return save("settings", { ...r, id: "remind", ...(doses ? { doses } : {}), ...(water ? { water } : {}) }); }

// ---------- photos ----------
export async function shrink(file, max = 1600) {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
}
export async function addPhoto(file) {
  const blob = await shrink(file), id = "ph" + newId();
  await tx("photos", "readwrite", s => s.put(blob, id)); pendingPhotos.add(id); persist(); soonPush(); return id;
}
export async function photoUrl(id) {
  if (!id) return "";
  if (photoUrls.has(id)) return photoUrls.get(id);
  let b = await tx("photos", "readonly", s => s.get(id));
  if (!b && tok) {
    try { const r = await fetch(`${API}/contents/photos/${id}.jpg?ref=${CFG.branch}`, { headers: headers({ Accept: "application/vnd.github.raw" }) });
      if (r.ok) { b = new Blob([await r.blob()], { type: "image/jpeg" }); await tx("photos", "readwrite", s => s.put(b, id)); } } catch {}
  }
  if (!b) return "";
  const u = URL.createObjectURL(b); photoUrls.set(id, u); return u;
}

// ---------- GitHub ----------
function headers(extra = {}) { return { Accept: "application/vnd.github+json", Authorization: "Bearer " + tok, ...extra }; }
const err = (st, msg) => Object.assign(new Error(msg || "github " + st), { status: st });
const toB64 = str => b64(enc.encode(str));
const fromB64 = s => dec.decode(unb64(s));
const blobB64 = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(",")[1] || ""); f.readAsDataURL(b); });

async function fetchRemote(force) {
  const r = await fetch(`${API}/contents/${CFG.file}?ref=${CFG.branch}`, { headers: headers(remote.etag && !force ? { "If-None-Match": remote.etag } : {}), cache: "no-store" });
  if (r.status === 304) return null;
  if (r.status === 404) { remote = { sha: null, etag: null }; return empty(); }
  if (!r.ok) throw err(r.status);
  const j = await r.json(); let c = j.content;
  if (!c || j.encoding === "none") { const b = await fetch(`${API}/git/blobs/${j.sha}`, { headers: headers(), cache: "no-store" }); if (!b.ok) throw err(b.status); c = (await b.json()).content; }
  remote = { sha: j.sha, etag: r.headers.get("ETag") };
  return JSON.parse(fromB64(c));
}
// the newer copy of each record wins; a record changed here and not yet sent stays unless the other copy is newer still
function merge(doc) {
  let changed = false;
  for (const c of COLS) for (const [id, rr] of Object.entries(doc[c] || {})) {
    const l = data[c][id];
    if (!l || (rr.u || 0) > (l.u || 0)) { data[c][id] = rr; pending.delete(c + "/" + id); changed = true; }
  }
  if (changed) { persist(); emit("data"); }
}
async function putFile(path, content, message, sha) {
  const r = await fetch(`${API}/contents/${path}`, { method: "PUT", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify({ message, content, branch: CFG.branch, ...(sha ? { sha } : {}) }) });
  if (r.status === 409 || r.status === 422) return null;
  if (!r.ok) throw err(r.status);
  return r.json();
}
/** the key was refused: another phone may have put in a new one (setup(newKey)); take it from keys.json if so */
async function renewTok() {
  if (!fam) return false;
  try { const doc = await readKeys(true); if (!doc.tok) return false; const t = await openTok(fam, doc.tok);
    if (t && t !== tok) { tok = t; await kvPut("tok", t); return true; } } catch {}
  return false;
}
let pushTimer = 0;
function soonPush() { if (!tok) return; clearTimeout(pushTimer); pushTimer = setTimeout(sync, 600); }
function setStatus(s) { status = s; emit("status"); }

export function sync() {
  if (!tok) return Promise.resolve();
  if (busy) { again = true; return busy; }
  busy = (async () => {
    setStatus("sync");
    for (let round = 0; round < 2; round++) try {
      // photos first, so a record never points at a photo the others can't fetch
      for (const id of [...pendingPhotos]) {
        const b = await tx("photos", "readonly", s => s.get(id));
        if (b) await putFile(`photos/${id}.jpg`, await blobB64(b), "photo", null); // 422 = already there
        pendingPhotos.delete(id);
      }
      const doc = await fetchRemote(false); if (doc) merge(doc);
      for (let i = 0; pending.size && i < 6; i++) {
        if (i) { const d2 = await fetchRemote(true); if (d2) merge(d2); }
        const sent = new Map([...pending].map(k => { const [c, id] = k.split("/"); return [k, data[c][id] && data[c][id].u]; }));
        const r = await putFile(CFG.file, toB64(JSON.stringify({ v: 1, at: new Date().toISOString(), ...data })), `${sent.size} change(s)`, remote.sha);
        if (r) { remote = { sha: r.content.sha, etag: null }; for (const [k, u] of sent) { const [c, id] = k.split("/"); if (data[c][id] && data[c][id].u === u) pending.delete(k); } }
      }
      await persistNow();
      lastSync = new Date().toISOString(); lsSet("lastSync", lastSync);
      setStatus(pending.size ? "error" : "ok"); bioPrune();
      break;
    } catch (e) {
      if ((e.status === 401 || e.status === 403) && round === 0 && await renewTok()) continue;
      setStatus(e.status === 401 || e.status === 403 ? "auth" : navigator.onLine === false || !e.status ? "offline" : "error");
      break;
    }
    busy = null;
    if (again) { again = false; return sync(); }
  })();
  return busy;
}
export const info = () => ({ status, lastSync, waiting: pending.size + pendingPhotos.size, connected: !!tok });

// ---------- backup ----------
export async function exportAll() {
  const photos = {}; for (const id of await tx("photos", "readonly", s => s.getAllKeys())) photos[id] = await blobB64(await tx("photos", "readonly", s => s.get(id)));
  return new Blob([JSON.stringify({ app: "birds", v: 1, at: new Date().toISOString(), data, photos })], { type: "application/json" });
}
export async function importAll(file) {
  const j = JSON.parse(await file.text()); if (j.app !== "birds" || !j.data) throw err(0, "not a birds backup");
  merge(Object.fromEntries(COLS.map(c => [c, Object.fromEntries(Object.entries(j.data[c] || {}).map(([id, r]) => [id, { ...r, u: Math.max(r.u || 0, Date.now(), ((data[c] || {})[id] || {}).u + 1 || 0) }]))])));
  for (const c of COLS) for (const id of Object.keys(j.data[c] || {})) pending.add(c + "/" + id);
  for (const [id, s64] of Object.entries(j.photos || {})) { const b = await (await fetch("data:image/jpeg;base64," + s64)).blob(); await tx("photos", "readwrite", s => s.put(b, id)); pendingPhotos.add(id); }
  await persistNow(); emit("data"); soonPush();
}
