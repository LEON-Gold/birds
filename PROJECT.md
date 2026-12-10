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

## v2: medicines, prescriptions, water (owner 2026-12-10)

The owner's words: record their medicines; when they go to the vet, attach a photo of the prescription; record when the water
is changed and which medicines went into it the night before, so he knows which medicine to pour; record illnesses, so he
knows which bird gets which medicine and when.

1. **Medicine cabinet («داروها»)**: collection `meds` {id, n (name), form (قطره/پودر/قرص/شربت/پماد/سایر), note, photo?}.
   Health forms pick a medicine from here, or add a new one on the spot.
2. **Vet visit + prescription**: a health event of kind `vet` gets `photos: [..]` (camera or gallery, one or more), plus
   `illness` (free text) and the courses started from it (`from: <event id>` on each course).
3. **Illness («بیماری»)**: a health event of kind `sick` {bird or cage, illness, start, end?}. A course can point to it (`for`).
4. **Medicine course**, extended: `med` (id in meds), `route`: `water` (in the drinking water) or `direct` (dropped/given by
   hand), `target`: a bird id or a cage, `amount` (free text such as «۲ قطره در ۱ لیتر»), `times` per day, start, end?.
5. **Water («آب»)**: collection `water` {id, cage, at (ms), by, meds: [{med, amount}], note}. One record each time a cage's
   water is changed.
   - **Tonight's water**, per cage: the `water` courses active for that cage, or for any living bird in it, on that day.
     Shown as «امشب در آب قفس X بریزید: …».
   - Shown on «امروز» with a button «آب عوض شد». It records a `water` row with those medicines pre-filled and editable.
   - **Last water change** per cage: when it was, who changed it and what went in.
6. **«امروز»** adds: tonight's water per cage, plus the `direct` doses due (already there).
   The bird page adds: active illness + courses + prescription photos.

No doses or medical advice come from the app: every amount is typed by the owner's people.
