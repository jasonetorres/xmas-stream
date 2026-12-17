import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createApp } from "../server/app.js";
import { MIN_FILL_MS, seedGiveaways } from "../server/picker.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("giveaway name picker guardrails, draw, and scripted rounds", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };

  const seeded = await app.db.get("SELECT slug, status, scripted, title FROM giveaways WHERE slug = ?", ["drawing-2"]);
  assert.equal(seeded.status, "draft");
  assert.equal(Number(seeded.scripted), 1);
  assert.equal(seeded.title, "Giveaway");
  const practiceRound = await app.db.get("SELECT title, status, kind FROM giveaways WHERE slug = ?", ["drawing-1"]);
  assert.equal(practiceRound.title, "Test drawing");
  assert.equal(practiceRound.status, "open");
  assert.equal(practiceRound.kind, "practice");
  const air = await app.db.get("SELECT slug, title, prize FROM giveaways WHERE slug = ?", ["laravel-macbook"]);
  assert.equal(air.slug, "laravel-macbook");
  assert.equal(air.title, "15-inch MacBook Air from Laravel");
  assert.equal(air.prize, "Brand-new 15-inch MacBook Air");
  await app.db.run("UPDATE giveaways SET title = ?, prize = ? WHERE slug = ?", ["MacBook Pro from Laravel", "New MacBook Pro", "laravel-macbook"]);
  await seedGiveaways(app.db);
  const tuned = await app.db.get("SELECT slug, title, prize FROM giveaways WHERE slug = ?", ["laravel-macbook"]);
  assert.equal(tuned.slug, "laravel-macbook");
  assert.equal(tuned.title, "15-inch MacBook Air from Laravel");
  assert.equal(tuned.prize, "Brand-new 15-inch MacBook Air");
  const mux = await app.db.get("SELECT winners_count, prize, status FROM giveaways WHERE slug = ?", ["mux-mac-mini"]);
  assert.equal(mux.prize, "Apple Mac mini (M6)");
  assert.equal(Number(mux.winners_count), 1);
  assert.equal(mux.status, "draft");
  const keys = await app.db.get("SELECT winners_count, title FROM giveaways WHERE slug = ?", ["wemakedevs-keychron"]);
  assert.equal(Number(keys.winners_count), 5);
  assert.equal(keys.title, "5 Keychron keyboards from WeMakeDevs");
  const cards = await app.db.get("SELECT winners_count, prize, title FROM giveaways WHERE slug = ?", ["torc-amazon"]);
  assert.equal(cards.prize, "Two $100 Amazon gift cards");
  assert.equal(cards.title, "2 × $100 Amazon gift cards from Torc");
  assert.equal(Number(cards.winners_count), 2);

  const closed = await fetch(`${base}/enter/mux-mac-mini`, {
    method: "POST",
    headers: origin,
    body: "giveaway=mux-mac-mini&name=Ada Lovelace&email=ada@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=bad",
    redirect: "manual",
  });
  assert.equal(closed.status, 303);
  assert.match(decodeURIComponent(closed.headers.get("location")), /isn’t open/);

  const scripted = await fetch(`${base}/enter/drawing-2`, {
    method: "POST",
    headers: origin,
    body: "giveaway=drawing-2&name=Ada Lovelace&email=ada@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=bad",
    redirect: "manual",
  });
  assert.match(decodeURIComponent(scripted.headers.get("location")), /isn’t open/);

  const login = await fetch(`${base}/admin/login`, {
    method: "POST",
    headers: origin,
    body: "code=admin-test-code",
    redirect: "manual",
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const admin = await (await fetch(`${base}/admin/giveaways`, { headers: { cookie } })).text();
  assert.match(admin, /drawing-2/);
  assert.match(admin, /Scripted/);
  assert.match(admin, /href="\/admin\/giveaways\/drawing-2"/);
  assert.match(admin, /Mac mini \(M6\) from Mux/);

  const created = await fetch(`${base}/admin/giveaways`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: "title=Curl+Cup&sponsor=Test&prize=Mug&winners_count=1",
    redirect: "manual",
  });
  assert.equal(created.status, 303);
  const cup = await app.db.get("SELECT id, slug FROM giveaways WHERE title = ?", ["Curl Cup"]);
  assert.equal(cup.slug, "curl-cup");
  await fetch(`${base}/admin/giveaways/open`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: `id=${cup.id}`,
    redirect: "manual",
  });

  const form = await (await fetch(`${base}/enter/curl-cup`)).text();
  assert.match(form, /Curl Cup/);
  assert.match(form, /name="us"/);
  assert.match(form, /name="adult"/);
  assert.match(form, /I am 18 or older/);
  assert.match(form, /No purchase necessary/);
  const token = /name="form_token" value="([^"]+)"/.exec(form)[1];
  const tooFast = await fetch(`${base}/enter/curl-cup`, {
    method: "POST",
    headers: origin,
    body: `giveaway=curl-cup&name=Ada Lovelace&email=ada@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`,
    redirect: "manual",
  });
  assert.match(decodeURIComponent(tooFast.headers.get("location")), /too fast|expired/i);

  await wait(MIN_FILL_MS + 200);
  const post = (body, ip = "203.0.113.10") => fetch(`${base}/enter/curl-cup`, {
    method: "POST",
    headers: { ...origin, "x-forwarded-for": ip },
    body,
    redirect: "manual",
  });
  const ok = await post(`giveaway=curl-cup&name=Ada Lovelace&email=Ada%40Example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`);
  assert.match(ok.headers.get("location"), /saved=1/);
  const dup = await post(`giveaway=curl-cup&name=Ada Lovelace&email=ada%2Btag@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`);
  assert.match(decodeURIComponent(dup.headers.get("location")), /already entered/i);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?", [cup.id])).n), 1);

  const honey = await post(`giveaway=curl-cup&name=Bot Person&email=bot@example.com&us=yes&adult=yes&sponsors=yes&release=yes&company_site=spam&form_token=${encodeURIComponent(token)}`);
  assert.match(honey.headers.get("location"), /saved=1/);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE email = ?", ["bot@example.com"])).n), 0);

  const trash = await post(`giveaway=curl-cup&name=Temp User&email=temp@mailinator.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`);
  assert.match(decodeURIComponent(trash.headers.get("location")), /regular email/i);

  const swear = await post(`giveaway=curl-cup&name=Oh Shit&email=swear@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`);
  assert.match(decodeURIComponent(swear.headers.get("location")), /on stream/i);

  await fetch(`${base}/admin/giveaways/close`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: `id=${cup.id}`,
    redirect: "manual",
  });
  const shut = await post(`giveaway=curl-cup&name=Bea Hopper&email=bea@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`, "203.0.113.12");
  assert.match(decodeURIComponent(shut.headers.get("location")), /isn’t open/);
  await fetch(`${base}/admin/giveaways/open`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: `id=${cup.id}`,
    redirect: "manual",
  });

  const second = await post(`giveaway=curl-cup&name=Grace Hopper&email=grace@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`, "203.0.113.11");
  assert.match(second.headers.get("location"), /saved=1/);

  const gmail = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["mux-mac-mini"]);
  await fetch(`${base}/admin/giveaways/open`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: `id=${gmail.id}`,
    redirect: "manual",
  });
  const muxForm = await (await fetch(`${base}/enter/mux-mac-mini`)).text();
  const muxToken = /name="form_token" value="([^"]+)"/.exec(muxForm)[1];
  await wait(MIN_FILL_MS + 200);
  const dotted = await fetch(`${base}/enter/mux-mac-mini`, {
    method: "POST",
    headers: { ...origin, "x-forwarded-for": "203.0.113.20" },
    body: `giveaway=mux-mac-mini&name=Jane Doe&email=jane.doe%2Bstream@gmail.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(muxToken)}`,
    redirect: "manual",
  });
  assert.match(dotted.headers.get("location"), /saved=1/);
  const dottedAgain = await fetch(`${base}/enter/mux-mac-mini`, {
    method: "POST",
    headers: { ...origin, "x-forwarded-for": "203.0.113.21" },
    body: `giveaway=mux-mac-mini&name=Jane Doe&email=janedoe@gmail.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(muxToken)}`,
    redirect: "manual",
  });
  assert.match(decodeURIComponent(dottedAgain.headers.get("location")), /already entered/i);

  const other = await fetch(`${base}/draw/mux-mac-mini`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: "",
  });
  assert.equal(other.status, 200);
  const muxWinner = await app.db.get("SELECT email_key FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner'", [gmail.id]);
  assert.equal(muxWinner.email_key, "janedoe@gmail.com");
  const jane = await fetch(`${base}/enter/curl-cup`, {
    method: "POST",
    headers: { ...origin, "x-forwarded-for": "203.0.113.30" },
    body: `giveaway=curl-cup&name=Jane Doe&email=janedoe@gmail.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`,
    redirect: "manual",
  });
  assert.match(jane.headers.get("location"), /saved=1/);

  const drawn = await fetch(`${base}/draw/curl-cup`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: "",
  });
  const drawnText = await drawn.text();
  assert.match(drawnText, /data:image\/png;base64/);
  assert.match(drawnText, /enter\/curl-cup/);
  assert.doesNotMatch(drawnText, /ada@example.com|grace@example.com|janedoe@gmail.com/);
  assert.match(drawnText, /Ada L\.|Grace H\./);
  const cupWinner = await app.db.get("SELECT email_key FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner'", [cup.id]);
  assert.notEqual(cupWinner.email_key, "janedoe@gmail.com");

  await app.db.run("UPDATE giveaways SET preset_name = ?, preset_email = ?, decoys = ? WHERE slug = ?", ["Alex Rivera", "alex@example.com", "Avery M.\nBlake T.", "drawing-2"]);
  const rigged = await fetch(`${base}/draw/drawing-2`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: "",
  });
  const riggedText = await rigged.text();
  assert.match(riggedText, /Alex Rivera/);
  assert.match(riggedText, /Avery M\./);
  assert.doesNotMatch(riggedText, /class="qr"|data:image/);
  const presetRow = await app.db.get("SELECT email, name FROM giveaway_winners WHERE giveaway_id = (SELECT id FROM giveaways WHERE slug = 'drawing-2') AND status = 'winner'");
  assert.equal(presetRow.name, "Alex Rivera");
  assert.equal(presetRow.email, "alex@example.com");

  const csv = await fetch(`${base}/admin/giveaways/curl-cup.csv`, { headers: { cookie } });
  const csvText = await csv.text();
  assert.match(csvText, /ada@example.com/);
  assert.match(csvText, /grace@example.com/);
  assert.doesNotMatch(csvText, /bot@example.com/);

  const removed = await app.db.get("SELECT id FROM giveaway_entries WHERE email = ?", ["grace@example.com"]);
  await fetch(`${base}/admin/giveaways/remove-entry`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: `id=${removed.id}`,
    redirect: "manual",
  });
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE email = ?", ["grace@example.com"])).n), 0);
});

