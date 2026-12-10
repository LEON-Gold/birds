// «پرنده‌های من»: pure logic (no DOM, no storage). Days are Jalali day numbers from jalali.js (J.today(), J.parse("1405/09/19")).
//
// Records (every one also has id, u, by; see store.js):
//   birds   { name, species, sex: "m"|"f"|"u", ring, color, hatch (day) , cage, status: "alive"|"sold"|"lost",
//             father, mother (bird ids), notes, photo (photo id), photos: [photo id] }
//   plans   feeding plan for one bird OR one cage: { bird | cage, food, amount, unit, times (a day, ≥1), every (days, ≥1),
//             start (day), end (day, optional), off (paused) }
//   feeds   a tick «داده شد»: { plan, day, slot (0…times-1), at (ms) }  (+ by)
//   health  { bird, kind: "sick"|"vet"|"med"|"weight"|"moult"|"other", day, note,
//             weight (grams, kind "weight"), med (name), dose (text), start, end (days, kind "med"), perDay (doses a day) }
//   doses   a tick for one dose: { health, day, slot (0…perDay-1), at (ms) }  (+ by)
//
// API (for the screens, tab ۰):
//   dueToday(plans, health, feeds, doses, day, birds?) → [{ key, type: "food"|"med", ref (plan or health id), slot, of,
//             bird, cage, label, amount, unit, done, by, at, tick (feed/dose id) }]  food first, then medicine; with birds
//             given, plans and courses of birds that are deleted, missing or not «alive» are left out
//   age(hatch, day) → null | { days, y, m, d }               calendar years/months/days since hatching
//   course(h, day, doses?) → { days, day (1-based, 0 before start), left (days after today), active, ended, upcoming,
//             doses: total doses of the course, given: ticks so far (when doses passed), open }
//             open (no end date): days/doses = so far, left = null, never ended, active from the start on
//   family(birds, id) → { father, mother, children: [], siblings: [] }      (bird records or null)
//   weights(health, bird) → [{ day, w, diff }] oldest first (diff = change since the previous weighing)
//   lastWeight(health, bird) → { day, w } | null
//   find(birds, { q, species, cage, sex, status }) → birds sorted by name; q matches name, ring, color, notes
//   healthOf(health, bird) → that bird's events, newest first
//   planFor(plans, bird) → the bird's own plans and its cage's plans that are not paused
import * as J from "./jalali.js";

const norm = s => String(s ?? "").trim().toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[۰-۹]/g, c => "۰۱۲۳۴۵۶۷۸۹".indexOf(c));
const n1 = v => Math.max(1, Math.round(+v || 1));

/** is a plan or a course on for day d */
const planOn = (p, d) => !p.off && (p.start || 0) <= d && (!p.end || d <= p.end) && (d - (p.start || d)) % n1(p.every) === 0;
const medOn = (h, d) => h.kind === "med" && !!h.start && h.start <= d && (!h.end || d <= h.end);

export function dueToday(plans, health, feeds, doses, day, birds) {
  // with birds given: a bird counts only when its record is there, not deleted, and «alive» (no status = alive)
  const B = birds ? new Map(birds.map(b => [b.id, b])) : null, alive = id => { if (!B || !id) return true; const b = B.get(id); return !!b && !b.del && (b.status || "alive") === "alive"; };
  const tick = (L, f, ref, slot) => L.find(t => !t.del && t[f] === ref && t.day === day && (t.slot || 0) === slot);
  const out = [];
  for (const p of plans) { if (p.del || !planOn(p, day) || (p.bird && !alive(p.bird))) continue;
    const of = n1(p.times);
    for (let s = 0; s < of; s++) { const t = tick(feeds, "plan", p.id, s);
      out.push({ key: `f:${p.id}:${s}`, type: "food", ref: p.id, slot: s, of, bird: p.bird || "", cage: p.cage || "", label: p.food || "", amount: p.amount ?? "", unit: p.unit || "",
        done: !!t, by: t ? t.by || "" : "", at: t ? t.at || t.u || 0 : 0, tick: t ? t.id : "" }); } }
  for (const h of health) { if (h.del || !medOn(h, day) || !alive(h.bird)) continue;
    const of = n1(h.perDay);
    for (let s = 0; s < of; s++) { const t = tick(doses, "health", h.id, s);
      out.push({ key: `m:${h.id}:${s}`, type: "med", ref: h.id, slot: s, of, bird: h.bird || "", cage: "", label: h.med || "", amount: h.dose || "", unit: "",
        done: !!t, by: t ? t.by || "" : "", at: t ? t.at || t.u || 0 : 0, tick: t ? t.id : "" }); } }
  return out;
}

