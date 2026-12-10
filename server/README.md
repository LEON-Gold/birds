# «پرنده‌های من» server

One Node process (no npm packages): serves `app/` and the API under `/api/` (see the top of `index.mjs`).

- Run here: `node server/index.mjs` → http://localhost:3000 (data in `./data/`, never in git).
- Env: `PORT` (default 3000), `DATA_DIR` (default `./data`; on Liara the disk `data` mounted at `/data`).
- Backup: copy the whole data dir (`db.json`, `auth.json`, `photos/`). `db.json` and `auth.json` are written atomically.
- Liara (not deployed yet, waits for the owner's «تایید» and his domain): `liara.json` at the repo root, docker platform,
  `server/Dockerfile`, disk `data` → `/data`. Make the disk first (`liara disk create --app birds --name data --size 1`),
  then `liara deploy` from the repo root, then point `birds.<domain>` at the app.