test("dummy entries fill the roulette and do not count as wins", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, {
    method: "POST",
    headers: origin,
    body: "code=admin-test-code",
    redirect: "manual",
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const post = (path, body) => fetch(`${base}${path}`, { method: "POST", headers: { ...origin, cookie }, body, redirect: "manual" });

  const special = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["drawing-2"]);
  await post("/admin/giveaways/save", `id=${special.id}&title=Giveaway&scripted=yes&preset_name=Alex+Rivera&preset_email=alex@example.com&decoys=Quinn+Z.&winners_count=1`);
  await post("/admin/giveaways/seed-dummies", `id=${special.id}&count=4`);
  const dummies = await app.db.all("SELECT name, email, is_dummy FROM giveaway_entries WHERE giveaway_id = ?", [special.id]);
  assert.equal(dummies.length, 4);
  assert.ok(dummies.every((row) => row.email.endsWith("@example.test") && Number(row.is_dummy) === 1));
  const practice = await (await fetch(`${base}/draw/drawing-2`, { headers: { cookie } })).text();
  assert.match(practice, /id="spin-hotspot"/);
  assert.match(practice, /shiftKey/);
  assert.match(practice, /Maya Nguyen/);
  assert.match(practice, /id="spin-go"/);
  assert.doesNotMatch(practice, /Not available: this drawing has real entries/);
  const locked = await (await fetch(`${base}/draw/drawing-2`)).text();
  assert.doesNotMatch(locked, /spin-hotspot|spin-go/);
  const drawn = await (await fetch(`${base}/draw/drawing-2`, { method: "POST", headers: { ...origin, cookie }, body: "" })).text();
  assert.match(drawn, /Alex Rivera/);
  assert.match(drawn, /Maya N\./);
  assert.match(drawn, /Quinn Z\./);
  const winner = await app.db.get("SELECT name FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner'", [special.id]);
  assert.equal(winner.name, "Alex Rivera");
  const csv = await (await fetch(`${base}/admin/giveaways/drawing-2.csv`, { headers: { cookie } })).text();
  assert.doesNotMatch(csv, /example\.test/);
  await post("/admin/giveaways/reset", `id=${special.id}`);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_winners WHERE giveaway_id = ?", [special.id])).n), 0);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?", [special.id])).n), 4);

  const made = await post("/admin/giveaways", "title=Rehearsal&winners_count=1");
  assert.equal(made.status, 303);
  const rehearsal = await app.db.get("SELECT id, slug FROM giveaways WHERE title = ?", ["Rehearsal"]);
  await post("/admin/giveaways/seed-dummies", `id=${rehearsal.id}&count=3`);
  const draftSpin = await (await fetch(`${base}/draw/${rehearsal.slug}`, { headers: { cookie } })).text();
  assert.match(draftSpin, /id="spin-go"/);
  await post("/admin/giveaways/open", `id=${rehearsal.id}`);
  const openSpin = await (await fetch(`${base}/draw/${rehearsal.slug}`, { headers: { cookie } })).text();
  assert.match(openSpin, /Not available: this drawing has real entries/);
  assert.doesNotMatch(openSpin, /id="spin-go"/);
  await post("/admin/giveaways/close", `id=${rehearsal.id}`);
  const first = await (await fetch(`${base}/draw/${rehearsal.slug}`, { method: "POST", headers: { ...origin, cookie }, body: "" })).text();
  assert.match(first, /Maya N\.|Jonah P\.|Priya G\./);
  const redraw = await (await fetch(`${base}/draw/${rehearsal.slug}`, { method: "POST", headers: { ...origin, cookie }, body: "redraw=yes" })).text();
  assert.match(redraw, /#spin/);
  const active = await app.db.get("SELECT COUNT(*) AS n FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner'", [rehearsal.id]);
  const forfeited = await app.db.get("SELECT COUNT(*) AS n FROM giveaway_winners WHERE giveaway_id = ? AND status = 'forfeited'", [rehearsal.id]);
  assert.equal(Number(active.n), 1);
  assert.equal(Number(forfeited.n), 1);
  await post("/admin/giveaways/reset", `id=${rehearsal.id}`);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_winners WHERE giveaway_id = ?", [rehearsal.id])).n), 0);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?", [rehearsal.id])).n), 3);
  await post("/admin/giveaways/clear-dummies", `id=${rehearsal.id}`);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?", [rehearsal.id])).n), 0);

  const mux = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["mux-mac-mini"]);
  await post("/admin/giveaways/open", `id=${mux.id}`);
  const form = await (await fetch(`${base}/enter/mux-mac-mini`)).text();
  const token = /name="form_token" value="([^"]+)"/.exec(form)[1];
  await wait(MIN_FILL_MS + 200);
  await fetch(`${base}/enter/mux-mac-mini`, {
    method: "POST",
    headers: { ...origin, "x-forwarded-for": "203.0.113.77" },
    body: `giveaway=mux-mac-mini&name=Grace Hopper&email=grace@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`,
    redirect: "manual",
  });
  const planted = await app.db.get("SELECT id FROM giveaway_entries WHERE giveaway_id = ? AND is_dummy = 1 ORDER BY id LIMIT 1", [special.id]);
  await app.db.run("UPDATE giveaway_entries SET email = ?, email_key = ? WHERE id = ?", ["grace@example.com", "grace@example.com", planted.id]);
  await post("/admin/giveaways/seed-dummies", `id=${rehearsal.id}&count=1`);
  const dummy = await app.db.get("SELECT id FROM giveaway_entries WHERE giveaway_id = ? AND is_dummy = 1", [rehearsal.id]);
  await app.db.run("UPDATE giveaway_entries SET email_key = ? WHERE id = ?", ["grace@example.com", dummy.id]);
  await fetch(`${base}/draw/${rehearsal.slug}`, { method: "POST", headers: { ...origin, cookie }, body: "" });
  const refused = await (await fetch(`${base}/draw/mux-mac-mini`, { headers: { cookie } })).text();
  assert.match(refused, /Not available: this drawing has real entries/);
  assert.doesNotMatch(refused, /id="spin-go"/);
  const real = await (await fetch(`${base}/draw/mux-mac-mini`, { method: "POST", headers: { ...origin, cookie }, body: "" })).text();
  assert.match(real, /Grace H\./);
  const muxWinner = await app.db.get("SELECT email_key FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner'", [mux.id]);
  assert.equal(muxWinner.email_key, "grace@example.com");
});

