# My Birds («پرنده‌های من»)

The owner's app for keeping track of his birds. Opened 2026-12-10.
Owner's choice: **bird register** + **food & health**, for **several people together** (their phones share one set of data).

## What it does (v1)

1. **Birds («پرنده‌ها»)**: a list with a photo per bird. Each bird has: name, species/breed (نژاد), sex (نر/ماده/نامشخص),
   ring number (حلقه), colour, hatch date (or age), father/mother (other birds), cage/place (قفس), status
   (زنده/فروخته/از دست رفته), notes, and more photos. Search and filter by species, cage and sex.
2. **Food («غذا»)**: a feeding plan per bird or per cage (what, how much, how often). A daily list of what is due today that
   anyone can tick («داده شد»), with who and when.
3. **Health («سلامت»)**: health events per bird (sick, vet visit, medicine course, weight, moult, other). A medicine course
   has a start, an end and doses per day; doses show up in the daily list. Weight over time.
4. **Today («امروز»)**: the home page. Food and medicine due today, done or not, and the latest health notes.
5. **People («افراد»)**: several users by name + password; everyone sees and edits everything; each change keeps who made it.

No business claims and no medical advice in the app. Species and food names are plain labels the owner can add to.

## How it is built

- Plain HTML/CSS/ES modules in `app/`, no build step, mobile-first (390 px, dark), Persian RTL, Jalali dates.
  It works offline and is installable on iPhone (PWA).
- Data: same pattern as Vellor's `js/store.js`. IndexedDB on each device, plus sync through one JSON file in a
  **private** GitHub repo. Newer record wins, deletes leave tombstones, photos are separate files.
- Collections: `birds`, `plans` (feeding plans), `feeds` (feeding ticks), `health` (events + medicine courses),
  `doses` (dose ticks), `users`, `settings`, `lists` (species, foods, cages, medicines).
  Every record has `{ id, u (changed at, ms), by (user), del? }`.
- Publishing (GitHub Pages) and creating the GitHub repos wait for the owner's «تایید».

## Files and who owns them

| File | Tab |
|---|---|
| `app/js/store.js`, `app/js/jalali.js`, `app/js/birds.js` (pure logic: due today, age, medicine course days, family) | ۱ منطق |
| `app/index.html`, `app/css/app.css`, `app/js/app.js` (screens), `app/sw.js`, `app/manifest.webmanifest`, icons | ۰ طراحی |
| `app/js/text.js` (Persian labels, default lists, help text) | ۳ محتوا |
| `app/tests/*` | ۲ تست |

Git: each tab adds and commits only its own files. LEON CODER merges and publishes on «تایید».
