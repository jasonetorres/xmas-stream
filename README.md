# xmas-stream

Landing page and sponsor portal for Jason Torres' Christmas Birthday Livestream (Friday, Dec 18, 2026, 2:00–8:00 PM ET). The public page lives in `public/`. Companies that want to sponsor get `/sponsor`. Each sponsor opens `/portal?s=<slug>` with their own access code. Jason runs the show from `/admin` with `ADMIN_CODE`.

## How this deploys

Unkey Compute builds the `Dockerfile` and runs the container. A push to `main` redeploys production. Any other branch gets a preview URL. The app has to listen on the `PORT` Unkey injects (default 8080). The image command is `node server/index.js` with the SQLite flag. Leave that command as the image default.

Unkey's disk does not last. `/tmp` is a small memory scratch space, and `/data` exists only if you turn on ephemeral storage. Nothing on either survives a restart, a new deployment, or a preview going to sleep (previews shut down after an hour with no requests). Two replicas would also each have their own disk. Bookings cannot live in the container.

Production should use Postgres via `DATABASE_URL`. Without it, the portal still runs (handy for a preview) and keeps a SQLite file until that instance is replaced. The admin page says so when it is in that mode.

`GET /health` returns `ok` and does not touch the database. If you set a health check in the Unkey runtime settings, use that path. A probe that depends on the database will restart the app whenever the database blips.

## Environment

Set these in the Unkey environment (production and preview are separate). Mark the secrets write-only.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Production | Postgres connection string, for example `postgres://user:pass@host:5432/xmas?sslmode=require`. This is what makes bookings and logos survive a deploy. |
| `SESSION_SECRET` | With `DATABASE_URL` | At least 16 characters. Signs the login cookie and encrypts invite codes. Changing it logs everyone out and makes old links unreadable until you generate new ones. |
| `ADMIN_CODE` | Production | Jason's login for `/admin`. Any characters. The server trims spaces and one pair of wrapping quotes. Not the sponsor code. |
| `SPONSOR_CODE` | No | Optional fallback while sponsors switch to their own codes. Any characters, different from `ADMIN_CODE`. Each sponsor’s real code is random, stored hashed in the database, and shown on the admin desk. |
| `APP_BASE_URL` | No | Public origin for copied invite links, such as `https://jetdemo-xmas-stream-jetbrain.unkey.app`. When unset, links use the request host. |
| `DATA_DIR` | No | SQLite directory when `DATABASE_URL` is unset. Defaults to `/tmp/xmas-stream`. |
| `PORT` | Injected | Unkey sets this. Local default is 8080. |
| `TILTIFY_CLIENT_ID` | Production | Tiltify app client id. With the secret, the server asks Tiltify for a public token and caches it until it expires. |
| `TILTIFY_CLIENT_SECRET` | Production | Tiltify app client secret. Write-only. The server never logs it or sends it to the browser. |
| `TILTIFY_CAMPAIGN_ID` | Production | Tiltify campaign id. The raised total and goal come from that campaign. |
| `TILTIFY_TOKEN` | No | Optional bearer token. When set, it is used instead of the client-credentials exchange. |

`GET /health` reports `adminCodeSet` and `sponsorCodeSet` as true or false. It never includes the codes. Unkey applies environment variables on the next deployment, so after changing either code, redeploy. If a code is missing, the login page says so instead of pretending the password was wrong.

Keep production at one replica unless `DATABASE_URL` is set. With Postgres, more than one replica is fine. Booking writes take a transaction lock so two sponsors can't grab the same block.

## Run locally

```bash
npm install
npm test
ADMIN_CODE=local-admin-code SPONSOR_CODE=local-sponsor-code SESSION_SECRET=local-session-secret npm start
```