test("practice round takes live entries and still allows the test spin", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, { method: "POST", headers: origin, body: "code=admin-test-code", redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];

  const old = await fetch(`${base}/enter/practice-round`, { redirect: "manual" });
  assert.equal(old.status, 301);
  assert.match(old.headers.get("location"), /\/enter\/drawing-1$/);
  const page = await (await fetch(`${base}/enter/drawing-1`)).text();
  assert.match(page, /Test drawing/);
  assert.doesNotMatch(page, /Practice round|scripted|dummy|special/i);
  assert.match(page, /name="giveaway" value="drawing-1"/);
  assert.match(page, /\/api\/giveaways\/board/);
  const token = /name="form_token" value="([^"]+)"/.exec(page)[1];
  await wait(MIN_FILL_MS + 200);
  const joined = await fetch(`${base}/enter/drawing-1`, {
    method: "POST",
    headers: { ...origin, "x-forwarded-for": "203.0.113.90" },
    body: `giveaway=drawing-1&name=Ada Lovelace&email=ada-practice@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`,
    redirect: "manual",
  });
  assert.match(joined.headers.get("location"), /saved=1/);
  const thanks = await (await fetch(`${base}${joined.headers.get("location")}`)).text();
  assert.match(thanks, /You’re in for Test drawing!/);
  assert.match(thanks, /href="\/">Watch the stream<\/a> to see if you win/);
  assert.doesNotMatch(thanks, /name="email"/);
  assert.doesNotMatch(thanks, /Practice round|scripted|dummy/i);
  const entry = await app.db.get("SELECT is_practice FROM giveaway_entries WHERE email = ?", ["ada-practice@example.com"]);
  assert.equal(Number(entry.is_practice), 1);

  const draw = await (await fetch(`${base}/draw/drawing-1`, { headers: { cookie } })).text();
  assert.match(draw, /Test drawing/);
  assert.doesNotMatch(draw, /Practice round|scripted|dummy|special/i);
  assert.match(draw, /class="qr"/);
  assert.match(draw, /id="spin-go"/);
  assert.match(draw, /shiftKey/);
  assert.match(draw, /Ada Lovelace/);
  assert.match(draw, /\/land/);
  const locked = await fetch(`${base}/draw/drawing-1/land`, { method: "POST", headers: origin, body: "name=Ada+Lovelace", redirect: "manual" });
  assert.doesNotMatch(await locked.text(), /"ok":true/);
  const spun = await fetch(`${base}/draw/drawing-1/land`, { method: "POST", headers: { ...origin, cookie }, body: "name=Ada+Lovelace" });
  assert.equal(spun.status, 200);
  const round = await app.db.get("SELECT status, kind FROM giveaways WHERE slug = ?", ["drawing-1"]);
  assert.equal(round.status, "open");
  const result = await app.db.get("SELECT name, status, email FROM giveaway_winners WHERE giveaway_id = (SELECT id FROM giveaways WHERE slug = 'drawing-1')");
  assert.equal(result.name, "Ada Lovelace");
  assert.equal(result.status, "practice");
  assert.equal(result.email, "");

  const blocked = await fetch(`${base}/draw/mux-mac-mini/land`, { method: "POST", headers: { ...origin, cookie }, body: "name=Grace+Hopper" });
  assert.equal(blocked.status, 400);
  const csv = await (await fetch(`${base}/admin/giveaways.csv`, { headers: { cookie } })).text();
  assert.match(csv, /practice,sponsor_contact_ok\r\n/);
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.at(-1).includes("ada-practice@example.com"), true);
  assert.match(lines.at(-1), /,yes$/);

  const prize = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["mux-mac-mini"]);
  await app.db.run(
    `INSERT INTO giveaway_entries (giveaway_id, name, email, email_key, ip_hash, flagged, is_dummy, is_practice, created_at)
     VALUES (?, 'Ada Lovelace', 'ada-practice@example.com', 'ada-practice@example.com', '', 0, 0, 0, ?)`,
    [prize.id, new Date().toISOString()]
  );
  const drawn = await (await fetch(`${base}/draw/mux-mac-mini`, { method: "POST", headers: { ...origin, cookie }, body: "" })).text();
  assert.match(drawn, /Ada L\./);
});

