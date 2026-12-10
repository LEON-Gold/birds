// «پرنده‌های من»: the data. Kept on each phone (IndexedDB) so the app works offline, and shared through the family's own
// small server (server/index.mjs) on the same address as the app: people sign in with a name and a password, nothing
// else. Every record carries `u` (when it last changed, ms) and `by` (who changed it). The server merges every phone's
// changes: the newer copy of each record wins, deletes stay as tombstones ({ del: true }). Photos go up as files.
// Changes made offline wait in a queue and go up at the next sync.
//
// API (for the screens, tab ۰):
//   await init()                    open the phone's database, ask the server who is signed in, start syncing
//   COLS                            ["birds","plans","feeds","health","doses","users","settings","lists","meds","water"]
//   all(col) → [rec]                live records (no tombstones)        get(col, id) → rec | null
//   save(col, rec) → rec            new (no id) or changed record; sets id, u, by (the signed-in user)
//   remove(col, id)                 tombstone
//   subscribe(fn) → unsubscribe     fn("data") after any change (here or synced), fn("status") when sync status changes
//   info() → { status: local|sync|ok|offline|error|auth, lastSync, waiting, connected (= signed in) }
//   sync()                          send and fetch now (runs by itself every 15 s and when the app comes back)
//   addPhoto(file) → photo id (shrunk JPEG)              photoUrl(id) → object URL ("" if not found)
//   exportAll() → Blob (backup file)                     importAll(file)  merge a backup in (nothing is lost)
//   users:  hasUsers() (does the server have anyone; known after init), addUser(name, pass) → user (the very first one
//           signs up and is signed in), login(name, pass) → user | null (throws { status: 429, until } when the name is
//           locked after 10 wrong passwords), logout(), me() → user | null, setPassword(id, pass), normName(name)
//   Passwords never stay on the phone; the server keeps scrypt hashes and gives the phone a one-year session.

export const COLS = ["birds", "plans", "feeds", "health", "doses", "users", "settings", "lists", "meds", "water"];
const P = "birds."; // localStorage prefix
const lsGet = k => { try { return localStorage.getItem(P + k); } catch { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(P + k) : localStorage.setItem(P + k, v); } catch {} };
const API = lsGet("api") || "api"; // the server on the same address (tests may point elsewhere)

const empty = () => Object.fromEntries(COLS.map(c => [c, {}]));
let data = empty(), pending = new Set(), pendingPhotos = new Set(), idb = null;
let rev = 0, serverHasUsers = null;
let status = "local", lastSync = "", busy = null, again = false;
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
let saveTimer = 0;
function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { kvPut("data", data); kvPut("pending", [...pending]); kvPut("pendingPhotos", [...pendingPhotos]); }, 50); }
async function persistNow() { clearTimeout(saveTimer); await kvPut("data", data); await kvPut("pending", [...pending]); await kvPut("pendingPhotos", [...pendingPhotos]); }

export async function init() {
  idb = await openDb();
  const d = await kvGet("data"); if (d) { data = empty(); for (const c of COLS) data[c] = d[c] || {}; }
  pending = new Set((await kvGet("pending")) || []); pendingPhotos = new Set((await kvGet("pendingPhotos")) || []);
  rev = (await kvGet("rev")) || 0; lastSync = lsGet("lastSync") || "";
  await askServer();
  if (token()) { status = "sync"; sync(); }
  const tick = () => { if (document.visibilityState !== "visible") return; if (token()) sync(); else askServer(); }; // signed out: keep «does anyone exist» fresh
  setInterval(tick, 15000);
  document.addEventListener("visibilitychange", tick);
  addEventListener("online", () => { if (token()) sync(); });
}

