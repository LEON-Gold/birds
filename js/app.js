// «پرنده‌های من»: the screens (tab ۰). Data and sync come from store.js, the rules (due today, age, courses, family,
// weights) from birds.js, every Persian word that is not tied to one screen from text.js. This file only draws pages and
// turns taps into store.save / store.remove. Routes:
//   #/ today، #/birds، #/bird/new، #/bird/:id، #/bird/:id/edit، #/food، #/plan/new، #/plan/:id، #/health
//   #/health/new، #/health/:id، #/people، #/settings، #/list/:k
// Lists (species, foods, units, cages, medicines, health types) are text.js's defaults plus what the family adds, kept in
// the `lists` collection as { id: <list>, items: [{ id, n, off? }] }.
import * as DB from "./store.js";
import * as B from "./birds.js";
import * as J from "./jalali.js";
import { T, LISTS, HELP } from "./text.js";

// ---------- small helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const main = () => $("#main");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const FA = "۰۱۲۳۴۵۶۷۸۹";
const faD = s => String(s ?? "").replace(/\d/g, d => FA[d]);
const latin = s => String(s ?? "").replace(/[۰-۹]/g, c => FA.indexOf(c)).replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c));
const num = v => { const n = +latin(v).replace(/[٬,\s]/g, "").replace(/[٫/]/g, "."); return Number.isFinite(n) ? n : 0; };
const fa = (n, dec = 1) => (+n || 0).toLocaleString("fa-IR", { maximumFractionDigits: dec });
const day = () => J.today();
const dstr = d => d ? faD(J.str(d)) : "—";
const dlong = d => faD(J.longStr(d));
const hm = ms => ms ? new Date(ms).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }) : "";
const when = d => { const t = day(); return d === t ? T.common.today : d === t - 1 ? T.common.yesterday : d === t + 1 ? T.common.tomorrow : dstr(d); };
const lsGet = k => { try { return localStorage.getItem("birds." + k); } catch { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem("birds." + k) : localStorage.setItem("birds." + k, v); } catch {} };
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const S = {}; // screen state that survives re-renders (filters, the form being typed)
let toastT = 0;
function toast(msg, bad) { let t = $("#toast"); if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.className = "on" + (bad ? " bad" : ""); clearTimeout(toastT); toastT = setTimeout(() => t.className = "", 2200); }

// ---------- lists (defaults from text.js + the family's own) ----------
const LK = { species: "species", foods: "foods", units: "units", cages: "cages", meds: "medicines", healthTypes: "healthTypes" };
const LNAME = { species: T.settings.species, foods: T.settings.foods, units: T.food.unit, cages: T.settings.cages, meds: T.settings.medicines, healthTypes: T.settings.healthTypes };
const own = k => ((DB.get("lists", k) || {}).items || []);
const listOf = k => { const o = own(k), off = new Set(o.filter(x => x.off).map(x => x.id)); return [...(LISTS[k] || []), ...o.filter(x => !x.off && !(LISTS[k] || []).some(y => y.id === x.id))].filter(x => !off.has(x.id)); };
const nameIn = (k, id) => { if (!id) return ""; const x = [...(LISTS[k] || []), ...own(k)].find(x => x.id === id); return x ? x.n : String(id); };
const opts = (L, cur, first) => (first ? `<option value="">${esc(first)}</option>` : "") + L.map(x => `<option value="${esc(x.id)}"${x.id === cur ? " selected" : ""}>${esc(x.n)}</option>`).join("");
const SEX = Object.fromEntries(LISTS.sexes.map(x => [x.id, x.n])), STATUS = Object.fromEntries(LISTS.statuses.map(x => [x.id, x.n]));
const KIND = id => nameIn("healthTypes", id);
const range = h => h.end ? `${dstr(h.start)} تا ${dstr(h.end)}` : `از ${dstr(h.start)}، ادامه دارد`;
const birdName = id => (DB.get("birds", id) || {}).name || "—";
const userName = id => (DB.get("users", id) || {}).name || "";