test("admin actions update the live state and the giveaway page", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, { method: "POST", headers: origin, body: "code=admin-test-code", redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const post = (path, body) => fetch(`${base}${path}`, { method: "POST", headers: { ...origin, cookie }, body, redirect: "manual" });
  const mux = await app.db.get("SELECT id, kind FROM giveaways WHERE slug = ?", ["mux-mac-mini"]);
  const saved = await post("/admin/giveaways/save", `id=${mux.id}&title=Mux+drawing`);
  assert.match(saved.headers.get("location"), /\/admin\/giveaways\/mux-mac-mini\?saved=saved/);
  assert.equal((await app.db.get("SELECT kind FROM giveaways WHERE id = ?", [mux.id])).kind, mux.kind);
  const detail = await (await fetch(`${base}${saved.headers.get("location")}`, { headers: { cookie } })).text();
  assert.match(detail, /Title saved\./);
  assert.match(detail, /1\. Edit the title/);
  assert.match(detail, /2\. Open entries/);
  assert.match(detail, /3\. Close entries/);
  assert.match(detail, /4\. Draw a winner/);
  assert.match(detail, /5\. Reset/);
  assert.match(detail, /Testing & extras/);
  assert.match(detail, /target="_blank"/);
  assert.match(detail, /Open draw screen/);
  assert.match(detail, /setInterval\(pull, 2000\)/);
  const stateHeaders = await fetch(`${base}/api/giveaways/mux-mac-mini/state`);
  assert.match(stateHeaders.headers.get("cache-control"), /no-store/);
  assert.equal((await stateHeaders.json()).title, "Mux drawing");
  const opened = await post("/admin/giveaways/open", `id=${mux.id}`);
  assert.match(opened.headers.get("location"), /saved=opened/);
  const openPage = await (await fetch(`${base}${opened.headers.get("location")}`, { headers: { cookie } })).text();
  assert.match(openPage, /Entries are open\./);
  assert.match(openPage, /class="badge open"/);
  await post("/admin/giveaways/seed-dummies", `id=${mux.id}&count=3`);
  const seeded = await (await fetch(`${base}/api/giveaways/mux-mac-mini/state`)).json();
  assert.equal(seeded.count, 3);
  assert.equal(seeded.names.length, 3);
  await fetch(`${base}/draw/mux-mac-mini`, { method: "POST", headers: { ...origin, cookie }, body: "" });
  const won = await (await fetch(`${base}/api/giveaways/mux-mac-mini/state`)).json();
  assert.ok(won.winner);
  await post("/admin/giveaways/reset", `id=${mux.id}`);
  const cleared = await (await fetch(`${base}/api/giveaways/mux-mac-mini/state`)).json();
  assert.equal(cleared.winner, "");
  assert.equal(cleared.count, 3);
  await post("/admin/giveaways/close", `id=${mux.id}`);
  const closed = await (await fetch(`${base}/api/giveaways/mux-mac-mini/state`)).json();
  assert.equal(closed.status, "closed");
  const board = await (await fetch(`${base}/api/giveaways/board`)).json();
  assert.equal(board.giveaways.some((row) => row.slug === "mux-mac-mini"), false);
  const enter = await fetch(`${base}/enter`);
  assert.match(enter.headers.get("cache-control"), /no-store/);
  const alias = await fetch(`${base}/draw/special`, { redirect: "manual" });
  assert.equal(alias.status, 301);
  assert.match(alias.headers.get("location"), /\/draw\/drawing-2$/);
});

