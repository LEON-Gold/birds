// Persian (Jalali) calendar: day numbers <-> dates. Days are counted as Julian Day Numbers so periods are plain integer ranges.
const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
const div = (a, b) => ~~(a / b), mod = (a, b) => a - ~~(a / b) * b;

function jalCal(jy) {
  let leapJ = -14, jp = BREAKS[0], jump = 0;
  for (let i = 1; i < BREAKS.length; i++) {
    const jm = BREAKS[i]; jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4); jp = jm;
  }
  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ++;
  const gy = jy + 621, leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4); if (leap === -1) leap = 4;
  return { leap, gy, march: 20 + leapJ - leapG };
}
function g2d(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
}
function d2g(jdn) {
  let j = 4 * jdn + 139361631; j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308, gd = div(mod(i, 153), 5) + 1, gm = mod(div(i, 153), 12) + 1;
  return [div(j, 1461) - 100100 + div(8 - gm, 6), gm, gd];
}
export function j2d(jy, jm, jd) { const r = jalCal(jy); return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1; }
export function d2j(jdn) {
  const gy = d2g(jdn)[0]; let jy = gy - 621; const r = jalCal(jy); let k = jdn - g2d(gy, 3, r.march);
  if (k >= 0) { if (k <= 185) return [jy, 1 + div(k, 31), mod(k, 31) + 1]; k -= 186; }
  else { jy--; k += 179; if (r.leap === 1) k++; }
  return [jy, 7 + div(k, 30), mod(k, 30) + 1];
}
export const dayOf = (date = new Date()) => g2d(date.getFullYear(), date.getMonth() + 1, date.getDate());
export const today = () => dayOf(new Date());
export const MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
export const WEEKDAYS = ["دوشنبه", "سه‌شنبه", "چهارشنبه", "پنج‌شنبه", "جمعه", "شنبه", "یکشنبه"]; // index = jdn % 7
const pad = n => String(n).padStart(2, "0");
/** "1405/09/08" (Latin digits; the UI turns them Persian) */
export function str(d) { const [y, m, dd] = d2j(d); return `${y}/${pad(m)}/${pad(dd)}`; }
export function parse(s) {
  const p = String(s || "").replace(/[۰-۹]/g, c => "۰۱۲۳۴۵۶۷۸۹".indexOf(c)).split(/\D+/).filter(Boolean).map(Number);
  if (p.length !== 3 || p[0] < 1300 || p[0] > 1500 || p[1] < 1 || p[1] > 12 || p[2] < 1 || p[2] > 31) return null;
  return j2d(p[0], p[1], p[2]);
}
/** the week that holds day d, Saturday to Friday */
export const weekStart = d => d - mod(d + 2, 7);
export function monthRange(d) { const [y, m] = d2j(d); const s = j2d(y, m, 1), e = (m === 12 ? j2d(y + 1, 1, 1) : j2d(y, m + 1, 1)) - 1; return [s, e]; }
export const longStr = d => { const [y, m, dd] = d2j(d); return `${WEEKDAYS[mod(d, 7)]} ${dd} ${MONTHS[m - 1]} ${y}`; };