export function age(hatch, day) {
  if (!hatch || !day || day < hatch) return null;
  const [y1, m1, d1] = J.d2j(hatch), [y2, m2, d2] = J.d2j(day);
  let y = y2 - y1, m = m2 - m1, d = d2 - d1;
  if (d < 0) { m--; const [py, pm] = m2 === 1 ? [y2 - 1, 12] : [y2, m2 - 1]; d += J.j2d(y2, m2, 1) - J.j2d(py, pm, 1); }
  if (m < 0) { y--; m += 12; }
  return { days: day - hatch, y, m, d };
}

export function course(h, day, doses) {
  const s = h.start || 0, per = n1(h.perDay);
  if (s && !h.end) { // no end date: runs until someone sets one; counted so far, nothing «left», never ended
    const days = day >= s ? day - s + 1 : 0, o = { days, day: days, left: null, open: true, active: day >= s, ended: false, upcoming: day < s, doses: days * per };
    if (doses) o.given = doses.filter(t => !t.del && t.health === h.id).length;
    return o; }
  const e = h.end || s, days = s ? e - s + 1 : 0;
  const o = { days, day: s && day >= s ? Math.min(day - s + 1, days) : 0, left: s ? Math.max(0, e - Math.max(day, s - 1)) : 0,
    active: !!s && s <= day && day <= e, ended: !!s && day > e, upcoming: !!s && day < s, doses: days * per, open: false };
  if (doses) o.given = doses.filter(t => !t.del && t.health === h.id).length;
  return o;
}

export function family(birds, id) {
  const L = birds.filter(b => !b.del), by = new Map(L.map(b => [b.id, b])), b = by.get(id);
  if (!b) return { father: null, mother: null, children: [], siblings: [] };
  return { father: by.get(b.father) || null, mother: by.get(b.mother) || null,
    children: L.filter(x => x.id !== id && (x.father === id || x.mother === id)),
    siblings: L.filter(x => x.id !== id && ((b.father && x.father === b.father) || (b.mother && x.mother === b.mother))) };
}

export function weights(health, bird) {
  const L = health.filter(h => !h.del && h.bird === bird && h.kind === "weight" && +h.weight > 0 && h.day)
    .sort((a, b) => a.day - b.day || (a.u || 0) - (b.u || 0));
  return L.map((h, i) => ({ day: h.day, w: +h.weight, diff: i ? Math.round((+h.weight - +L[i - 1].weight) * 10) / 10 : 0 }));
}
export const lastWeight = (health, bird) => { const W = weights(health, bird); return W.length ? { day: W[W.length - 1].day, w: W[W.length - 1].w } : null; };

export function find(birds, f = {}) {
  const q = norm(f.q);
  return birds.filter(b => !b.del && (!f.species || b.species === f.species) && (!f.cage || b.cage === f.cage) && (!f.sex || (b.sex || "u") === f.sex)
      && (!f.status || (b.status || "alive") === f.status) && (!q || [b.name, b.ring, b.color, b.notes].some(x => norm(x).includes(q))))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "fa", { numeric: true }));
}
export const healthOf = (health, bird) => health.filter(h => !h.del && h.bird === bird).sort((a, b) => (b.day || b.start || 0) - (a.day || a.start || 0) || (b.u || 0) - (a.u || 0));
export function planFor(plans, bird) { const b = bird || {}; return plans.filter(p => !p.del && !p.off && ((p.bird && p.bird === b.id) || (p.cage && b.cage && p.cage === b.cage))); }