test("practice and scripted draws land on the preset name", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, { method: "POST", headers: origin, body: "code=admin-test-code", redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const post = (path, body) => fetch(`${base}${path}`, { method: "POST", headers: { ...origin, cookie }, body, redirect: "manual" });
  const round = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["drawing-1"]);
  const saved = await post("/admin/giveaways/save", `id=${round.id}&note=preset&preset_name=Roxy`);
  assert.match(saved.headers.get("location"), /saved=preset/);
  const detail = await (await fetch(`${base}/admin/giveaways/drawing-1`, { headers: { cookie } })).text();
  assert.match(detail, /Winner to land on, optional/);
  assert.match(detail, /value="Roxy"/);
  await post("/admin/giveaways/seed-dummies", `id=${round.id}&count=50`);
  const drawn = await (await fetch(`${base}/draw/drawing-1`, { method: "POST", headers: { ...origin, cookie }, body: "" })).text();
  assert.match(drawn, /Roxy/);
  assert.match(drawn, /Scan to enter/);
  assert.match(drawn, /Winner!/);
  assert.doesNotMatch(drawn, /id="names"/);
  const state = await (await fetch(`${base}/api/giveaways/drawing-1/state`)).json();
  assert.equal(state.winner, "Roxy");
  await post("/admin/giveaways/reset", `id=${round.id}`);
  const cleared = await (await fetch(`${base}/api/giveaways/drawing-1/state`)).json();
  assert.equal(cleared.winner, "");
  await fetch(`${base}/draw/drawing-1`, { method: "POST", headers: { ...origin, cookie }, body: "redraw=yes" });
  const again = await (await fetch(`${base}/api/giveaways/drawing-1/state`)).json();
  assert.equal(again.winner, "Roxy");
  const prize = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["mux-mac-mini"]);
  await app.db.run("UPDATE giveaways SET preset_name = ? WHERE id = ?", ["Roxy", prize.id]);
  await app.db.run(
    `INSERT INTO giveaway_entries (giveaway_id, name, email, email_key, ip_hash, flagged, is_dummy, is_practice, created_at)
     VALUES (?, 'Jane Doe', 'jane-preset@example.com', 'jane-preset@example.com', '', 0, 0, 0, ?)`,
    [prize.id, new Date().toISOString()]
  );
  await fetch(`${base}/draw/mux-mac-mini`, { method: "POST", headers: { ...origin, cookie }, body: "" });
  const ignored = await app.db.get("SELECT name FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner'", [prize.id]);
  assert.equal(ignored.name, "Jane D.");
  const warned = await (await fetch(`${base}/admin/giveaways/mux-mac-mini`, { headers: { cookie } })).text();
  assert.match(warned, /Preset winners only work on Practice or Scripted drawings\./);
});

