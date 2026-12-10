// «پرنده‌های من»: the data. Kept on each device (IndexedDB) so the app works offline, and shared between the family's
// phones through one JSON file in a PRIVATE GitHub repo (CFG below; the repo is not made yet). Each device holds a GitHub
// key of its own. Every record carries `u` (when it last changed, ms) and `by` (who changed it): when two phones change
// things at the same time, the newer copy of each record wins. Deleting leaves a tombstone ({ del: true }). Photos are
// separate files under photos/ in the same repo. Same pattern as Vellor's store.js.
//
// API (for the screens, tab ۰):
//   await init()                    open the device database, start syncing if a key is set
//   COLS                            ["birds","plans","feeds","health","doses","users","settings","lists","meds","water"]
//   all(col) → [rec]                live records (no tombstones)        get(col, id) → rec | null
//   save(col, rec) → rec            new (no id) or changed record; sets id, u, by (the signed-in user)
//   remove(col, id)                 tombstone
//   subscribe(fn) → unsubscribe     fn("data") after any change (here or synced), fn("status") when sync status changes
//   info() → { status: local|sync|ok|offline|error|auth, lastSync, waiting, connected }
//   sync(), connect(key), disconnect(), joinLink()        GitHub sharing (joinLink: "#join=<key>" for a new phone)
//   addPhoto(file) → photo id (shrunk JPEG)              photoUrl(id) → object URL ("" if not found)
//   exportAll() → Blob (backup file)                     importAll(file)  merge a backup in (nothing is lost)
//   users:  hasUsers(), addUser(name, pass) → user, login(name, pass) → user | null, logout(), me() → user | null,
//           setPassword(id, pass), normName(name)
//   Passwords are kept only as PBKDF2 hashes (salt per user); the signed-in user's id stays on this device only.

const CFG = { owner: "LEON-Gold", repo: "birds-data", branch: "main", file: "db.json" }; // placeholder: no repo yet
export const COLS = ["birds", "plans", "feeds", "health", "doses", "users", "settings", "lists", "meds", "water"];
const P = "birds."; // localStorage prefix
const lsGet = k => { try { return localStorage.getItem(P + k); } catch { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(P + k) : localStorage.setItem(P + k, v); } catch {} };
// tests point this at a stand-in for GitHub
const API = lsGet("testApi") || `https://api.github.com/repos/${CFG.owner}/${CFG.repo}`;

const empty = () => Object.fromEntries(COLS.map(c => [c, {}]));
let data = empty(), pending = new Set(), pendingPhotos = new Set(), idb = null;
let remote = { sha: null, etag: null };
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
  lastSync = lsGet("lastSync") || "";
  if (key()) { status = "sync"; sync(); }
  setInterval(() => { if (key() && document.visibilityState === "visible") sync(); }, 15000);
  document.addEventListener("visibilitychange", () => { if (key() && document.visibilityState === "visible") sync(); });
  addEventListener("online", () => { if (key()) sync(); });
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

// ---------- users: name + password (hashed), everyone sees and edits everything ----------
export const normName = n => String(n || "").trim().replace(/\s+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک");
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
async function hashPass(pass, salt) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(pass)), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 120000 }, k, 256));
}
const meId = () => lsGet("user") || "";
export const me = () => { const u = get("users", meId()); return u && !u.off ? u : null; };
export const hasUsers = () => all("users").length > 0;
const byName = n => all("users").find(u => normName(u.name) === normName(n));
export async function addUser(name, pass) {
  name = normName(name); if (!name || !String(pass || "")) throw new Error("name and password needed");
  if (byName(name)) throw new Error("name taken");
  const salt = newId() + newId(), first = !hasUsers();
  const u = save("users", { name, salt, hash: await hashPass(pass, salt) });
  if (first) { lsSet("user", u.id); data.users[u.id].by = u.id; } // the first user is signed in at once
  return u;
}
export async function login(name, pass) {
  const u = byName(name); if (!u || u.off) return null;
  if ((await hashPass(pass, u.salt)) !== u.hash) return null;
  lsSet("user", u.id); emit("data"); return u;
}
export function logout() { lsSet("user", null); emit("data"); }
export async function setPassword(id, pass) { const u = get("users", id); if (!u) return null; const salt = newId() + newId(); return save("users", { ...u, salt, hash: await hashPass(pass, salt) }); }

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
  if (!b && key()) {
    try { const r = await fetch(`${API}/contents/photos/${id}.jpg?ref=${CFG.branch}`, { headers: headers({ Accept: "application/vnd.github.raw" }) });
      if (r.ok) { b = new Blob([await r.blob()], { type: "image/jpeg" }); await tx("photos", "readwrite", s => s.put(b, id)); } } catch {}
  }
  if (!b) return "";
  const u = URL.createObjectURL(b); photoUrls.set(id, u); return u;
}

// ---------- GitHub ----------
export const key = () => lsGet("key") || "";
function headers(extra = {}) { return { Accept: "application/vnd.github+json", Authorization: "Bearer " + key(), ...extra }; }
const err = (st, msg) => Object.assign(new Error(msg || "github " + st), { status: st });
const toB64 = str => { const u = new TextEncoder().encode(str); let o = ""; for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(o); };
const fromB64 = b => { const s = atob(b.replace(/\s/g, "")), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new TextDecoder().decode(u); };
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
async function putFile(path, b64, message, sha) {
  const r = await fetch(`${API}/contents/${path}`, { method: "PUT", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify({ message, content: b64, branch: CFG.branch, ...(sha ? { sha } : {}) }) });
  if (r.status === 409 || r.status === 422) return null;
  if (!r.ok) throw err(r.status);
  return r.json();
}
let pushTimer = 0;
function soonPush() { if (!key()) return; clearTimeout(pushTimer); pushTimer = setTimeout(sync, 600); }
function setStatus(s) { status = s; emit("status"); }

export function sync() {
  if (!key()) return Promise.resolve();
  if (busy) { again = true; return busy; }
  busy = (async () => {
    setStatus("sync");
    try {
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
      setStatus(pending.size ? "error" : "ok");
    } catch (e) {
      setStatus(e.status === 401 || e.status === 403 ? "auth" : navigator.onLine === false || !e.status ? "offline" : "error");
    }
    busy = null;
    if (again) { again = false; return sync(); }
  })();
  return busy;
}
/** checks the key can read and write the data repo, keeps it, and merges this phone's data with the shared copy */
export async function connect(k) {
  k = String(k || "").trim(); if (!k) throw err(0, "empty");
  const r = await fetch(API, { headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + k }, cache: "no-store" });
  if (!r.ok) throw err(r.status === 404 ? 403 : r.status);
  const j = await r.json(); if (!j.permissions || !j.permissions.push) throw err(403);
  lsSet("key", k); remote = { sha: null, etag: null };
  for (const c of COLS) for (const id of Object.keys(data[c])) pending.add(c + "/" + id);
  for (const id of await tx("photos", "readonly", s => s.getAllKeys())) pendingPhotos.add(id);
  await sync(); return true;
}
export function disconnect() { lsSet("key", null); setStatus("local"); }
export const joinLink = () => location.origin + location.pathname + "#join=" + encodeURIComponent(key());
export const info = () => ({ status, lastSync, waiting: pending.size + pendingPhotos.size, connected: !!key() });

// ---------- backup ----------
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
