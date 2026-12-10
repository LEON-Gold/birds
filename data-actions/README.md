# birds-data actions: reminders («یادآوری»)

These files go to the root of the private repo LEON-Gold/birds-data (next to db.json).

- `.github/workflows/reminders.yml` runs `node notify.mjs` every 15 minutes (and by hand: Actions → reminders → Run).
- `notify.mjs` works out the doses and the water that came due in the last hour (Tehran time) and are not done yet. It sends a web push to every phone in `subs`, skipping people who turned reminders off. `sent.json` stops repeats. Phones whose subscription is gone are removed from db.json.
- `webpush.mjs` does the push itself with Node's crypto (VAPID + aes128gcm), so nothing has to be installed.
- `lib/` holds copies of `app/js/birds.js` and `jalali.js`. Copy them again whenever birds.js changes.
- Needs one secret: `VAPID_PRIVATE` (Settings → Secrets → Actions). The public half is in `notify.mjs` and in `app/js/store.js`.
- Test: `node data-actions/test.mjs` (fake db.json + a push-service stand-in that checks the signature and decrypts).