test("multi-winner drawings keep each winner until reset", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, { method: "POST", headers: origin, body: "code=admin-test-code", redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const list = await (await fetch(`${base}/admin/giveaways`, { headers: { cookie } })).text();
  assert.match(list, /5 winners/);
  assert.match(list, /2 winners/);
  const torc = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["torc-amazon"]);
  const now = new Date().toISOString();
  for (const [name, email] of [["Ada Lovelace", "ada-torc@example.com"], ["Grace Hopper", "grace-torc@example.com"], ["Jane Doe", "jane-torc@example.com"]]) {
    await app.db.run(
      `INSERT INTO giveaway_entries (giveaway_id, name, email, email_key, ip_hash, flagged, is_dummy, is_practice, created_at)
       VALUES (?, ?, ?, ?, '', 0, 0, 0, ?)`,
      [torc.id, name, email, email, now]
    );
  }
  await fetch(`${base}/draw/torc-amazon`, { method: "POST", headers: { ...origin, cookie }, body: "" });
  const second = await (await fetch(`${base}/draw/torc-amazon`, { method: "POST", headers: { ...origin, cookie }, body: "" })).text();
  assert.match(second, /2 gift cards to give away/);
  assert.match(second, /"place":2/);
  assert.match(second, /"total":2/);
  assert.match(second, /id="winner-banner" hidden/);
  assert.doesNotMatch(second, /id="winner-strip"/);
  const state = await (await fetch(`${base}/api/giveaways/torc-amazon/state`)).json();
  assert.equal(state.winners.length, 2);
  assert.equal(state.winnersCount, 2);
  assert.equal(state.winner, state.winners[1]);
  const first = state.winners[0];
  const full = await (await fetch(`${base}/draw/torc-amazon`, { method: "POST", headers: { ...origin, cookie }, body: "" })).text();
  assert.match(full, /already picked/);
  await fetch(`${base}/draw/torc-amazon`, { method: "POST", headers: { ...origin, cookie }, body: "redraw=yes" });
  const replaced = await (await fetch(`${base}/api/giveaways/torc-amazon/state`)).json();
  assert.equal(replaced.winners.length, 2);
  assert.equal(replaced.winners[0], first);
  await fetch(`${base}/admin/giveaways/reset`, { method: "POST", headers: { ...origin, cookie }, body: `id=${torc.id}` });
  const cleared = await (await fetch(`${base}/api/giveaways/torc-amazon/state`)).json();
  assert.deepEqual(cleared.winners, []);
  const keys = await (await fetch(`${base}/draw/wemakedevs-keychron`, { headers: { cookie } })).text();
  assert.match(keys, /5 keyboards to give away/);
  const nowIso = new Date().toISOString();
  await app.db.run(
    `INSERT INTO giveaways (slug, title, sponsor, prize, winners_count, status, scripted, kind, preset_name, preset_email, decoys, created_at, updated_at)
     VALUES ('test', 'test', '', '', 1, 'draft', 0, 'normal', 'Roxy', '', '', ?, ?)`,
    [nowIso, nowIso]
  );
  await seedGiveaways(app.db);
  const practice = await app.db.get("SELECT kind, scripted FROM giveaways WHERE slug = ?", ["test"]);
  assert.equal(practice.kind, "normal");
  assert.equal(Number(practice.scripted), 0);
});