// ---------- pictures ----------
const ICON = {
  today: "M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  birds: "M4 15c3 0 5-2 6-5 1-3 3-5 6-5 2 0 4 2 4 4l-3 1c0 5-4 8-9 8H4zM15 8h.01M10 19l-1 2M13 18l1 3",
  food: "M5 11h14a7 7 0 0 1-14 0zM8 11c0-3 1.5-5 4-6M12 11c0-2 1-4 3-5M9 7.5c-1-.5-2-.4-3 .3",
  health: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10zM9 11h6M12 8v6",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .7 3 2.8 3 6",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  back: "M9 6l6 6-6 6", plus: "M12 5v14M5 12h14", check: "M5 12.5l4.5 4.5L19 7.5", help: "M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z", pill: "M10.5 20.5a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 7zM8.5 8.5l7 7",
  seed: "M12 3c4 3 6 7 6 10a6 6 0 0 1-12 0c0-3 2-7 6-10zM12 9v8", drop: "M12 3.5s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11zM9.5 15a2.5 2.5 0 0 0 2.5 2.5", cam: "M4 8h3l2-2.5h6L17 8h3v11H4zM12 10.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
/* «پری» the little feather-bird: round body, one wing, a tuft. Colours follow the theme. */
const mascot = (mood = "") => `<svg class="mascot" viewBox="0 0 64 64" aria-hidden="true">
  <path d="M33 9c3-4 8-4 9-1-3 0-5 1-6 3" fill="none" stroke="var(--seed)" stroke-width="2.4" stroke-linecap="round"/>
  <ellipse cx="32" cy="36" rx="20" ry="19" fill="var(--accent)"/>
  <ellipse cx="34" cy="42" rx="12" ry="10" fill="color-mix(in srgb, var(--accent) 55%, #fff)" opacity=".55"/>
  <path d="M30 34c-6 0-12 4-14 11 6 1 12-2 15-7" fill="var(--accent2)"/>
  <circle cx="40" cy="30" r="3.2" fill="var(--bg)"/>${mood === "happy" ? `<path d="M37.5 29.5q2.5-2.5 5 0" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-linecap="round"/>` : `<circle cx="41" cy="29" r="1" fill="#fff"/>`}
  <path d="M51 33l7 3-7 3z" fill="var(--seed)"/>
  <path d="M26 54l-2 5M34 55l1 5" stroke="var(--seed)" stroke-width="2.2" stroke-linecap="round"/></svg>`;
const ph = (id, cls = "ph") => `<span class="${cls}">${id ? `<img data-photo="${esc(id)}" alt="">` : mascot()}</span>`;
async function hydrate(root = document) { for (const im of root.querySelectorAll("img[data-photo]")) { const u = await DB.photoUrl(im.dataset.photo); if (u) im.src = u; else im.replaceWith(document.createRange().createContextualFragment(mascot())); } }

// ---------- the frame ----------
const NAV = [["#/", "today", T.nav.today], ["#/birds", "birds", T.nav.birds], ["#/food", "food", T.nav.food], ["#/health", "health", T.nav.health], ["#/people", "people", T.nav.people]];
const SYNC = { ok: [T.settings.synced, "ok"], sync: [T.settings.syncing, "busy"], offline: [T.settings.offline, "busy"], error: [T.settings.syncError, "bad"], auth: [T.settings.syncError, "bad"], local: [T.settings.localOnly, ""] };
function shell(title, body, o = {}) {
  const h = location.hash || "#/", on = href => href === "#/" ? h === "#/" || h === "" || h === "#/today" : h.startsWith(href) || (href === "#/birds" && h.startsWith("#/bird/")) || (href === "#/food" && h.startsWith("#/plan/"));
  const st = SYNC[DB.info().status] || SYNC.local;
  main().innerHTML = `<div class="app"><nav class="tabs" aria-label="${esc(T.app.name)}"><div class="brand">${mascot()}<span>${esc(T.app.name)}</span></div>
      ${NAV.map(([href, k, t]) => `<a href="${href}" class="${on(href) ? "on" : ""}"${on(href) ? ' aria-current="page"' : ""}>${ico(k)}<span>${esc(t)}</span></a>`).join("")}</nav>
    <div class="page"><header class="top">${o.back ? `<button class="ic" data-a="back" aria-label="${esc(T.common.back)}">${ico("back")}</button>` : mascot(o.happy ? "happy" : "")}
      <h1>${esc(title)}${o.sub ? `<span class="sub">${o.sub}</span>` : ""}</h1>
      ${o.help && HELP[o.help] ? `<button class="ic" data-a="help" data-k="${o.help}" aria-label="${esc(T.nav.help)}">${ico("help")}</button>` : ""}
      <a class="ic" href="#/settings" aria-label="${esc(T.settings.title)}، ${esc(st[0])}">${ico("settings")}</a></header>
      ${body}</div>${o.fab ? `<a class="fab" href="${o.fab}" aria-label="${esc(T.common.add)}">${ico("plus")}</a>` : ""}</div>`;
  hydrate(main());
}
function helpSheet(k) {
  const H = HELP[k]; if (!H) return;
  const d = document.createElement("dialog"); d.className = "sheet";
  d.innerHTML = `<div class="card"><h2>${esc(T.nav.help)}: ${esc(H.t)}</h2>${(H.p || []).map(p => `<p>${esc(p)}</p>`).join("")}
    ${H.steps && H.steps.length ? `<ol>${H.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}${(H.tips || []).map(s => `<p class="note">${esc(s)}</p>`).join("")}
    <button class="btn wide" data-x>${esc(T.common.close)}</button></div>`;
  document.body.append(d); d.showModal(); d.onclose = () => d.remove(); d.onclick = e => { if (e.target === d || e.target.closest("[data-x]")) d.close(); };
}
const field = (label, name, val, o = {}) => `<label class="f${o.wide ? " wide" : ""}"><span>${esc(label)}</span>${o.sel != null ? `<select name="${name}">${o.sel}</select>`
  : o.area ? `<textarea name="${name}">${esc(val)}</textarea>` : `<input name="${name}" value="${esc(val ?? "")}"${o.num ? ' inputmode="decimal" class="num"' : ""}${o.ph ? ` placeholder="${esc(o.ph)}"` : ""}${o.list ? ` list="${o.list}"` : ""}${o.auto ? ` autocomplete="${o.auto}"` : ""}${o.type ? ` type="${o.type}"` : ""}>`}</label>`;
const dateField = (label, name, d, o = {}) => field(label, name, d ? dstr(d) : "", { num: 1, ph: "۱۴۰۵/۰۹/۱۹", ...o });
const readDay = (v, need) => { const s = String(v || "").trim(); if (!s) return need ? null : 0; return J.parse(latin(s)); };

// ---------- today ----------
function todayView() {
  const d = day(), birds = DB.all("birds"), L = B.dueToday(DB.all("plans"), DB.all("health"), DB.all("feeds"), DB.all("doses"), d, birds, allOf("meds"));
  const done = L.filter(x => x.done).length, F = L.filter(x => x.type === "food"), M = L.filter(x => x.type === "med");
  const who = x => x.bird ? birdName(x.bird) : x.cage ? nameIn("cages", x.cage) : "—";
  const item = x => `<div class="due${x.done ? " done" : ""}"><span class="kindic${x.type === "med" ? " med" : ""}">${ico(x.type === "med" ? "pill" : "seed")}</span>
    <div class="m"><span class="t">${esc(x.type === "food" ? nameIn("foods", x.label) : x.label || "—")}${x.amount !== "" ? `، ${esc(faD(x.amount))} ${esc(nameIn("units", x.unit))}` : ""}</span>
      <span class="s">${x.bird ? `<a href="#/bird/${esc(x.bird)}">${esc(who(x))}</a>` : esc(who(x))}${x.of > 1 ? `، نوبت ${faD(x.slot + 1)} از ${faD(x.of)}` : ""}${x.done ? `، ${esc(T.today.given)}${x.by ? "، " + esc(userName(x.by)) : ""}${x.at ? "، " + hm(x.at) : ""}` : ""}</span></div>
    <button class="tick${x.done ? " on" : ""}" data-a="tick" data-type="${x.type}" data-ref="${esc(x.ref)}" data-slot="${x.slot}" data-tick="${esc(x.tick)}" data-bird="${x.type === "med" && String(x.key).split(":").length > 3 ? esc(x.bird || "") : ""}" aria-pressed="${x.done}" aria-label="${esc(T.today.given)}">${ico("check")}</button></div>`;
  const recent = DB.all("health").filter(h => h.kind !== "med" && h.day).sort((a, b) => b.day - a.day || (b.u || 0) - (a.u || 0)).slice(0, 4);
  const pct = L.length ? Math.round(done / L.length * 100) : 0, all = L.length && done === L.length;
  shell(T.today.title, `<section class="card hello">${mascot(all ? "happy" : "")}<div class="m" style="flex:1;min-width:0"><b>${dlong(d)}</b>
      <div class="note" style="margin:0">${L.length ? (all ? esc(T.today.allDone) : `${faD(done)} از ${faD(L.length)} ${esc(T.common.done)}`) : esc(T.today.nothingDue)}</div>
      ${L.length ? `<div class="prog" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>` : ""}</div></section>
    ${F.length ? `<section class="card"><h2>${esc(T.today.foodDue)} <small>${faD(F.filter(x => x.done).length)} / ${faD(F.length)}</small></h2>${F.map(item).join("")}</section>` : ""}
    ${M.length ? `<section class="card"><h2>${esc(T.today.doseDue)} <small>${faD(M.filter(x => x.done).length)} / ${faD(M.length)}</small></h2>${M.map(item).join("")}</section>` : ""}
    ${waterCards()}
    ${!L.length ? `<section class="card"><div class="empty">${mascot()}<p>${esc(T.today.nothingDue)}</p><div class="actions" style="justify-content:center"><a class="btn sm" href="#/plan/new">${esc(T.food.addPlan)}</a><a class="btn sm ghost" href="#/health/new">${esc(T.health.add)}</a></div></div></section>` : ""}
    ${recent.length ? `<section class="card"><h2>${esc(T.today.latest)}</h2>${recent.map(h => `<a class="row" href="#/health/${esc(h.id)}"><div class="m"><span class="t">${esc(tgtName(h))}، ${esc(KIND(h.kind))}${h.illness ? "، " + esc(h.illness) : ""}${h.kind === "weight" ? `، ${fa(h.weight)} گرم` : ""}</span><span class="s">${when(h.day)}${h.note ? "، " + esc(h.note) : ""}</span></div></a>`).join("")}</section>` : ""}`,
    { help: "today", happy: all });
}

// ---------- birds ----------
const ageStr = b => { const a = B.age(b.hatch, day()); if (!a) return ""; return a.y ? `${faD(a.y)} ${T.common.years}${a.m ? ` و ${faD(a.m)} ${T.common.months}` : ""}` : a.m ? `${faD(a.m)} ${T.common.months}${a.d ? ` و ${faD(a.d)} ${T.common.days}` : ""}` : `${faD(a.d)} ${T.common.days}`; };
const birdRow = b => `<a class="row" href="#/bird/${esc(b.id)}">${ph(b.photo || (b.photos || [])[0])}<div class="m"><span class="t">${esc(b.name || "—")}${b.status && b.status !== "alive" ? `<em class="tag care">${esc(STATUS[b.status] || b.status)}</em>` : ""}</span>
  <span class="s">${[b.species && nameIn("species", b.species), b.sex && b.sex !== "u" ? `<b class="sx ${b.sex}">${esc(SEX[b.sex])}</b>` : "", b.cage && nameIn("cages", b.cage), ageStr(b)].filter(Boolean).map(x => x.startsWith("<b") ? x : esc(x)).join("، ") || "&nbsp;"}</span></div></a>`;
function birdsView() {
  const f = S.bf || (S.bf = { q: "", species: "", cage: "", sex: "", status: "alive" }), all = DB.all("birds"), L = B.find(all, f);
  const used = k => [...new Set(all.map(b => b[k]).filter(Boolean))].map(id => ({ id, n: nameIn(k === "species" ? "species" : "cages", id) }));
  shell(T.birds.title, `<input class="search" id="bq" type="search" placeholder="${esc(T.birds.searchPh)}" value="${esc(f.q)}" aria-label="${esc(T.common.search)}">
    <div class="chips">${[["", T.common.all], ...LISTS.sexes.map(x => [x.id, x.n])].map(([k, t]) => `<button class="chip${f.sex === k ? " on" : ""}" data-a="bsex" data-k="${k}">${esc(t)}</button>`).join("")}</div>
    <div class="grid" style="grid-template-columns:repeat(3,1fr)"><label class="f"><span>${esc(T.birds.bySpecies)}</span><select data-bf="species">${opts(used("species"), f.species, T.common.all)}</select></label>
      <label class="f"><span>${esc(T.birds.byCage)}</span><select data-bf="cage">${opts(used("cage"), f.cage, T.common.all)}</select></label>
      <label class="f"><span>${esc(T.birds.byStatus)}</span><select data-bf="status">${opts(LISTS.statuses, f.status, T.common.all)}</select></label></div>
    <section class="card">${L.length ? `<h2>${faD(L.length)} ${esc(T.birds.count)}</h2><div class="blist">${L.map(birdRow).join("")}</div>`
      : `<div class="empty">${mascot()}<p>${esc(all.length ? T.birds.noMatch : T.birds.noBirds)}</p>${all.length ? "" : `<a class="btn pri" href="#/bird/new">${esc(T.birds.add)}</a>`}</div>`}</section>`,
    { help: "birds", fab: "#/bird/new" });
  const q = $("#bq"); q.oninput = () => { f.q = q.value; const p = q.selectionStart; birdsView(); const n = $("#bq"); n.focus(); n.setSelectionRange(p, p); };
  for (const s of main().querySelectorAll("[data-bf]")) s.onchange = () => { f[s.dataset.bf] = s.value; birdsView(); };
}
function weightChart(W) {
  if (W.length < 2) return W.length ? `<p class="note">${esc(T.health.lastWeight)}: <b>${fa(W[0].w)} گرم</b>، ${dstr(W[0].day)}</p>` : "";
  const w = 340, h = 150, pl = 34, pr = 10, pt = 12, pb = 24, xs = W.map(x => x.day), ys = W.map(x => x.w);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * .15 || 1, y0 = lo - pad, y1 = hi + pad;
  const X = d => pl + (x1 === x0 ? (w - pl - pr) / 2 : (x1 - d) / (x1 - x0) * (w - pl - pr)), Y = v => pt + (y1 - v) / (y1 - y0) * (h - pt - pb); // newest on the left (RTL)
  const pts = W.map(p => `${X(p.day).toFixed(1)},${Y(p.w).toFixed(1)}`);
  const last = W[W.length - 1];
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(T.health.weightChart)}">
    ${[y1 - pad, (y0 + y1) / 2, y0 + pad].map(v => `<line class="gl" x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end">${fa(v)}</text>`).join("")}
    <polygon class="ar" points="${pts.join(" ")} ${X(last.day).toFixed(1)},${h - pb} ${X(W[0].day).toFixed(1)},${h - pb}"/>
    <polyline class="ln" points="${pts.join(" ")}"/>${W.map(p => `<circle cx="${X(p.day).toFixed(1)}" cy="${Y(p.w).toFixed(1)}" r="3.5"/>`).join("")}
    <text x="${X(W[0].day)}" y="${h - 6}" text-anchor="middle">${dstr(W[0].day)}</text><text x="${X(last.day)}" y="${h - 6}" text-anchor="middle">${dstr(last.day)}</text></svg>
    <p class="note">${esc(T.health.lastWeight)}: <b>${fa(last.w)} گرم</b>${W.length > 1 ? ` (${last.diff > 0 ? "+" : ""}${fa(last.diff)})` : ""}، ${dstr(last.day)}</p>`;
}
function birdView(id) {
  const b = DB.get("birds", id); if (!b) return go("#/birds");
  const photos = [...new Set([b.photo, ...(b.photos || [])].filter(Boolean))], cur = S.bph && photos.includes(S.bph) ? S.bph : photos[0];
  const F = B.family(DB.all("birds"), id), H = B.healthOf(DB.all("health"), id), P = B.planFor(DB.all("plans"), b), W = B.weights(DB.all("health"), id), d = day();
  const fam = (lab, x) => x ? `<a href="#/bird/${esc(x.id)}"><small>${esc(lab)}</small><b>${esc(x.name || "—")}</b></a>` : `<div><small>${esc(lab)}</small><b class="note" style="margin:0">${esc(T.bird.noParent)}</b></div>`;
  const ev = h => { const c = h.kind === "med" ? B.course(h, d, DB.all("doses")) : null, cls = h.kind === "med" ? "care" : h.kind === "weight" ? "seed" : "";
    return `<a class="ev ${cls}" href="#/health/${esc(h.id)}" style="display:block"><span class="t">${esc(KIND(h.kind))}${h.kind === "med" && h.med ? "، " + esc(medName(h.med)) : ""}${h.illness ? "، " + esc(h.illness) : ""}${h.kind === "weight" ? `، ${fa(h.weight)} گرم` : ""}
      ${c ? (c.active ? `<em class="tag care">${esc(T.health.ongoing)}</em>` : c.ended ? `<em class="tag">${esc(T.health.finished)}</em>` : "") : ""}</span>
      <span class="s" style="display:block">${h.kind === "med" ? `${range(h)}${c && c.active && c.left != null ? `، ${faD(c.left)} ${esc(T.health.daysLeft)}` : ""}` : when(h.day)}${h.note ? "، " + esc(h.note) : ""}</span></a>`; };
  shell(b.name || "—", `<div class="hero${cur ? "" : " empty"}">${cur ? `<img data-photo="${esc(cur)}" alt="${esc(b.name || "")}">` : mascot()}</div>
    <div class="thumbs">${photos.map(p => `<button data-a="bph" data-k="${esc(p)}" class="${p === cur ? "on" : ""}" aria-label="${esc(T.common.photo)}"><img data-photo="${esc(p)}" alt=""></button>`).join("")}
      <label class="add" aria-label="${esc(T.common.addPhoto)}">+<input type="file" accept="image/*" id="bpadd" hidden></label></div>
    <section class="card"><div class="kv"><span>${esc(T.bird.species)}</span><b>${esc(nameIn("species", b.species) || "—")}</b></div>
      <div class="kv"><span>${esc(T.bird.sex)}</span><b class="sx ${b.sex || "u"}">${esc(SEX[b.sex || "u"])}</b></div>
      ${b.ring ? `<div class="kv"><span>${esc(T.bird.ring)}</span><b class="num">${esc(faD(b.ring))}</b></div>` : ""}${b.color ? `<div class="kv"><span>${esc(T.bird.color)}</span><b>${esc(b.color)}</b></div>` : ""}
      <div class="kv"><span>${esc(T.bird.age)}</span><b>${b.hatch ? `${ageStr(b) || "—"} <small class="note">(${dstr(b.hatch)})</small>` : esc(T.bird.ageUnknown)}</b></div>
      ${b.cage ? `<div class="kv"><span>${esc(T.bird.cage)}</span><b><a href="#/cage/${encodeURIComponent(b.cage)}">${esc(nameIn("cages", b.cage))}</a></b></div>` : ""}
      <div class="kv"><span>${esc(T.bird.status)}</span><b>${esc(STATUS[b.status || "alive"])}</b></div>
      ${b.notes ? `<p class="note" style="white-space:pre-wrap">${esc(b.notes)}</p>` : ""}
      <div class="actions"><a class="btn sm" href="#/bird/${esc(id)}/edit">${esc(T.common.edit)}</a><a class="btn sm ghost" href="#/health/new?bird=${esc(id)}">${esc(T.health.add)}</a></div></section>
    ${careCard(b)}
    <section class="card"><h2>${esc(T.bird.family)}</h2><div class="fam">${fam(T.bird.father, F.father)}${fam(T.bird.mother, F.mother)}</div>
      ${F.children.length ? `<h2 style="margin-top:12px">${esc(T.bird.children)} <small>${faD(F.children.length)}</small></h2>${F.children.map(birdRow).join("")}` : ""}</section>
    <section class="card"><h2>${esc(T.health.weightChart)}</h2>${weightChart(W) || `<p class="note">—</p>`}
      <form id="wq" class="grid" style="grid-template-columns:1fr auto;align-items:end">${field(T.health.weight, "w", "", { num: 1 })}<button class="btn">${esc(T.common.add)}</button></form></section>
    <section class="card"><h2>${esc(T.bird.food)}</h2>${P.length ? P.map(planRow).join("") : `<p class="note">${esc(T.food.noPlans)}</p>`}
      <a class="btn sm ghost" href="#/plan/new?bird=${esc(id)}">${esc(T.food.addPlan)}</a></section>
    <section class="card"><h2>${esc(T.bird.health)}</h2>${H.length ? `<div class="timeline">${H.map(ev).join("")}</div>` : `<p class="note">${esc(T.health.noEvents)}</p>`}</section>`,
    { back: 1, help: "bird", sub: [nameIn("species", b.species) && esc(nameIn("species", b.species)), b.ring && `<bdi dir="ltr">${esc(faD(b.ring))}</bdi>`].filter(Boolean).join("، ") });
  $("#bpadd").onchange = async e => { const fl = e.target.files[0]; if (!fl) return; try { const pid = await DB.addPhoto(fl); const x = DB.get("birds", id); DB.save("birds", { ...x, photo: x.photo || pid, photos: [...(x.photos || []), pid] }); S.bph = pid; birdView(id); } catch { toast("—", 1); } };
  $("#wq").onsubmit = e => { e.preventDefault(); const w = num(e.target.w.value); if (!(w > 0)) return toast(T.common.required, 1); DB.save("health", { bird: id, kind: "weight", day: day(), weight: w }); toast(T.common.saved); birdView(id); };
}
function birdForm(id) {
  const old = id === "new" ? null : DB.get("birds", id); if (id !== "new" && !old) return go("#/birds");
  if (!S.bfm || S.bfm.for !== id) S.bfm = { for: id, photos: [...new Set([old && old.photo, ...((old && old.photos) || [])].filter(Boolean))] };
  const b = old || { sex: "u", status: "alive" }, others = DB.all("birds").filter(x => x.id !== id).sort((a, c) => String(a.name).localeCompare(String(c.name), "fa"));
  const par = sex => opts(others.filter(x => !x.sex || x.sex === "u" || x.sex === sex).map(x => ({ id: x.id, n: x.name + (x.ring ? "، \u2066" + faD(x.ring) + "\u2069" : "") })), sex === "m" ? b.father : b.mother, T.bird.noParent);
  const thumbs = () => S.bfm.photos.map((p, i) => `<button type="button" data-a="fph" data-i="${i}" aria-label="${esc(T.common.del)}"><img data-photo="${esc(p)}" alt=""></button>`).join("");
  shell(old ? T.bird.editBird : T.bird.newBird, `<form id="bf" class="card" novalidate>
      <div class="thumbs" id="fphs">${thumbs()}</div>
      <div class="pickph"><label class="btn sm">${esc(T.common.camera)}<input type="file" accept="image/*" capture="environment" data-ph hidden></label><label class="btn sm ghost">${esc(T.common.gallery)}<input type="file" accept="image/*" multiple data-ph hidden></label></div>
      <div class="grid" style="margin-top:12px">${field(T.bird.name, "name", b.name, { wide: 1 })}
        ${field(T.bird.species, "species", "", { sel: opts(listOf("species"), b.species, "—") })}
        ${field(T.bird.sex, "sex", "", { sel: opts(LISTS.sexes, b.sex || "u") })}
        ${field(T.bird.ring, "ring", b.ring ? faD(b.ring) : "", { num: 1 })}${field(T.bird.color, "color", b.color)}
        ${dateField(T.bird.hatch, "hatch", b.hatch)}${field(T.bird.cage, "cage", "", { sel: opts(listOf("cages"), b.cage, "—") })}
        ${field(T.bird.father, "father", "", { sel: par("m") })}${field(T.bird.mother, "mother", "", { sel: par("f") })}
        ${field(T.bird.status, "status", "", { sel: opts(LISTS.statuses, b.status || "alive"), wide: 1 })}
        ${field(T.bird.notes, "notes", b.notes, { area: 1, wide: 1 })}</div>
      <p class="err" id="berr"></p>
      <div class="actions"><button class="btn pri">${esc(T.common.save)}</button><button type="button" class="btn ghost" data-a="back">${esc(T.common.cancel)}</button>${old ? `<button type="button" class="btn danger" data-a="del" data-c="birds" data-id="${esc(id)}">${esc(T.common.del)}</button>` : ""}</div></form>
    ${!listOf("cages").length ? `<p class="note">${esc(HELP.form.tips[0])}</p>` : ""}`, { back: 1, help: "form" });
  for (const inp of main().querySelectorAll("[data-ph]")) inp.onchange = async e => { for (const fl of e.target.files) { try { S.bfm.photos.push(await DB.addPhoto(fl)); } catch {} } $("#fphs").innerHTML = thumbs(); hydrate($("#fphs")); e.target.value = ""; };
  $("#bf").onsubmit = e => { e.preventDefault(); const f = e.target, err = $("#berr");
    const name = f.name.value.trim(); if (!name) { err.textContent = `${T.bird.name}: ${T.common.required}`; return f.name.focus(); }
    const hatch = readDay(f.hatch.value); if (hatch === null) { err.textContent = `${T.bird.hatch}: ۱۴۰۵/۰۹/۱۹`; return f.hatch.focus(); }
    const rec = DB.save("birds", { ...(old || {}), name, species: f.species.value, sex: f.sex.value, ring: latin(f.ring.value.trim()), color: f.color.value.trim(), hatch: hatch || 0,
      cage: f.cage.value, father: f.father.value, mother: f.mother.value, status: f.status.value, notes: f.notes.value.trim(), photo: S.bfm.photos[0] || "", photos: S.bfm.photos });
    S.bfm = null; toast(T.common.saved); go("#/bird/" + rec.id); };
}

// ---------- food ----------
const planWho = p => p.bird ? birdName(p.bird) : p.cage ? nameIn("cages", p.cage) : "—";
const planFreq = p => `${(+p.every || 1) > 1 ? `هر ${faD(p.every)} روز` : T.food.daily}${(+p.times || 1) > 1 ? `، ${faD(p.times)} ${T.common.times}` : ""}`;
const planRow = p => `<a class="row" href="#/plan/${esc(p.id)}"><span class="kindic">${ico("seed")}</span><div class="m"><span class="t">${esc(nameIn("foods", p.food) || "—")}${p.amount ? `، ${esc(faD(p.amount))} ${esc(nameIn("units", p.unit))}` : ""}${p.off ? `<em class="tag">${esc(T.food.paused)}</em>` : ""}</span>
  <span class="s">${esc(planWho(p))}، ${esc(planFreq(p))}${p.end ? `، تا ${dstr(p.end)}` : ""}</span></div></a>`;
function foodView() {
  const L = DB.all("plans").sort((a, b) => planWho(a).localeCompare(planWho(b), "fa")), on = L.filter(p => !p.off), off = L.filter(p => p.off);
  shell(T.food.title, `${L.length ? `<section class="card"><h2>${esc(T.food.active)} <small>${faD(on.length)}</small></h2>${on.map(planRow).join("") || `<p class="note">—</p>`}</section>
      ${off.length ? `<section class="card"><h2>${esc(T.food.paused)} <small>${faD(off.length)}</small></h2>${off.map(planRow).join("")}</section>` : ""}`
    : `<section class="card"><div class="empty">${mascot()}<p>${esc(T.food.noPlans)}</p><a class="btn pri" href="#/plan/new">${esc(T.food.addPlan)}</a></div></section>`}`,
    { help: "food", fab: "#/plan/new" });
}
function planForm(id, P) {
  const old = id === "new" ? null : DB.get("plans", id); if (id !== "new" && !old) return go("#/food");
  const p = old || { bird: P.get("bird") || "", cage: P.get("cage") || "", times: 1, every: 1, start: day(), unit: "g" };
  const tgt = S.pt && S.pt.for === id ? S.pt.k : p.cage && !p.bird ? "cage" : "bird"; S.pt = { for: id, k: tgt };
  const birds = DB.all("birds").filter(b => (b.status || "alive") === "alive").sort((a, b) => String(a.name).localeCompare(String(b.name), "fa")).map(b => ({ id: b.id, n: b.name }));
  shell(old ? T.common.edit + "، " + T.food.plans : T.food.addPlan.replace("+ ", ""), `<form id="pf" class="card" novalidate>
      <div class="seg" role="group">${[["bird", T.food.forBird], ["cage", T.food.forCage]].map(([k, t]) => `<button type="button" data-a="ptgt" data-k="${k}" class="${tgt === k ? "on" : ""}" aria-pressed="${tgt === k}">${esc(t)}</button>`).join("")}</div>
      <div class="grid">${tgt === "bird" ? field(T.food.forBird, "bird", "", { sel: opts(birds, p.bird, "—"), wide: 1 }) : field(T.food.forCage, "cage", "", { sel: opts(listOf("cages"), p.cage, "—"), wide: 1 })}
        ${field(T.food.item, "food", "", { sel: opts(listOf("foods"), p.food, "—"), wide: 1 })}
        ${field(T.food.amount, "amount", p.amount ? faD(p.amount) : "", { num: 1 })}${field(T.food.unit, "unit", "", { sel: opts(listOf("units"), p.unit) })}
        ${field(T.food.timesPerDay, "times", faD(p.times || 1), { num: 1 })}${field(T.food.everyNDays, "every", faD(p.every || 1), { num: 1 })}
        ${dateField(T.food.start, "start", p.start)}${dateField(T.food.end, "end", p.end, { ph: T.food.noEnd })}
        <label class="f wide" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="off"${p.off ? " checked" : ""} style="width:auto"><span>${esc(T.food.paused)}</span></label></div>
      <p class="err" id="perr"></p>
      <div class="actions"><button class="btn pri">${esc(T.common.save)}</button><button type="button" class="btn ghost" data-a="back">${esc(T.common.cancel)}</button>${old ? `<button type="button" class="btn danger" data-a="del" data-c="plans" data-id="${esc(id)}">${esc(T.common.del)}</button>` : ""}</div></form>
    ${tgt === "cage" && !listOf("cages").length ? `<p class="note">${esc(HELP.form.tips[0])}</p>` : ""}`, { back: 1, help: "food" });
  $("#pf").onsubmit = e => { e.preventDefault(); const f = e.target, err = $("#perr"), who = tgt === "bird" ? f.bird.value : f.cage.value;
    if (!who) return err.textContent = `${tgt === "bird" ? T.food.forBird : T.food.forCage}: ${T.common.required}`;
    if (!f.food.value) return err.textContent = `${T.food.item}: ${T.common.required}`;
    const start = readDay(f.start.value, 1), end = readDay(f.end.value); if (!start) return err.textContent = `${T.food.start}: ۱۴۰۵/۰۹/۱۹`; if (end === null || (end && end < start)) return err.textContent = `${T.food.end}: ۱۴۰۵/۰۹/۱۹`;
    DB.save("plans", { ...(old || {}), bird: tgt === "bird" ? who : "", cage: tgt === "cage" ? who : "", food: f.food.value, amount: num(f.amount.value) || "", unit: f.unit.value,
      times: Math.max(1, Math.round(num(f.times.value)) || 1), every: Math.max(1, Math.round(num(f.every.value)) || 1), start, end: end || 0, off: f.off.checked });
    S.pt = null; toast(T.common.saved); back(); };
}

// ---------- health ----------
function healthView() {
  const d = day(), k = S.hk || "all", H = DB.all("health"), doses = DB.all("doses");
  const C = H.filter(h => h.kind === "med").map(h => ({ h, c: B.course(h, d, doses) })).sort((a, b) => (b.c.active - a.c.active) || (b.h.start || 0) - (a.h.start || 0));
  const E = H.filter(h => h.kind !== "med").sort((a, b) => (b.day || 0) - (a.day || 0) || (b.u || 0) - (a.u || 0));
  const card = ({ h, c }) => `<a class="row" href="#/health/${esc(h.id)}"><span class="kindic med">${ico("pill")}</span><div class="m"><span class="t">${esc(tgtName(h))}، ${esc(medName(h.med))}${h.route === "water" ? `<em class="tag">${esc(T.course.routes.water)}</em>` : ""}${c.active ? `<em class="tag care">${esc(T.health.ongoing)}</em>` : c.ended ? `<em class="tag">${esc(T.health.finished)}</em>` : `<em class="tag seed">${dstr(h.start)}</em>`}</span>
    <span class="s">${range(h)}، ${faD(h.perDay || 1)} ${esc(T.common.times)} در روز${c.active ? (c.open ? `، روز ${faD(c.day)}` : `، روز ${faD(c.day)} از ${faD(c.days)}`) : ""}${c.doses && !c.open ? `، ${faD(c.given || 0)} از ${faD(c.doses)} ${esc(T.health.dose)}` : ""}${c.active && c.left != null ? `، ${faD(c.left)} ${esc(T.health.daysLeft)}` : ""}</span>
    ${c.doses && !c.open ? `<div class="prog"><i style="width:${Math.min(100, Math.round((c.given || 0) / c.doses * 100))}%"></i></div>` : ""}</div></a>`;
  const evRow = h => `<a class="row" href="#/health/${esc(h.id)}"><div class="m"><span class="t">${esc(tgtName(h))}، ${esc(KIND(h.kind))}${h.illness ? "، " + esc(h.illness) : ""}${(h.photos || []).length ? `<em class="tag seed">${ico("cam")} ${faD(h.photos.length)}</em>` : ""}${h.kind === "sick" && onDay(h, d) ? `<em class="tag care">${esc(T.sick.ongoing)}</em>` : ""}${h.kind === "weight" ? `، ${fa(h.weight)} گرم` : ""}</span><span class="s">${when(h.day)}${h.note ? "، " + esc(h.note) : ""}</span></div></a>`;
  shell(T.health.title, `<div class="quick top"><a class="btn sm ghost" href="#/meds">${ico("pill")} ${esc(T.meds.title)}</a></div><div class="seg" role="group">${[["all", T.common.all], ["course", T.health.course], ["event", T.health.event]].map(([x, t]) => `<button data-a="hk" data-k="${x}" class="${k === x ? "on" : ""}" aria-pressed="${k === x}">${esc(t)}</button>`).join("")}</div>
    ${k !== "event" && C.length ? `<section class="card"><h2>${esc(T.health.course)} <small>${faD(C.filter(x => x.c.active).length)} ${esc(T.health.ongoing)}</small></h2>${C.map(card).join("")}</section>` : ""}
    ${k !== "course" && E.length ? `<section class="card"><h2>${esc(T.health.event)}</h2>${E.slice(0, 200).map(evRow).join("")}</section>` : ""}
    ${(k === "course" ? !C.length : k === "event" ? !E.length : !H.length) ? `<section class="card"><div class="empty">${mascot()}<p>${esc(T.health.noEvents)}</p><a class="btn pri" href="#/health/new">${esc(T.health.add)}</a></div></section>` : ""}
    <div class="quick"><a class="btn sm" href="#/health/new?kind=sick">${esc(T.sick.add)}</a><a class="btn sm" href="#/health/new?kind=vet">${esc(T.vet.add)}</a><a class="btn sm" href="#/health/new?kind=med">${esc(T.course.add)}</a><a class="btn sm ghost" href="#/meds">${ico("pill")} ${esc(T.meds.title)}</a></div>
    <p class="note">${esc(HELP.health.tips[0])}</p>`, { help: "health", fab: "#/health/new" });
}
// ---------- v2: medicines, illness, vet visits with prescriptions, water (PROJECT.md «v2») ----------
const MEDFORMS = LISTS.medForms, formName = id => (MEDFORMS.find(x => x.id === id) || { n: id || "" }).n;
const has = c => { try { DB.all(c); return true; } catch { return false; } };
const allOf = c => has(c) ? DB.all(c) : [];
const medName = id => { if (!id) return "—"; const m = has("meds") && DB.get("meds", id); return m ? m.n : String(id); }; // older courses kept the name itself
const medsList = () => allOf("meds").sort((a, b) => String(a.n).localeCompare(String(b.n), "fa")).map(m => ({ id: m.id, n: m.n + (m.form ? "، " + formName(m.form) : "") }));
const tgtName = h => h.bird ? birdName(h.bird) : h.cage ? nameIn("cages", h.cage) : "—";
const aliveIn = cage => DB.all("birds").filter(b => b.cage === cage && (b.status || "alive") === "alive");
const onDay = (h, d) => (h.start || h.day || 0) <= d && (!h.end || d <= h.end);
const ST = () => ({ birds: DB.all("birds"), health: DB.all("health"), meds: allOf("meds"), water: allOf("water"), doses: DB.all("doses") });
const cagesWithBirds = () => [...new Set(DB.all("birds").filter(b => b.cage && (b.status || "alive") === "alive").map(b => b.cage))];
const V2 = {
  waterTonight: (d = day()) => cagesWithBirds().map(cage => ({ cage, items: B.waterTonight(ST(), cage, d) })).filter(x => x.items.length),
  lastWater: cage => B.lastWater(ST(), cage),
  activeIllness: (b, d = day()) => B.activeIllness(ST(), b.id, d),
  prescriptions: b => B.prescriptions(ST(), b.id),
  activeCourses: (b, d = day()) => B.activeCourses(ST(), b.id, d),
};
/* full-screen photo view: swipe-free, «قبلی» / «بعدی» buttons and the count */
function photoView(list, i = 0) {
  const d = document.createElement("dialog"); d.className = "pv";
  const paint = () => { d.innerHTML = `<img data-photo="${esc(list[i])}" alt=""><div class="pvbar"><button class="btn sm" data-p="-1"${i ? "" : " disabled"}>قبلی</button><span>${faD(i + 1)} از ${faD(list.length)}</span><button class="btn sm" data-p="1"${i < list.length - 1 ? "" : " disabled"}>بعدی</button><button class="btn sm pri" data-x>${esc(T.common.close)}</button></div>`; hydrate(d); };
  document.body.append(d); paint(); d.showModal(); d.onclose = () => d.remove();
  d.onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.x !== undefined) return d.close(); i = Math.max(0, Math.min(list.length - 1, i + +b.dataset.p)); paint(); };
}
const photoStrip = (L, add) => `<div class="thumbs">${L.map((p, i) => `<button type="button" data-a="pview" data-l="${esc(L.join(","))}" data-i="${i}" aria-label="${esc(T.common.photo)}"><img data-photo="${esc(p)}" alt=""></button>`).join("")}${add || ""}</div>`;

// «داروها»
function medsView() {
  if (!has("meds")) return shell("داروها", `<section class="card"><p class="empty">بخش داروها هنوز آماده نیست.</p></section>`, { back: 1 });
  const L = allOf("meds").sort((a, b) => String(a.n).localeCompare(String(b.n), "fa")), H = DB.all("health"), d = day();
  shell("داروها", `<section class="card">${L.length ? L.map(m => { const on = H.filter(h => h.kind === "med" && h.med === m.id && onDay(h, d)).length;
      return `<a class="row" href="#/med/${esc(m.id)}">${m.photo ? ph(m.photo) : `<span class="kindic med">${ico("pill")}</span>`}<div class="m"><span class="t">${esc(m.n)}${on ? `<em class="tag care">${faD(on)} دوره‌ی در جریان</em>` : ""}</span><span class="s">${esc([formName(m.form), m.note].filter(Boolean).join("، ")) || "&nbsp;"}</span></div></a>`; }).join("")
    : `<div class="empty">${mascot()}<p>هنوز دارویی ثبت نشده.</p><a class="btn pri" href="#/med/new">+ دارو</a></div>`}</section>`, { back: 1, help: "health", fab: "#/med/new" });
}
function medForm(id) {
  const old = id === "new" ? null : DB.get("meds", id); if (id !== "new" && !old) return go("#/meds");
  if (!S.mf || S.mf.for !== location.hash) S.mf = { for: location.hash, photo: (old && old.photo) || "" };
  const m = old || { form: "drop" };
  shell(old ? "ویرایش دارو" : "داروی تازه", `<form id="mf" class="card" novalidate><div class="grid">${field("نام دارو", "n", m.n, { wide: 1 })}
      ${field("شکل", "form", "", { sel: opts(MEDFORMS, m.form) })}<div class="f"><span>${esc(T.common.photo)}</span><div class="pickph" id="mph">${S.mf.photo ? `<span class="ph"><img data-photo="${esc(S.mf.photo)}" alt=""></span>` : ""}<label class="btn sm ghost">${esc(T.common.addPhoto)}<input type="file" accept="image/*" id="mpf" hidden></label></div></div>
      ${field(T.common.notes, "note", m.note, { area: 1, wide: 1 })}</div><p class="err" id="merr"></p>
      <div class="actions"><button class="btn pri">${esc(T.common.save)}</button><button type="button" class="btn ghost" data-a="back">${esc(T.common.cancel)}</button>${old ? `<button type="button" class="btn danger" data-a="del" data-c="meds" data-id="${esc(id)}">${esc(T.common.del)}</button>` : ""}</div></form>`, { back: 1 });
  $("#mpf").onchange = async e => { const fl = e.target.files[0]; if (!fl) return; try { S.mf.photo = await DB.addPhoto(fl); medForm(id); } catch {} };
  $("#mf").onsubmit = e => { e.preventDefault(); const f = e.target, n = f.n.value.trim(); if (!n) return $("#merr").textContent = `نام دارو: ${T.common.required}`;
    if (allOf("meds").some(x => x.id !== id && x.n === n)) return $("#merr").textContent = `«${n}» هست.`;
    DB.save("meds", { ...(old || {}), n, form: f.form.value, note: f.note.value.trim(), photo: S.mf.photo || "" }); S.mf = null; toast(T.common.saved); back(); };
}
/* a medicine added from inside a course form: just a name (and its form), so the form is not left */
function quickMed() { const n = (prompt("نام داروی تازه") || "").trim(); if (!n) return ""; const ex = allOf("meds").find(x => x.n === n); return ex ? ex.id : DB.save("meds", { n, form: "" }).id; }

// health forms: one screen, the fields follow the kind (sick, vet, med, weight, others)
function healthForm(id, P) {
  const old = id === "new" ? null : DB.get("health", id); if (id !== "new" && !old) return go("#/health");
  const h = old || { bird: P.get("bird") || "", cage: P.get("cage") || "", kind: P.get("kind") || "sick", day: day(), start: day(), times: 1, route: "water", from: P.get("from") || "", for: P.get("for") || "" };
  if (!S.hf || S.hf.for !== location.hash) S.hf = { for: location.hash, kind: h.kind, tgt: h.cage && !h.bird ? "cage" : "bird", route: h.route || "direct", photos: [...(h.photos || [])], med: h.med || "" };
  const F = S.hf, kind = F.kind, isC = kind === "med", isV = kind === "vet", isS = kind === "sick", canCage = isC || isS;
  const tgt = canCage ? F.tgt : "bird";
  const birds = DB.all("birds").sort((a, b) => String(a.name).localeCompare(String(b.name), "fa")).map(b => ({ id: b.id, n: b.name }));
  const ills = DB.all("health").filter(x => x.kind === "sick" && onDay(x, day())).map(x => ({ id: x.id, n: `${tgtName(x)}: ${x.illness || x.note || KIND("sick")}` }));
  const kinds = listOf("healthTypes");
  const title = old ? `${T.common.edit}، ${KIND(kind)}` : isC ? "دوره‌ی دارو" : isV ? "مراجعه به دامپزشک" : isS ? "بیماری" : T.health.add.replace("+ ", "");
  const from = h.from || P.get("from"), visit = from && DB.get("health", from);
  shell(title, `<form id="hf" class="card" novalidate>
      ${field(T.health.type, "kind", "", { sel: opts(kinds, kind) })}
      ${canCage ? `<div class="seg" role="group">${[["bird", T.food.forBird], ["cage", T.food.forCage]].map(([k, t]) => `<button type="button" data-a="htgt" data-k="${k}" class="${tgt === k ? "on" : ""}" aria-pressed="${tgt === k}">${esc(t)}</button>`).join("")}</div>` : ""}
      <div class="grid">${tgt === "cage" ? field(T.food.forCage, "cage", "", { sel: opts(listOf("cages"), h.cage, "—"), wide: 1 }) : field(T.bird.pickBird, "bird", "", { sel: opts(birds, h.bird, "—"), wide: 1 })}
        ${isC ? `<label class="f wide"><span>${esc(T.health.medicine)}</span><select name="med">${opts(medsList(), F.med, "—")}<option value="+">+ داروی تازه…</option></select></label>
          <div class="f wide"><span>راه دادن</span><div class="seg" role="group" style="margin:0">${[["water", "در آب"], ["direct", "مستقیم (قطره، دهان)"]].map(([k, t]) => `<button type="button" data-a="hroute" data-k="${k}" class="${F.route === k ? "on" : ""}" aria-pressed="${F.route === k}">${t}</button>`).join("")}</div></div>
          ${field("مقدار", "amount", h.amount || h.dose || "", { ph: F.route === "water" ? "مثلاً ۲ قطره در ۱ لیتر" : "مثلاً ۱ قطره", wide: 1 })}
          ${F.route === "direct" ? field(T.health.perDay, "times", faD(h.times || h.perDay || 1), { num: 1 }) : ""}
          ${dateField(T.health.start, "start", h.start)}${dateField(T.health.end, "end", h.end, { ph: "ادامه دارد" })}
          ${ills.length ? field("برای بیماری", "for", "", { sel: opts(ills, h.for, "—"), wide: 1 }) : ""}`
        : isS ? `${field("بیماری", "illness", h.illness, { wide: 1, ph: "آنچه دیدید یا دامپزشک گفت" })}${dateField(T.health.start, "start", h.start || h.day)}${dateField(T.health.end, "end", h.end, { ph: "هنوز ادامه دارد" })}`
        : `${dateField(T.common.date, "day", h.day)}${kind === "weight" ? field(T.health.weight, "weight", h.weight ? faD(h.weight) : "", { num: 1 }) : ""}${isV ? field("تشخیص", "illness", h.illness, { wide: 1, ph: T.common.optional }) : ""}`}
        ${field(T.common.notes, "note", h.note, { area: 1, wide: 1 })}</div>
      ${isV ? `<div class="f"><span>عکس نسخه</span><div id="hph">${photoStrip(F.photos)}</div><div class="pickph"><label class="btn sm">${esc(T.common.camera)}<input type="file" accept="image/*" capture="environment" data-hp hidden></label><label class="btn sm ghost">${esc(T.common.gallery)}<input type="file" accept="image/*" multiple data-hp hidden></label></div></div>` : ""}
      ${visit ? `<p class="note">از مراجعه‌ی ${dstr(visit.day)} به دامپزشک</p>` : ""}
      ${isC ? `<p class="note">${esc(HELP.health.steps[1])}</p>` : ""}
      <p class="err" id="herr"></p>
      <div class="actions"><button class="btn pri">${esc(T.common.save)}</button><button type="button" class="btn ghost" data-a="back">${esc(T.common.cancel)}</button>${old ? `<button type="button" class="btn danger" data-a="del" data-c="health" data-id="${esc(id)}">${esc(T.common.del)}</button>` : ""}</div>
      ${old && isV ? `<a class="btn wide" href="#/health/new?kind=med&from=${esc(id)}${old.bird ? "&bird=" + esc(old.bird) : ""}">+ دوره‌ی دارو از همین نسخه</a>` : ""}</form>
    ${old && isV ? (() => { const C = DB.all("health").filter(x => x.kind === "med" && x.from === id); return C.length ? `<section class="card"><h2>دوره‌های این نسخه</h2>${C.map(courseRow).join("")}</section>` : ""; })() : ""}
    <p class="note">${esc(HELP.health.tips[0])}</p>`, { back: 1, help: "health" });
  const f = $("#hf"), keep = () => ({ note: f.note.value, bird: f.bird && f.bird.value, cage: f.cage && f.cage.value });
  const redraw = k => { const x = keep(); healthForm(id, P); const g = $("#hf"); g.note.value = x.note; if (g.bird && x.bird) g.bird.value = x.bird; if (g.cage && x.cage) g.cage.value = x.cage; };
  S.hf.redraw = redraw;
  f.kind.onchange = () => { F.kind = f.kind.value; redraw(); };
  if (f.med) f.med.onchange = () => { if (f.med.value === "+") { const nid = quickMed(); F.med = nid || F.med; redraw(); } else F.med = f.med.value; };
  for (const inp of main().querySelectorAll("[data-hp]")) inp.onchange = async e => { for (const fl of e.target.files) { try { F.photos.push(await DB.addPhoto(fl)); } catch {} } $("#hph").innerHTML = photoStrip(F.photos); hydrate($("#hph")); e.target.value = ""; };
  f.onsubmit = e => { e.preventDefault(); const err = $("#herr"), who = tgt === "cage" ? f.cage.value : f.bird.value;
    if (!who) return err.textContent = `${tgt === "cage" ? T.food.forCage : T.bird.pickBird}: ${T.common.required}`;
    const base = { ...(old || {}), bird: tgt === "bird" ? who : "", cage: tgt === "cage" ? who : "", kind, note: f.note.value.trim() };
    if (isC || isS) { const start = readDay(f.start.value, 1), end = readDay(f.end.value);
      if (!start) return err.textContent = `${T.health.start}: ۱۴۰۵/۰۹/۱۹`; if (end === null || (end && end < start)) return err.textContent = `${T.health.end}: ۱۴۰۵/۰۹/۱۹`;
      if (isC) { if (!F.med || F.med === "+") return err.textContent = `${T.health.medicine}: ${T.common.required}`;
        const times = F.route === "direct" ? Math.max(1, Math.round(num(f.times.value)) || 1) : 1;
        DB.save("health", { ...base, med: F.med, route: F.route, amount: f.amount.value.trim(), dose: f.amount.value.trim(), times, perDay: times, start, end: end || 0, day: start, for: f.for ? f.for.value : (old && old.for) || "", from: from || "" }); }
      else DB.save("health", { ...base, illness: f.illness.value.trim(), start, end: end || 0, day: start }); }
    else { const d = readDay(f.day.value, 1); if (!d) return err.textContent = `${T.common.date}: ۱۴۰۵/۰۹/۱۹`;
      const w = kind === "weight" ? num(f.weight.value) : 0; if (kind === "weight" && !(w > 0)) return err.textContent = `${T.health.weight}: ${T.common.required}`;
      DB.save("health", { ...base, day: d, ...(kind === "weight" ? { weight: w } : {}), ...(isV ? { illness: f.illness.value.trim(), photos: F.photos } : {}) }); }
    S.hf = null; toast(T.common.saved); back(); };
}
/* bird page: what is wrong now, which medicines run, and the prescriptions from the vet */
function careCard(b) {
  const I = V2.activeIllness(b), C = V2.activeCourses(b), R = V2.prescriptions(b).filter(r => r.photos.length);
  if (!I.length && !C.length && !R.length) return "";
  return `<section class="card care">${I.length ? `<h2>${esc(T.sick.active)}</h2>${I.map(h => `<a class="row" href="#/health/${esc(h.id)}"><span class="kindic sick">${ico("health")}</span><div class="m"><span class="t">${esc(h.illness || h.note || KIND("sick"))}${h.cage && !h.bird ? `<em class="tag">${esc(nameIn("cages", h.cage))}</em>` : ""}</span><span class="s">${esc(T.sick.start)} ${dstr(h.start || h.day)}${h.end ? `، ${esc(T.sick.end)} ${dstr(h.end)}` : `، ${esc(T.sick.ongoing)}`}</span></div></a>`).join("")}` : ""}
    ${C.length ? `<h2${I.length ? ' style="margin-top:12px"' : ""}>${esc(T.course.active)}</h2>${C.map(courseRow).join("")}` : ""}
    ${R.length ? `<h2 style="margin-top:12px">${esc(T.vet.rxPhotos)}</h2>${R.slice(0, 3).map(r => `<div class="rx"><a class="s" href="#/health/${esc(r.id)}">${dstr(r.day)}${r.illness ? "، " + esc(r.illness) : ""}</a>${photoStrip(r.photos)}</div>`).join("")}` : ""}
    <div class="actions" style="margin-bottom:0"><a class="btn sm ghost" href="#/health/new?kind=sick&bird=${esc(b.id)}">${esc(T.sick.add)}</a><a class="btn sm ghost" href="#/health/new?kind=vet&bird=${esc(b.id)}">${esc(T.vet.add)}</a></div></section>`;
}
const courseRow = h => { const c = B.course(h, day(), DB.all("doses"));
  return `<a class="row" href="#/health/${esc(h.id)}"><span class="kindic med">${ico(h.route === "water" ? "drop" : "pill")}</span><div class="m"><span class="t">${esc(tgtName(h))}، ${esc(medName(h.med))}${c.active ? `<em class="tag care">${esc(T.health.ongoing)}</em>` : c.ended ? `<em class="tag">${esc(T.health.finished)}</em>` : `<em class="tag seed">${dstr(h.start)}</em>`}</span>
    <span class="s">${h.route === "water" ? "در آب" : h.route === "direct" ? `مستقیم، ${faD(h.times || h.perDay || 1)} ${esc(T.common.times)} در روز` : `${faD(h.perDay || 1)} ${esc(T.common.times)} در روز`}${h.amount || h.dose ? "، " + esc(h.amount || h.dose) : ""}، ${range(h)}${c.active && c.left != null ? `، ${faD(c.left)} ${esc(T.health.daysLeft)}` : ""}</span></div></a>`; };

// water: «آب عوض شد» form and a cage's history
function waterForm(P) {
  const cage = P.get("cage") || "";
  if (!S.wf || S.wf.cage !== cage) { const t = V2.waterTonight().find(x => x.cage === cage); S.wf = { cage, rows: t ? t.items.map(x => ({ med: x.med, amount: x.amount })) : [] }; }
  const W = S.wf, rows = () => W.rows.map((r, i) => `<div class="grid wrow" style="grid-template-columns:1fr 1fr auto;align-items:end">
      <label class="f"><span>${esc(T.health.medicine)}</span><select data-w="med" data-i="${i}">${opts(medsList().concat(r.med && !DB.get("meds", r.med) ? [{ id: r.med, n: r.med }] : []), r.med, "—")}</select></label>
      <label class="f"><span>مقدار</span><input data-w="amount" data-i="${i}" value="${esc(r.amount || "")}"></label><button type="button" class="ic" data-a="wdel" data-i="${i}" aria-label="${esc(T.common.del)}">✕</button></div>`).join("");
  shell(`آب عوض شد${cage ? "، " + nameIn("cages", cage) : ""}`, `<form id="wf" class="card" novalidate>
      ${field(T.food.forCage, "cage", "", { sel: opts(listOf("cages"), cage, "—") })}
      <h2 style="margin-top:12px">داروهایی که در آب ریختید</h2><div id="wrows">${rows() || `<p class="note">بدون دارو، فقط آب تازه.</p>`}</div>
      <button type="button" class="btn sm ghost" data-a="wadd">+ داروی دیگر</button>
      ${field(T.common.notes, "note", "", { area: 1 })}<p class="err" id="werr"></p>
      <div class="actions"><button class="btn pri">${esc(T.common.save)}</button><button type="button" class="btn ghost" data-a="back">${esc(T.common.cancel)}</button></div></form>
    <p class="note">ساعت و نام شما خودکار ثبت می‌شود.</p>`, { back: 1 });
  const f = $("#wf"); W.redraw = () => waterForm(new URLSearchParams({ cage: f.cage.value }));
  f.cage.onchange = () => { S.wf = null; go("#/water?cage=" + encodeURIComponent(f.cage.value)); };
  f.oninput = f.onchange = e => { const x = e.target.closest("[data-w]"); if (x) W.rows[+x.dataset.i][x.dataset.w] = x.value; };
  f.onsubmit = e => { e.preventDefault(); if (!f.cage.value) return $("#werr").textContent = `${T.food.forCage}: ${T.common.required}`;
    if (!has("water")) return $("#werr").textContent = "بخش آب هنوز آماده نیست.";
    DB.save("water", { cage: f.cage.value, at: Date.now(), meds: W.rows.filter(r => r.med), note: f.note.value.trim() }); S.wf = null; toast(T.common.saved); go("#/"); };
}
function cageView(cage) {
  const L = allOf("water").filter(w => w.cage === cage).sort((a, b) => (b.at || 0) - (a.at || 0)), t = V2.waterTonight().find(x => x.cage === cage), B0 = aliveIn(cage);
  const C = DB.all("health").filter(h => h.kind === "med" && onDay(h, day()) && (h.cage === cage || B0.some(b => b.id === h.bird)));
  shell(nameIn("cages", cage), `<section class="card"><h2>${esc(T.birds.title)} <small>${faD(B0.length)}</small></h2>${B0.map(birdRow).join("") || `<p class="note">—</p>`}</section>
    <section class="card water"><h2>${ico("drop")} آب امشب</h2>${t && t.items.length ? `<p>امشب در آب بریزید: <b>${t.items.map(x => esc(medName(x.med)) + (x.amount ? ` (${esc(x.amount)})` : "")).join("، ")}</b></p>` : `<p class="note">امشب دارویی در آب نیست؛ فقط آب تازه.</p>`}
      <a class="btn pri wide" href="#/water?cage=${encodeURIComponent(cage)}">آب عوض شد</a></section>
    ${C.length ? `<section class="card"><h2>دوره‌های دارو</h2>${C.map(courseRow).join("")}</section>` : ""}
    <section class="card"><h2>تاریخچه‌ی آب</h2>${L.length ? L.slice(0, 60).map(w => `<div class="row"><span class="kindic water">${ico("drop")}</span><div class="m"><span class="t">${w.meds && w.meds.length ? w.meds.map(x => esc(medName(x.med)) + (x.amount ? ` (${esc(x.amount)})` : "")).join("، ") : "آب تازه، بدون دارو"}</span>
      <span class="s">${dstr(J.dayOf(new Date(w.at)))}، ${hm(w.at)}${w.by ? "، " + esc(userName(w.by)) : ""}${w.note ? "، " + esc(w.note) : ""}</span></div></div>`).join("") : `<p class="note">هنوز ثبت نشده.</p>`}</section>`, { back: 1 });
}
const waterCards = () => { const cages = new Set([...V2.waterTonight().map(x => x.cage)]);
  return [...cages].map(cage => { const t = V2.waterTonight().find(x => x.cage === cage), w = V2.lastWater(cage), today0 = w && J.dayOf(new Date(w.at)) === day();
    return `<section class="card water"><h2>${ico("drop")} آب ${esc(nameIn("cages", cage))}${today0 ? `<em class="tag ok">امروز عوض شد</em>` : ""}</h2>
      <p>امشب در آب بریزید: <b>${t.items.map(x => esc(medName(x.med)) + (x.amount ? ` (${esc(x.amount)})` : "")).join("، ")}</b></p>
      <p class="note">${w ? `آخرین بار: ${when(J.dayOf(new Date(w.at)))}، ${hm(w.at)}${w.by ? "، " + esc(userName(w.by)) : ""}${w.meds && w.meds.length ? "، با " + w.meds.map(x => esc(medName(x.med))).join("، ") : ""}` : "هنوز عوض شدنش ثبت نشده."}</p>
      <div class="actions" style="margin-bottom:0"><a class="btn pri" href="#/water?cage=${encodeURIComponent(cage)}">${ico("drop")} ${esc(T.water.changed)}</a><a class="btn ghost" href="#/cage/${encodeURIComponent(cage)}">${esc(T.water.history)}</a></div></section>`; }).join(""); };

// ---------- people ----------
function peopleView() {
  const u = DB.me(), L = DB.all("users").sort((a, b) => (a.id === u.id ? -1 : b.id === u.id ? 1 : String(a.name).localeCompare(String(b.name), "fa")));
  const lastBy = id => { let m = 0; for (const c of ["birds", "plans", "feeds", "health", "doses"]) for (const r of DB.all(c)) if (r.by === id && (r.u || 0) > m) m = r.u; return m; };
  shell(T.people.title, `<section class="card">${L.map(x => { const t = lastBy(x.id); return `<div class="row"><span class="ph" style="width:42px;height:42px;border-radius:50%;font-weight:800;color:var(--accent)">${esc([...String(x.name)][0] || "؟")}</span>
      <div class="m"><span class="t">${esc(x.name)}${x.id === u.id ? `<em class="tag ok">${esc(T.people.me)}</em>` : ""}${x.off ? `<em class="tag care">${esc(T.people.off)}</em>` : ""}</span><span class="s">${t ? `${esc(T.people.lastSeen)}: ${dstr(J.dayOf(new Date(t)))}، ${hm(t)}` : "&nbsp;"}</span></div>
      <div class="uact"><button class="btn sm ghost" data-a="upass" data-id="${esc(x.id)}">${esc(T.people.changePassword)}</button>${x.id !== u.id && !x.off ? `<button class="btn sm danger" data-a="urm" data-id="${esc(x.id)}">حذف</button>` : ""}</div></div>`; }).join("")}</section>
    <form id="uf" class="card" novalidate autocomplete="off"><h2>${esc(T.people.add)}</h2><div class="grid">${field(T.people.name, "n", "", { auto: "off" })}${field(T.people.password, "p", "", { type: "password", auto: "new-password" })}</div>
      <p class="note">${esc(PASSRULE)}</p><p class="err" id="uerr"></p><button class="btn pri wide">${esc(T.common.add)}</button></form>
    <div class="actions"><button class="btn danger wide" data-a="logout">${esc(T.people.signOut)} (${esc(u.name)})</button></div>`, { help: "people" });
  $("#uf").onsubmit = async e => { e.preventDefault(); const f = e.target, err = $("#uerr");
    if (!f.n.value.trim() || !f.p.value) return err.textContent = `${T.people.name} / ${T.people.password}: ${T.common.required}`;
    if (!DB.passOk(f.p.value)) return err.textContent = PASSRULE;
    const b = f.querySelector("button.pri"); b.disabled = true;
    try { await DB.addUser(f.n.value, f.p.value); f.p.value = ""; toast(T.common.saved); peopleView(); } catch (x) { b.disabled = false; err.textContent = errMsg(x); } };
}

const PASSRULE = "رمز: دست‌کم ۸ نویسه، هم حرف و هم عدد.";
// ---------- sign-in ----------
const errMsg = x => (x && x.message) || T.settings.syncError;
/* the GitHub key is read once from the field and the field is emptied right away, so it never stays in the page */
const takeKey = inp => { const k = inp.value.trim(); inp.value = ""; return k; };
function gateView() {
  if (DB.needsSetup()) return setupView();
  const N = DB.names(), last = lsGet("lastName") || "", pre = N.includes(last) ? last : N.length === 1 ? N[0] : "";
  main().innerHTML = `<div class="gate"><div class="gbox">${mascot("happy")}<h1>${esc(T.app.name)}</h1>
    <p class="note">${esc(T.people.whoAreYou)}</p>
    ${N.length ? `<div class="users">${N.map(n => `<button type="button" class="chip${n === pre ? " on" : ""}" data-a="pickuser" data-n="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}
    <form id="lg" class="card" novalidate>${field(T.people.name, "n", pre, { auto: "username" })}${field(T.people.password, "p", "", { type: "password", auto: "current-password" })}
      <p class="err" id="lerr"></p><button class="btn pri wide">${esc(T.people.signIn)}</button></form>
    <button class="btn ghost sm thm" data-a="theme">${ico("moon")}<span>${esc(T.settings.theme)}</span></button></div></div>`;
  const f = $("#lg"); (pre ? f.p : f.n).focus();
  f.onsubmit = async e => { e.preventDefault(); const err = $("#lerr"), b = f.querySelector("button"); if (!f.n.value.trim() || !f.p.value) return err.textContent = T.common.required;
    b.disabled = true; err.textContent = "";
    try { const u = await DB.login(f.n.value, f.p.value); f.p.value = "";
      if (!u) { b.disabled = false; return err.textContent = T.people.wrong; }
      lsSet("lastName", u.name); lsSet("lastUser", u.id); go("#/"); render(); } catch (x) { b.disabled = false; err.textContent = errMsg(x); } };
}
/* «راه‌اندازی»: only once, by the owner, on the first phone */
function setupView() {
  main().innerHTML = `<div class="gate"><div class="gbox">${mascot("happy")}<h1>راه‌اندازی</h1>
    <p class="note">فقط یک بار: کلید گیت‌هاب را بچسبانید و نام و رمز خودتان را بسازید. بقیه‌ی افراد بعداً فقط با نام و رمز وارد می‌شوند.</p>
    <form id="su" class="card" novalidate autocomplete="off">${field("کلید گیت‌هاب", "k", "", { type: "password", auto: "off" })}
      <p class="note" style="margin-top:-4px">کلید باید روی birds-data و birds اجازه‌ی Contents خواندن و نوشتن داشته باشد.</p>
      ${field(T.people.name, "n", "", { auto: "username" })}${field(T.people.password, "p", "", { type: "password", auto: "new-password" })}
      <p class="note" style="margin-top:-4px">${esc(PASSRULE)}</p>
      <p class="err" id="serr"></p><button class="btn pri wide">راه‌اندازی</button></form>
    <button class="btn ghost sm thm" data-a="theme">${ico("moon")}<span>${esc(T.settings.theme)}</span></button></div></div>`;
  const f = $("#su"); f.k.focus();
  f.onsubmit = async e => { e.preventDefault(); const err = $("#serr"), b = f.querySelector("button");
    if (!f.k.value.trim() || !f.n.value.trim() || !f.p.value) return err.textContent = T.common.required;
    if (!DB.passOk(f.p.value)) return err.textContent = PASSRULE;
    const key = takeKey(f.k); b.disabled = true; err.textContent = "";
    try { const u = await DB.setup(key, f.n.value, f.p.value); f.p.value = ""; lsSet("lastName", u.name); lsSet("lastUser", u.id); go("#/"); render(); }
    catch (x) { b.disabled = false; err.textContent = errMsg(x); } };
}

// ---------- settings ----------
/* «یادآوری‌ها»: this person on/off (the tap itself asks iPhone for permission), how to make it work, and the family's times */
const TIMES_N = [1, 2, 3, 4];
function remindCard() {
  const R = DB.reminders(), M = DB.remindTimes(), st = R.on ? ["روشن، روی همین گوشی", "ok"] : !R.supported ? ["این‌جا اعلان نمی‌آید", "bad"] : R.permission === "denied" ? ["اجازه‌ی اعلان بسته است", "bad"] : ["خاموش", ""];
  const tin = (name, v) => `<input name="${name}" value="${esc(faD(v))}" dir="ltr" inputmode="numeric" maxlength="5" placeholder="۰۸:۰۰" autocomplete="off">`;
  return `<section class="card" id="remind"><h2>یادآوری‌ها</h2>
    <div class="kv"><span>${esc(T.common.at)}</span><b><i class="sdot ${st[1]}"></i> ${st[0]}</b></div>
    <button class="btn wide ${R.on ? "ghost" : "pri"}" data-a="remind" data-k="${R.on ? "0" : "1"}">${R.on ? "خاموش کردن یادآوری روی این گوشی" : "روشن کردن یادآوری روی این گوشی"}</button>
    <p class="err" id="rerr"></p>
    ${!R.supported && !R.homeScreen ? `<div class="steps"><b>در آیفون:</b><ol><li>این صفحه را در Safari باز کنید.</li><li>دکمه‌ی اشتراک‌گذاری (مربع با فلش) را بزنید.</li><li>«Add to Home Screen» را بزنید.</li><li>از آیکون «پرنده‌های من» روی صفحه‌ی اصلی باز کنید و این‌جا یادآوری را روشن کنید.</li></ol></div>` : ""}
    ${R.permission === "denied" && R.supported ? `<div class="steps"><b>باز کردن اجازه در آیفون:</b><ol><li>تنظیمات آیفون ← Notifications</li><li>«پرنده‌های من» را پیدا کنید.</li><li>Allow Notifications را روشن کنید و برنامه را دوباره باز کنید.</li></ol></div>` : ""}
    <p class="note">یادآوری برای نوبت‌های دارو و آب امشب می‌آید. این ساعت‌ها برای همه‌ی خانواده است.</p>
    <form id="rt" novalidate><div class="rtimes">${TIMES_N.map(n => `<div class="rrow"><span>${faD(n)} بار در روز</span><div class="tins">${(M.doses[n] || []).map((t, i) => tin(`d${n}_${i}`, t)).join("")}</div></div>`).join("")}
      <div class="rrow"><span>آب امشب</span><div class="tins">${tin("water", M.water)}</div></div></div>
      <p class="err" id="rterr"></p><button class="btn sm">${esc(T.common.save)} ساعت‌ها</button></form></section>`;
}
/* "8:5", "۸:۰۵", "0805" → "08:05" (24-hour) */
const hhmm = v => { const t = latin(String(v || "")).replace(/[^\d:]/g, ""), m = t.includes(":") ? t.split(":") : [t.slice(0, -2), t.slice(-2)]; return m.length === 2 && m[0] !== "" && m[1] !== "" ? String(+m[0]).padStart(2, "0") + ":" + String(+m[1]).padStart(2, "0") : t; };
function bindRemind() {
  const f = $("#rt"); if (!f) return;
  f.onsubmit = e => { e.preventDefault(); const M = DB.remindTimes(), doses = {}, ok = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    for (const n of TIMES_N) { doses[n] = (M.doses[n] || []).map((_, i) => hhmm(f[`d${n}_${i}`].value)); if (!doses[n].every(ok)) return $("#rterr").textContent = "ساعت را کامل بنویسید، مثل ۰۸:۰۰";
      doses[n].sort(); }
    const water = hhmm(f.water.value); if (!ok(water)) return $("#rterr").textContent = "ساعت آب را کامل بنویسید، مثل ۲۰:۰۰";
    DB.saveRemindTimes({ doses, water }); toast(T.common.saved); settingsView(); };
}
function settingsView() {
  const i = DB.info(), st = SYNC[i.status] || SYNC.local, th = document.documentElement.dataset.theme || "dark";
  shell(T.settings.title, `<section class="card"><h2>${esc(T.settings.theme)}</h2><div class="seg" role="group">${[["dark", "تیره"], ["light", "روشن"]].map(([k, t]) => `<button data-a="theme" data-k="${k}" class="${th === k ? "on" : ""}" aria-pressed="${th === k}">${t}</button>`).join("")}</div></section>
    ${remindCard()}
    <section class="card"><h2>${esc(T.settings.sync)}</h2><div class="kv"><span>${esc(T.common.at)}</span><b><i class="sdot ${st[1]}"></i> ${esc(st[0])}</b></div>
      ${i.lastSync ? `<div class="kv"><span>${esc(T.settings.synced)}</span><b>${dstr(J.dayOf(new Date(i.lastSync)))}، ${hm(+new Date(i.lastSync))}</b></div>` : ""}
      ${i.waiting ? `<div class="kv"><span>${esc(T.today.pending)}</span><b>${faD(i.waiting)}</b></div>` : ""}
      ${i.connected ? `<div class="actions"><button class="btn sm" data-a="syncnow">${esc(T.settings.syncNow)}</button></div>
        <p class="note">گوشی تازه: همین نشانی را باز کنید و با نام و رمز خودتان وارد شوید.</p>` : ""}</section>
    <section class="card"><h2>کلید جدید</h2><p class="note">وقتی کلید گیت‌هاب تمام شد یا عوضش کردید، کلید تازه را این‌جا بچسبانید؛ بقیه‌ی گوشی‌ها لازم نیست کاری کنند.</p>
      <form id="kf" class="grid" style="grid-template-columns:1fr auto;align-items:end" novalidate autocomplete="off">${field("کلید گیت‌هاب", "k", "", { type: "password", auto: "off" })}<button class="btn">${esc(T.common.save)}</button></form><p class="err" id="kerr"></p></section>
    <section class="card"><h2>${esc(T.settings.lists)}</h2>${Object.keys(LK).map(k => `<a class="row" href="#/list/${k}"><div class="m"><span class="t">${esc(LNAME[k])}</span><span class="s">${faD(listOf(k).length)}</span></div></a>`).join("")}</section>
    <section class="card"><h2>${esc(T.settings.backup)}</h2><div class="actions"><button class="btn sm" data-a="export">${esc(T.settings.exportFile)}</button><label class="btn sm ghost">${esc(T.settings.importFile)}<input type="file" accept="application/json,.json" id="imp" hidden></label></div></section>
    <div class="actions"><button class="btn danger wide" data-a="logout">${esc(T.people.signOut)}${DB.me() ? ` (${esc(DB.me().name)})` : ""}</button></div>`,
    { help: "settings", back: 1 });
  bindRemind();
  $("#kf").onsubmit = async e => { e.preventDefault(); const f = e.target, err = $("#kerr"), key = takeKey(f.k); if (!key) return err.textContent = T.common.required;
    const b = f.querySelector("button"); b.disabled = true; err.textContent = "";
    try { await DB.setup(key); toast(T.common.saved); settingsView(); } catch (x) { b.disabled = false; err.textContent = errMsg(x); } };
  $("#imp").onchange = async e => { const fl = e.target.files[0]; if (!fl) return; try { await DB.importAll(fl); toast(T.common.saved); } catch { toast(T.settings.syncError, 1); } settingsView(); };
}
function listView(k) {
  if (!LK[k]) return go("#/settings");
  const L = listOf(k), mine = new Set(own(k).map(x => x.id));
  shell(LNAME[k], `<section class="card">${L.length ? L.map(x => `<div class="row"><div class="m"><span class="t">${esc(x.n)}</span></div><button class="btn sm ghost" data-a="lhide" data-k="${k}" data-id="${esc(x.id)}">${esc(T.common.del)}</button></div>`).join("") : `<p class="empty">${esc(T.common.empty)}</p>`}</section>
    <form id="lf" class="card grid" style="grid-template-columns:1fr auto;align-items:end" novalidate>${field(T.settings.addItem.replace("+ ", ""), "n", "")}<button class="btn pri">${esc(T.common.add)}</button></form>`, { back: 1, help: "settings" });
  void mine;
  $("#lf").onsubmit = e => { e.preventDefault(); const n = e.target.n.value.trim(); if (!n) return; if (listOf(k).some(x => x.n === n)) return toast(n, 1);
    const r = DB.get("lists", k) || { id: k, items: [] }; DB.save("lists", { ...r, id: k, items: [...(r.items || []).filter(x => x.n !== n), { id: "x" + DB.newId(), n }] }); listView(k); };
}

// ---------- taps ----------
function back() { if (history.length > 1) history.back(); else go("#/"); }
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a, id = b.dataset.id;
  switch (a) {
    case "back": S.bfm = S.pt = S.hf = S.mf = S.wf = null; back(); break;
    case "remind": { const on = b.dataset.k === "1", p = DB.setReminders(on); b.disabled = true; // called straight from the tap: iPhone asks for permission here
      try { await p; toast(on ? "یادآوری روشن شد" : "یادآوری خاموش شد"); settingsView(); } catch (x) { settingsView(); const r = $("#rerr"); if (r) r.textContent = errMsg(x); } break; }
    case "htgt": S.hf.tgt = b.dataset.k; S.hf.redraw(); break;
    case "hroute": S.hf.route = b.dataset.k; S.hf.redraw(); break;
    case "pview": photoView(b.dataset.l.split(","), +b.dataset.i); break;
    case "wadd": S.wf.rows.push({ med: "", amount: "" }); S.wf.redraw(); break;
    case "wdel": S.wf.rows.splice(+b.dataset.i, 1); S.wf.redraw(); break;
    case "help": helpSheet(b.dataset.k); break;
    case "theme": { const t = b.dataset.k || (document.documentElement.dataset.theme === "light" ? "dark" : "light"); document.documentElement.dataset.theme = t; lsSet("theme", t);
      try { localStorage.setItem("birds.theme", t); } catch {} $('meta[name="theme-color"]').content = t === "light" ? "#f4f2ea" : "#121a18"; render(); break; }
    case "tick": { const type = b.dataset.type, col = type === "med" ? "doses" : "feeds", ref = b.dataset.ref, slot = +b.dataset.slot;
      if (b.dataset.tick) DB.remove(col, b.dataset.tick); else DB.save(col, { [type === "med" ? "health" : "plan"]: ref, day: day(), slot, at: Date.now(), ...(type === "med" && b.dataset.bird ? { bird: b.dataset.bird } : {}) });
      todayView(); break; }
    case "bsex": S.bf.sex = b.dataset.k; birdsView(); break;
    case "bph": S.bph = b.dataset.k; birdView(location.hash.split("/")[2]); break;
    case "fph": if (confirm(T.common.confirmDel)) { S.bfm.photos.splice(+b.dataset.i, 1); $("#fphs").innerHTML = S.bfm.photos.map((p, i) => `<button type="button" data-a="fph" data-i="${i}"><img data-photo="${esc(p)}" alt=""></button>`).join(""); hydrate($("#fphs")); } break;
    case "ptgt": S.pt.k = b.dataset.k; planForm(location.hash.split("/")[2].split("?")[0], new URLSearchParams(location.hash.split("?")[1] || "")); break;
    case "hk": S.hk = b.dataset.k; healthView(); break;
    case "del": if (confirm(T.common.confirmDel)) { DB.remove(b.dataset.c, id); S.bfm = S.pt = S.hf = null; toast(T.common.deleted); go({ birds: "#/birds", plans: "#/food", health: "#/health", meds: "#/meds" }[b.dataset.c] || "#/"); } break;
    case "upass": { const p = prompt(`${T.people.newPassword}: ${userName(id)}\n${PASSRULE}`); if (!p) break;
      if (!DB.passOk(p)) { toast(PASSRULE, 1); break; } try { await DB.setPassword(id, p); toast(T.common.saved); } catch (x) { toast(errMsg(x), 1); } break; }
    case "urm": if (confirm(`«${userName(id)}» حذف شود؟ دیگر نمی‌تواند وارد شود.`)) { try { await DB.removeUser(id); toast(T.common.deleted); peopleView(); } catch (x) { toast(errMsg(x), 1); } } break;
    case "logout": { const m = DB.me(); if (m) lsSet("lastName", m.name); await DB.logout(); go("#/"); render(); break; }
    case "pickuser": { const f = $("#lg"); f.n.value = b.dataset.n; for (const c of document.querySelectorAll("[data-a=pickuser]")) c.classList.toggle("on", c === b); f.p.focus(); break; }
    case "syncnow": await DB.sync(); settingsView(); break;
    case "export": { const u = URL.createObjectURL(await DB.exportAll()), x = document.createElement("a"); x.href = u; x.download = `birds-${J.str(day()).replace(/\//g, "-")}.json`; x.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); break; }
    case "lhide": { const k = b.dataset.k, r = DB.get("lists", k) || { id: k, items: [] }, items = (r.items || []).filter(x => x.id !== id);
      if ((LISTS[k] || []).some(x => x.id === id)) items.push({ id, n: nameIn(k, id), off: true });
      DB.save("lists", { ...r, id: k, items }); listView(k); break; }
  }
});

// ---------- routes ----------
export function render() {
  const h = location.hash || "#/";
  if (!DB.me()) return gateView();
  const [path, qs] = h.slice(1).split("?"), P = new URLSearchParams(qs || ""), seg = path.split("/").filter(Boolean);
  switch (seg[0]) {
    case undefined: return todayView();
    case "birds": return birdsView();
    case "bird": return seg[1] === "new" || seg[2] === "edit" ? birdForm(seg[1]) : birdView(seg[1]);
    case "food": return foodView();
    case "plan": return planForm(seg[1] || "new", P);
    case "health": return seg[1] ? healthForm(seg[1], P) : healthView();
    case "people": return peopleView();
    case "meds": return medsView();
    case "med": return medForm(seg[1] || "new");
    case "water": return waterForm(P);
    case "cage": return cageView(decodeURIComponent(seg[1] || ""));
    case "settings": return settingsView();
    case "list": return listView(seg[1]);
    default: return todayView();
  }
}
addEventListener("hashchange", () => { const h = location.hash; if (!/^#\/bird\/[^/]+\/edit|^#\/bird\/new/.test(h)) S.bfm = null; if (!/^#\/plan\//.test(h)) S.pt = null; if (!/^#\/health\/./.test(h)) S.hf = null; if (!/^#\/med\//.test(h)) S.mf = null; if (!/^#\/water/.test(h)) S.wf = null; render(); scrollTo(0, 0); });
let rt = 0;
DB.subscribe(w => { if ($("form") && DB.me()) { if (w === "status") { const d = $(".sdot"); if (d) d.className = "sdot " + (SYNC[DB.info().status] || SYNC.local)[1]; } return; } clearTimeout(rt); rt = setTimeout(render, 120); });
(async () => {
  await DB.init(); render();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
window.__birds = { DB, S, render }; // for the tests