/** asks the server whether anyone exists and whether this phone's session is still good */
async function askServer() {
  try { const r = await call("GET", "state"), had = serverHasUsers; serverHasUsers = !!r.users;
    if (token() && !r.me) { lsSet("token", null); lsSet("user", null); emit("data"); } // the session ended on the server
    else if (r.me) lsSet("user", r.me.id);
    if (had !== null && had !== serverHasUsers) emit("data");
  } catch {}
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

// ---------- users: name + password, checked by the server; everyone sees and edits everything ----------
export const normName = n => String(n || "").trim().replace(/\s+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک");
const token = () => lsGet("token") || "";
const meId = () => lsGet("user") || "";
export const me = () => { const id = meId(); if (!id || !token()) return null; const u = get("users", id) || (lsGet("userName") ? { id, name: lsGet("userName") } : null); return u && !u.off ? u : null; };
export const hasUsers = () => serverHasUsers ?? all("users").length > 0;
function signedIn(r) { lsSet("token", r.token); lsSet("user", r.user.id); lsSet("userName", r.user.name); serverHasUsers = true;
  if (!data.users[r.user.id]) data.users[r.user.id] = { ...r.user, u: 0 }; // until the first sync brings the record
  emit("data"); sync(); return get("users", r.user.id) || r.user; }
export async function addUser(name, pass) {
  name = normName(name); if (!name || !String(pass || "")) throw new Error("name and password needed");
  if (!token()) { if (serverHasUsers) throw new Error("sign in first");
    try { return signedIn(await call("POST", "signup", { name, pass })); }
    catch (e) { if (e.status === 403) { serverHasUsers = true; emit("data"); throw new Error("sign in first"); } throw e; } }
  const r = await call("POST", "users", { name, pass }); data.users[r.user.id] ||= { ...r.user, u: 0 }; emit("data"); sync(); return r.user;
}
export async function login(name, pass) {
  try { return signedIn(await call("POST", "login", { name: normName(name), pass })); }
  catch (e) { if (e.status === 401) return null; throw e; }
}
export function logout() { const t = token(); if (t) call("POST", "logout").catch(() => {}); lsSet("token", null); lsSet("user", null); lsSet("userName", null); setStatus("local"); emit("data"); }
export async function setPassword(id, pass) { await call("POST", "password", { id, pass }); return get("users", id); }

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
  if (!b && token()) {
    try { const r = await fetch(`${API}/photos/${encodeURIComponent(id)}`, { headers: headers() });
      if (r.ok) { b = new Blob([await r.blob()], { type: "image/jpeg" }); await tx("photos", "readwrite", s => s.put(b, id)); } } catch {}
  }
  if (!b) return "";
  const u = URL.createObjectURL(b); photoUrls.set(id, u); return u;
}

// ---------- the server ----------
function headers(extra = {}) { return { Authorization: "Bearer " + token(), ...extra }; }
const err = (st, msg, x) => Object.assign(new Error(msg || "server " + st), { status: st }, x || {});
async function call(method, p, body) {
  let r; try { r = await fetch(`${API}/${p}`, { method, cache: "no-store", headers: headers(body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined }); }
  catch { throw err(0, "offline"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw err(r.status, j.error, j.until ? { until: j.until } : null);
  return j;
}
// the newer copy of each record wins; a record changed here and not yet sent stays unless the other copy is newer still
function merge(doc, kept) {
  let changed = false;
  for (const c of COLS) for (const [id, rr] of Object.entries(doc[c] || {})) {
    const l = data[c][id], k = c + "/" + id;
    if (!l || (rr.u || 0) > (l.u || 0) || (kept && kept.has(k))) { data[c][id] = rr; pending.delete(k); changed = true; }
  }
  if (changed) { persist(); emit("data"); }
}
let pushTimer = 0;
function soonPush() { if (!token()) return; clearTimeout(pushTimer); pushTimer = setTimeout(sync, 600); }
function setStatus(s) { status = s; emit("status"); }

export function sync() {
  if (!token()) return Promise.resolve();
  if (busy) { again = true; return busy; }
  busy = (async () => {
    setStatus("sync");
    try {
      // photos first, so a record never points at a photo the others can't fetch
      for (const id of [...pendingPhotos]) {
        const b = await tx("photos", "readonly", s => s.get(id));
        if (b) { const r = await fetch(`${API}/photos/${encodeURIComponent(id)}`, { method: "PUT", headers: headers({ "Content-Type": "image/jpeg" }), body: b }).catch(() => { throw err(0, "offline"); });
          if (!r.ok) throw err(r.status); }
        pendingPhotos.delete(id);
      }
      const sent = new Map([...pending].map(k => { const [c, id] = k.split("/"); return [k, data[c][id]]; }).filter(([, r]) => r));
      const changes = {}; for (const [k, r] of sent) { const [c, id] = k.split("/"); (changes[c] ||= {})[id] = r; }
      const r = await call("POST", "sync", { since: rev, changes });
      for (const [k, rec] of sent) { const [c, id] = k.split("/"); if (data[c][id] && data[c][id].u === rec.u) pending.delete(k); } // taken, or lost to a newer copy (merged below)
      merge(r.changes || {}, new Set(r.kept || []));
      rev = r.rev || 0; await kvPut("rev", rev);
      await persistNow();
      lastSync = new Date().toISOString(); lsSet("lastSync", lastSync);
      setStatus(pending.size || pendingPhotos.size ? "error" : "ok");
    } catch (e) {
      if (e.status === 401) { lsSet("token", null); lsSet("user", null); emit("data"); }
      setStatus(e.status === 401 || e.status === 403 ? "auth" : !e.status ? "offline" : "error");
    }
    busy = null;
    if (again) { again = false; return sync(); }
  })();
  return busy;
}
export const info = () => ({ status, lastSync, waiting: pending.size + pendingPhotos.size, connected: !!token() });

// ---------- backup ----------
const blobB64 = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(",")[1] || ""); f.readAsDataURL(b); });
export async function exportAll() {
  const photos = {}; for (const id of await tx("photos", "readonly", s => s.getAllKeys())) photos[id] = await blobB64(await tx("photos", "readonly", s => s.get(id)));
  return new Blob([JSON.stringify({ app: "birds", v: 1, at: new Date().toISOString(), data, photos })], { type: "application/json" });
}
export async function importAll(file) {
  const j = JSON.parse(await file.text()); if (j.app !== "birds" || !j.data) throw err(0, "not a birds backup");
  merge(Object.fromEntries(COLS.map(c => [c, Object.fromEntries(Object.entries(j.data[c] || {}).map(([id, r]) => [id, { ...r, u: Math.max(r.u || 0, Date.now(), ((data[c] || {})[id] || {}).u + 1 || 0) }]))])));
  for (const c of COLS) for (const id of Object.keys(j.data[c] || {})) pending.add(c + "/" + id);
  for (const [id, b64] of Object.entries(j.photos || {})) { const b = await (await fetch("data:image/jpeg;base64," + b64)).blob(); await tx("photos", "readwrite", s => s.put(b, id)); pendingPhotos.add(id); }
  await persistNow(); emit("data"); soonPush();
}