Open [http://localhost:8080](http://localhost:8080), [http://localhost:8080/portal](http://localhost:8080/portal), and [http://localhost:8080/admin](http://localhost:8080/admin). Sponsors pick their name, then enter the access code from the admin desk (or `local-sponsor-code` while that fallback is set). Jason uses `local-admin-code`.

To print every current sponsor code once, from a machine that should see them:

```bash
curl -s https://jetdemo-xmas-stream-jetbrain.unkey.app/admin/api/sponsor-codes \
  -H "x-admin-code: YOUR_ADMIN_CODE"
```

The header is the only way in. A wrong or missing code returns 401. An admin browser session is not enough. The JSON is `{ "sponsors": [{ "slug", "name", "code" }] }`. `/health` still reports only whether the env codes are set.

Docker, same contract Unkey uses:

```bash
docker build -t xmas-stream .
docker run --rm -p 8080:8080 -e ADMIN_CODE=local-admin-code -e SPONSOR_CODE=local-sponsor-code -e SESSION_SECRET=local-session-secret xmas-stream
```

## Portal rules

The grid is every half hour from 2:00 PM to 8:00 PM ET. Platinum books 1 hour (two blocks). Gold books 30 minutes. A block that overlaps someone else is refused. Jason can override from the admin desk, which clears the other booking. Silver and Community don't book time. They still send assets.

Assets are due Friday, Nov 20, 2026. Everyone sends a logo, a website, talking points, an X handle, and a credit line. Logo files and the websites on file are listed in `docs/sponsors.md`. Platinum, Gold, and prize sponsors also send prize details and shipping. Silver and Community are cash for freeCodeCamp, so their form stops there. The desk shows how many of those fields are in.

Seeded sponsors: Laravel, Unkey ($5,000 cash), and Mux (Platinum), Coder ($1,000 cash), Level Up Financial Planning (slug `luke`, Lucas Casarez, CFP®, @LukeCFPLevelUp, no earlier than 2:00 PM ET), WeMakeDevs (slug `kunal`, contact Kunal, @kunalstwt), Tighten, and Temporal ($1,500 cash) (Gold), CodeRabbit, RenderATL, and Resend ($500 cash) (Silver), and Infinite Red (slug `infinite-red`, $350 donation) and Torc (slug `torc`, Randstad mark, two $100 Amazon gift cards) (Community). Committed sponsor cash is $8,350 (Unkey $5,000, Temporal $1,500, Coder $1,000, Resend $500, Infinite Red $350) and is not part of the public raised total. A Unkey row still listing $3,000 cash is updated on startup. A Torc row still marked Silver is confirmed as Community on startup. The logo and prize stay, and the gift cards stay in the giveaway. Mux’s contact is Dave Kiss. The prize is an Apple Mac mini (M6): 12-core M6, 32GB RAM, 512GB SSD, edited in Prize or cash. A Mux row still listing a streaming gear bundle is updated on startup. Resend’s contact is Christina. Temporal’s 30-minute Gold block is unassigned until someone books a time. RenderATL’s giveaway is one all-access ticket. A RenderATL row still marked prize is confirmed as Silver on startup. A Kunal row is renamed to WeMakeDevs on startup and keeps its slug. Tighten's mark and wordmark are already on file. The public pages use the official wordmark. WeMakeDevs, Mux, and Level Up Financial Planning use their dark wordmarks on the light public pages. Unkey, Coder, and CodeRabbit stay on a dark chip because those files are white. Torc’s logo is the Randstad mark on purpose. Resend uses the official white wordmark from its brand kit. A missing seed sponsor is added on startup with its own access code. A website or name someone already saved is left alone.

## The public page

`/guests` is the 30-minute guest schedule, 12 slots from 2:00–8:00 PM ET. Requests are open and close Tuesday, Dec 15. The homepage links there with “Grab a guest slot.” Requests stay pending until Jason approves them on `/admin/guests`. No email is sent. The admin page has copyable confirmation text, a calendar file, and the StreamYard guest link. Approved guests are told they get the join link by email before the stream.

`/admin/giveaways` is the name-picker desk. Drafts start closed. `/enter` lists only drawings that are open, and `/enter/<slug>` is one drawing. `/draw/<slug>` is the admin draw screen. A scripted giveaway never takes public entries. `/overlays` is the StreamYard pack. `/enter` is the giveaway, open to US residents only. `/rules` is the official rules. `/draw` is the admin drawing. `/live/goal`, `/live/alerts`, `/live/ticker`, and `/live/up-next` are screen-share boards. See `docs/overlays.md`. Set `TILTIFY_CLIENT_ID` and `TILTIFY_CLIENT_SECRET` (or `TILTIFY_TOKEN`) for the live Tiltify total. Without those, or if Tiltify does not answer, every raised total is $0. Sponsor cash is never added in.

## VideoRC banner

`/admin` has a download for `videorc-banner.zip`. In VideoRC, use Assets → Banners → Import HTML and choose the unzipped `videorc-banner` folder. Videorc copies it to `~/Library/Application Support/Videorc/Banners/<uuid>.overlay`. From this repo, keep that copy current with:

```
node scripts/videorc-helper.mjs --dir "<that folder>"
```

The helper polls the live goal every 3 seconds and writes `live.json` in the overlay folder. Add `--sound <name>` to play a VideoRC soundboard sound on each new donation, when Remote control is on. `--fake` writes test donations instead of calling the site.

`/` is the stream hub: Friday, December 18, 2026, 2:00–8:00 PM ET, the sponsor lineup, and one game per hour. The public hours are plain cards: The Price Is Merry, Holiday Family Feud, Wheel of Winter, Deal or No Sleigh, North Pole Password, and Christmas Millionaire. They do not link to Game Night. Jason’s controls live on `/admin` after `ADMIN_CODE`: `GAME_NIGHT_URL` (default `https://chrisstmass.vercel.app`) at `/stream`, `/stream/display`, each `/games/<id>` host page, and `/hostjt` for Millionaire. Call Santa is a small link to findsanta.vercel.app. `/sponsor` is the one-pager to send a company. No tier has a spot cap, so Platinum, Gold, Silver, and Community all stay open. Platinum still books a 1-hour block and Gold still books 30 minutes. `server/campaign.js` holds the $10,000 goal. The raised amount comes only from Tiltify. The donate button uses `tiltifyUrl` (https://tilt.fyi/9va4uz7GEn). Sponsor login is a small link to `/portal`. `/admin` is not linked from the public page.