test("deleting a drawing removes its entries and winners", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, { method: "POST", headers: origin, body: "code=admin-test-code", redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const post = (path, body) => fetch(`${base}${path}`, { method: "POST", headers: { ...origin, cookie }, body, redirect: "manual" });
  const created = await post("/admin/giveaways", "title=Throwaway+drawing&winners_count=1");
  assert.match(created.headers.get("location"), /\/admin\/giveaways\/throwaway-drawing\?saved=created/);
  const detail = await (await fetch(`${base}/admin/giveaways/throwaway-drawing`, { headers: { cookie } })).text();
  assert.match(detail, /Delete &#39;Throwaway drawing&#39; and its 0 entries\? This can&#39;t be undone\./);
  const id = /name="id" value="(\d+)"/.exec(detail)[1];
  const now = new Date().toISOString();
  await app.db.run(
    `INSERT INTO giveaway_entries (giveaway_id, name, email, email_key, ip_hash, flagged, is_dummy, is_practice, created_at)
     VALUES (?, 'Ada Lovelace', 'ada-throw@example.com', 'ada-throw@example.com', '', 0, 0, 0, ?)`,
    [id, now]
  );
  await app.db.run(
    `INSERT INTO giveaway_winners (giveaway_id, entry_id, name, email, email_key, status, drawn_at)
     VALUES (?, NULL, 'Ada L.', 'ada-throw@example.com', 'ada-throw@example.com', 'winner', ?)`,
    [id, now]
  );
  const list = await (await fetch(`${base}/admin/giveaways`, { headers: { cookie } })).text();
  assert.match(list, /Delete &#39;Throwaway drawing&#39; and its 1 entries\? This can&#39;t be undone\./);
  const removed = await post("/admin/giveaways/delete", `id=${id}&confirm=yes`);
  assert.match(removed.headers.get("location"), /\/admin\/giveaways\?saved=deleted$/);
  const after = await (await fetch(`${base}${removed.headers.get("location")}`, { headers: { cookie } })).text();
  assert.match(after, /Giveaway deleted\./);
  assert.doesNotMatch(after, /Throwaway drawing/);
  assert.equal(await app.db.get("SELECT id FROM giveaways WHERE id = ?", [id]), null);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?", [id])).n), 0);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_winners WHERE giveaway_id = ?", [id])).n), 0);
});

test("the entry cookie shows a confirmation and blocks another post", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const jar = new Map();
  function take(res) {
    for (const line of res.headers.getSetCookie?.() || []) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const form = await (await fetch(`${base}/enter/drawing-1`)).text();
  const token = /name="form_token" value="([^"]+)"/.exec(form)[1];
  await wait(MIN_FILL_MS + 200);
  const joined = await fetch(`${base}/enter/drawing-1`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: base, cookie: cookie() },
    body: `giveaway=drawing-1&name=Sam Rivera&email=sam-device@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=${encodeURIComponent(token)}`,
    redirect: "manual",
  });
  take(joined);
  const setCookie = joined.headers.get("set-cookie") || "";
  assert.match(setCookie, /giveaway_device=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.match(setCookie, /Max-Age=2592000/);
  const thanks = await (await fetch(`${base}${joined.headers.get("location")}`, { headers: { cookie: cookie() } })).text();
  assert.match(thanks, /You’re in for Test drawing!/);
  assert.match(thanks, /Watch the stream/);
  assert.doesNotMatch(thanks, /name="email"/);
  const again = await (await fetch(`${base}/enter/drawing-1`, { headers: { cookie: cookie() } })).text();
  assert.match(again, /You’re already entered/);
  assert.doesNotMatch(again, /name="email"/);
  const blocked = await fetch(`${base}/enter/drawing-1`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: base, cookie: cookie() },
    body: "giveaway=drawing-1&name=Other Person&email=other-device@example.com&us=yes&adult=yes&sponsors=yes&release=yes&form_token=bad",
    redirect: "manual",
  });
  assert.match(decodeURIComponent(blocked.headers.get("location")), /already entered/i);
  const entry = await app.db.get("SELECT id FROM giveaway_entries WHERE email = ?", ["sam-device@example.com"]);
  await app.db.run("DELETE FROM giveaway_entries WHERE id = ?", [entry.id]);
  const reopened = await (await fetch(`${base}/enter/drawing-1`, { headers: { cookie: cookie() } })).text();
  assert.match(reopened, /name="email"/);
  assert.doesNotMatch(reopened, /You’re already entered/);
});

test("draw screens show the linked sponsor logo", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, { method: "POST", headers: origin, body: "code=admin-test-code", redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const mux = await app.db.get("SELECT sponsor_slug FROM giveaways WHERE slug = ?", ["mux-mac-mini"]);
  assert.equal(mux.sponsor_slug, "mux");
  assert.equal((await app.db.get("SELECT sponsor_slug FROM giveaways WHERE slug = ?", ["level-up-watch"])).sponsor_slug, "luke");
  assert.equal((await app.db.get("SELECT sponsor_slug FROM giveaways WHERE slug = ?", ["wemakedevs-keychron"])).sponsor_slug, "kunal");
  assert.equal((await app.db.get("SELECT sponsor_slug FROM giveaways WHERE slug = ?", ["tighten-switch"])).sponsor_slug, "tighten");
  assert.equal((await app.db.get("SELECT sponsor_slug FROM giveaways WHERE slug = ?", ["torc-amazon"])).sponsor_slug, "torc");
  const desk = await (await fetch(`${base}/admin/giveaways/mux-mac-mini`, { headers: { cookie } })).text();
  assert.match(desk, /name="sponsor_slug"[\s\S]*<option value="mux" selected>Mux<\/option>/);
  const draw = await (await fetch(`${base}/draw/mux-mac-mini`, { headers: { cookie } })).text();
  assert.match(draw, /Presented by/);
  assert.match(draw, /src="\/logos\/mux-wordmark-black\.svg"/);
  const tighten = await (await fetch(`${base}/draw/tighten-switch`, { headers: { cookie } })).text();
  assert.match(tighten, /src="\/logos\/tighten-wordmark\.svg"/);
  assert.match(tighten, /class="logo-pill"/);
  assert.doesNotMatch(tighten, /class="logo-pill ink"/);
  const torc = await (await fetch(`${base}/draw/torc-amazon`, { headers: { cookie } })).text();
  assert.match(torc, /src="\/logos\/randstad\.png"/);
  assert.match(torc, /alt="Randstad powered by Torc"/);
});

test("an open drawing stays on the public entry page even when the scripted flag is stale", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, { method: "POST", headers: origin, body: "code=admin-test-code", redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const created = await fetch(`${base}/admin/giveaways`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: "title=Live+test&sponsor_slug=mux&prize=Mug&winners_count=1",
    redirect: "manual",
  });
  assert.equal(created.status, 303);
  const row = await app.db.get("SELECT id, slug FROM giveaways WHERE title = ?", ["Live test"]);
  await app.db.run("UPDATE giveaways SET status = 'open', scripted = 1, kind = 'normal' WHERE id = ?", [row.id]);
  const page = await (await fetch(`${base}/enter/${row.slug}`)).text();
  assert.match(page, /name="name"/);
  assert.match(page, /Live test/);
  assert.match(page, /id="empty" hidden/);
  assert.doesNotMatch(page, /location\.reload/);
  assert.match(page, /setInterval\(pull, 2000\)/);
  const board = await (await fetch(`${base}/api/giveaways/board`)).json();
  assert.equal(board.giveaways.some((item) => item.slug === row.slug && item.status === "open" && item.accepting === true), true);
  const state = await (await fetch(`${base}/api/giveaways/${row.slug}/state`)).json();
  assert.equal(state.status, "open");
  assert.equal(state.accepting, true);
  assert.equal(state.count, 0);
  const draw = await (await fetch(`${base}/draw/${row.slug}`, { headers: { cookie } })).text();
  assert.match(draw, /This drawing isn’t here\. It may have been renamed or deleted\./);
  assert.match(draw, /res\.status === 404/);
  assert.equal((draw.match(/location\.reload/g) || []).length, 1);
  assert.match(draw, /data\.version !== drawVersion/);
  assert.match(draw, /data\.accepting === true/);
  assert.match(draw, /id="count"/);
  const missing = await (await fetch(`${base}/enter/laptop`)).text();
  assert.match(missing, /<p class="card" id="missing" ><b>That drawing isn’t here\.<\/b><\/p>/);
  assert.match(missing, /id="empty" hidden/);
  await app.db.run("UPDATE giveaways SET slug = 'live-test-renamed' WHERE id = ?", [row.id]);
  const gone = await fetch(`${base}/api/giveaways/${row.slug}/state`);
  assert.equal(gone.status, 404);
  const body = await gone.json();
  assert.match(body.error, /isn’t here/);
  const scripted = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["drawing-2"]);
  await app.db.run("UPDATE giveaways SET status = 'open' WHERE id = ?", [scripted.id]);
  const hidden = await (await fetch(`${base}/enter/drawing-2`)).text();
  assert.doesNotMatch(hidden, /name="name"/);
  assert.match(hidden, /id="empty"/);
  assert.doesNotMatch(hidden, /id="empty" hidden/);
});

test("the open draw screen follows the drawing chosen in admin", async (t) => {
  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const origin = { "content-type": "application/x-www-form-urlencoded", origin: base };
  const login = await fetch(`${base}/admin/login`, { method: "POST", headers: origin, body: "code=admin-test-code", redirect: "manual" });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const post = (path, body) => fetch(`${base}${path}`, { method: "POST", headers: { ...origin, cookie }, body, redirect: "manual" });
  const idle = await (await fetch(`${base}/draw`, { headers: { cookie } })).text();
  assert.match(idle, /Next giveaway coming up/);
  assert.match(idle, /\/api\/giveaways\/live/);
  assert.match(idle, /cache: "no-store"/);
  const waiting = await fetch(`${base}/api/giveaways/live`);
  assert.match(waiting.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await waiting.json(), { active: false, version: "draw-live-1" });
  const desk = await (await fetch(`${base}/admin/giveaways`, { headers: { cookie } })).text();
  assert.match(desk, /https:\/\/jetdemo-xmas-stream-jetbrain\.unkey\.app\/draw/);
  assert.match(desk, /Open draw screen/);
  const first = await post("/admin/giveaways", "title=First+drawing&winners_count=1");
  const firstSlug = first.headers.get("location").match(/giveaways\/([a-z0-9-]+)/)[1];
  const firstId = (await app.db.get("SELECT id FROM giveaways WHERE slug = ?", [firstSlug])).id;
  await post("/admin/giveaways/open", `id=${firstId}`);
  const liveFirst = await (await fetch(`${base}/api/giveaways/live`)).json();
  assert.equal(liveFirst.active, true);
  assert.equal(liveFirst.slug, firstSlug);
  assert.equal(liveFirst.title, "First drawing");
  const second = await post("/admin/giveaways", "title=Second+drawing&winners_count=2");
  const secondSlug = second.headers.get("location").match(/giveaways\/([a-z0-9-]+)/)[1];
  const secondId = (await app.db.get("SELECT id FROM giveaways WHERE slug = ?", [secondSlug])).id;
  await post("/admin/giveaways/show", `id=${secondId}`);
  const liveSecond = await (await fetch(`${base}/api/giveaways/live`)).json();
  assert.equal(liveSecond.slug, secondSlug);
  assert.equal(liveSecond.winnersCount, 2);
  assert.match(liveSecond.entryPath, /\/enter\/second-drawing/);
  const screen = await (await fetch(`${base}/draw`, { headers: { cookie } })).text();
  assert.match(screen, /Second drawing/);
  assert.match(screen, /\/api\/giveaways\/live/);
});
