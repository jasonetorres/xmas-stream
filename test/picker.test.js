import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createApp } from "../server/app.js";
import { MIN_FILL_MS } from "../server/picker.js";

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

  const seeded = await app.db.get("SELECT slug, status, scripted, title FROM giveaways WHERE slug = ?", ["special"]);
  assert.equal(seeded.status, "draft");
  assert.equal(Number(seeded.scripted), 1);
  assert.equal(seeded.title, "Special giveaway");
  const practiceRound = await app.db.get("SELECT title, status, kind FROM giveaways WHERE slug = ?", ["practice-round"]);
  assert.equal(practiceRound.title, "Practice round");
  assert.equal(practiceRound.status, "open");
  assert.equal(practiceRound.kind, "practice");
  const mux = await app.db.get("SELECT winners_count, prize, status FROM giveaways WHERE slug = ?", ["mux-mac-mini"]);
  assert.equal(mux.prize, "Apple Mac mini (M6)");
  assert.equal(Number(mux.winners_count), 1);
  assert.equal(mux.status, "draft");
  const keys = await app.db.get("SELECT winners_count FROM giveaways WHERE slug = ?", ["wemakedevs-keychron"]);
  assert.equal(Number(keys.winners_count), 5);
  const cards = await app.db.get("SELECT winners_count, prize FROM giveaways WHERE slug = ?", ["torc-amazon"]);
  assert.equal(cards.prize, "Two $100 Amazon gift cards");
  assert.equal(Number(cards.winners_count), 2);

  const closed = await fetch(`${base}/enter/mux-mac-mini`, {
    method: "POST",
    headers: origin,
    body: "giveaway=mux-mac-mini&name=Ada Lovelace&email=ada@example.com&us=yes&adult=yes&form_token=bad",
    redirect: "manual",
  });
  assert.equal(closed.status, 303);
  assert.match(decodeURIComponent(closed.headers.get("location")), /isn’t open/);

  const scripted = await fetch(`${base}/enter/special`, {
    method: "POST",
    headers: origin,
    body: "giveaway=special&name=Ada Lovelace&email=ada@example.com&us=yes&adult=yes&form_token=bad",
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
  assert.match(admin, /Special giveaway/);
  assert.match(admin, /Scripted/);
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
    body: `giveaway=curl-cup&name=Ada Lovelace&email=ada@example.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`,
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
  const ok = await post(`giveaway=curl-cup&name=Ada Lovelace&email=Ada%40Example.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`);
  assert.match(ok.headers.get("location"), /saved=1/);
  const dup = await post(`giveaway=curl-cup&name=Ada Lovelace&email=ada%2Btag@example.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`);
  assert.match(decodeURIComponent(dup.headers.get("location")), /already entered/i);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?", [cup.id])).n), 1);

  const honey = await post(`giveaway=curl-cup&name=Bot Person&email=bot@example.com&us=yes&adult=yes&company_site=spam&form_token=${encodeURIComponent(token)}`);
  assert.match(honey.headers.get("location"), /saved=1/);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE email = ?", ["bot@example.com"])).n), 0);

  const trash = await post(`giveaway=curl-cup&name=Temp User&email=temp@mailinator.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`);
  assert.match(decodeURIComponent(trash.headers.get("location")), /regular email/i);

  const swear = await post(`giveaway=curl-cup&name=Oh Shit&email=swear@example.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`);
  assert.match(decodeURIComponent(swear.headers.get("location")), /on stream/i);

  await fetch(`${base}/admin/giveaways/close`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: `id=${cup.id}`,
    redirect: "manual",
  });
  const shut = await post(`giveaway=curl-cup&name=Bea Hopper&email=bea@example.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`, "203.0.113.12");
  assert.match(decodeURIComponent(shut.headers.get("location")), /isn’t open/);
  await fetch(`${base}/admin/giveaways/open`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: `id=${cup.id}`,
    redirect: "manual",
  });

  const second = await post(`giveaway=curl-cup&name=Grace Hopper&email=grace@example.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`, "203.0.113.11");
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
    body: `giveaway=mux-mac-mini&name=Jane Doe&email=jane.doe%2Bstream@gmail.com&us=yes&adult=yes&form_token=${encodeURIComponent(muxToken)}`,
    redirect: "manual",
  });
  assert.match(dotted.headers.get("location"), /saved=1/);
  const dottedAgain = await fetch(`${base}/enter/mux-mac-mini`, {
    method: "POST",
    headers: { ...origin, "x-forwarded-for": "203.0.113.21" },
    body: `giveaway=mux-mac-mini&name=Jane Doe&email=janedoe@gmail.com&us=yes&adult=yes&form_token=${encodeURIComponent(muxToken)}`,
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
    body: `giveaway=curl-cup&name=Jane Doe&email=janedoe@gmail.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`,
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

  await app.db.run("UPDATE giveaways SET preset_name = ?, preset_email = ?, decoys = ? WHERE slug = ?", ["Alex Rivera", "alex@example.com", "Avery M.\nBlake T.", "special"]);
  const rigged = await fetch(`${base}/draw/special`, {
    method: "POST",
    headers: { ...origin, cookie },
    body: "",
  });
  const riggedText = await rigged.text();
  assert.match(riggedText, /Alex Rivera/);
  assert.match(riggedText, /Avery M\./);
  assert.doesNotMatch(riggedText, /class="qr"|data:image/);
  const presetRow = await app.db.get("SELECT email, name FROM giveaway_winners WHERE giveaway_id = (SELECT id FROM giveaways WHERE slug = 'special') AND status = 'winner'");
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

  const special = await app.db.get("SELECT id FROM giveaways WHERE slug = ?", ["special"]);
  await post("/admin/giveaways/save", `id=${special.id}&title=Special+giveaway&scripted=yes&preset_name=Alex+Rivera&preset_email=alex@example.com&decoys=Quinn+Z.&winners_count=1`);
  await post("/admin/giveaways/seed-dummies", `id=${special.id}&count=4`);
  const dummies = await app.db.all("SELECT name, email, is_dummy FROM giveaway_entries WHERE giveaway_id = ?", [special.id]);
  assert.equal(dummies.length, 4);
  assert.ok(dummies.every((row) => row.email.endsWith("@example.test") && Number(row.is_dummy) === 1));
  const practice = await (await fetch(`${base}/draw/special`, { headers: { cookie } })).text();
  assert.match(practice, /id="test-hotspot"/);
  assert.match(practice, /shiftKey/);
  assert.match(practice, /Maya Nguyen/);
  assert.match(practice, /id="test-go"/);
  assert.doesNotMatch(practice, /Not available: this drawing has real entries/);
  const locked = await (await fetch(`${base}/draw/special`)).text();
  assert.doesNotMatch(locked, /test-hotspot|test-go/);
  const drawn = await (await fetch(`${base}/draw/special`, { method: "POST", headers: { ...origin, cookie }, body: "" })).text();
  assert.match(drawn, /Alex Rivera/);
  assert.match(drawn, /Maya N\./);
  assert.match(drawn, /Quinn Z\./);
  const winner = await app.db.get("SELECT name FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner'", [special.id]);
  assert.equal(winner.name, "Alex Rivera");
  const csv = await (await fetch(`${base}/admin/giveaways/special.csv`, { headers: { cookie } })).text();
  assert.doesNotMatch(csv, /example\.test/);
  await post("/admin/giveaways/reset", `id=${special.id}`);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_winners WHERE giveaway_id = ?", [special.id])).n), 0);
  assert.equal(Number((await app.db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?", [special.id])).n), 4);

  const made = await post("/admin/giveaways", "title=Rehearsal&winners_count=1");
  assert.equal(made.status, 303);
  const rehearsal = await app.db.get("SELECT id, slug FROM giveaways WHERE title = ?", ["Rehearsal"]);
  await post("/admin/giveaways/seed-dummies", `id=${rehearsal.id}&count=3`);
  const draftSpin = await (await fetch(`${base}/draw/${rehearsal.slug}`, { headers: { cookie } })).text();
  assert.match(draftSpin, /id="test-go"/);
  await post("/admin/giveaways/open", `id=${rehearsal.id}`);
  const openSpin = await (await fetch(`${base}/draw/${rehearsal.slug}`, { headers: { cookie } })).text();
  assert.match(openSpin, /Not available: this drawing has real entries/);
  assert.doesNotMatch(openSpin, /id="test-go"/);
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
    body: `giveaway=mux-mac-mini&name=Grace Hopper&email=grace@example.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`,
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
  assert.doesNotMatch(refused, /id="test-go"/);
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

  const page = await (await fetch(`${base}/enter/practice-round`)).text();
  assert.match(page, /Practice round, no prize/);
  assert.match(page, /name="giveaway" value="practice-round"/);
  const token = /name="form_token" value="([^"]+)"/.exec(page)[1];
  await wait(MIN_FILL_MS + 200);
  const joined = await fetch(`${base}/enter/practice-round`, {
    method: "POST",
    headers: { ...origin, "x-forwarded-for": "203.0.113.90" },
    body: `giveaway=practice-round&name=Ada Lovelace&email=ada-practice@example.com&us=yes&adult=yes&form_token=${encodeURIComponent(token)}`,
    redirect: "manual",
  });
  assert.match(joined.headers.get("location"), /saved=practice/);
  const thanks = await (await fetch(`${base}${joined.headers.get("location")}`)).text();
  assert.match(thanks, /You’re in\. Practice round, no prize/);
  const entry = await app.db.get("SELECT is_practice FROM giveaway_entries WHERE email = ?", ["ada-practice@example.com"]);
  assert.equal(Number(entry.is_practice), 1);

  const draw = await (await fetch(`${base}/draw/practice-round`, { headers: { cookie } })).text();
  assert.match(draw, /Practice round, no prize/);
  assert.match(draw, /class="qr"/);
  assert.match(draw, /id="test-go"/);
  assert.match(draw, /Ada Lovelace/);
  assert.match(draw, /practice-spin/);
  const locked = await fetch(`${base}/draw/practice-round/practice-spin`, { method: "POST", headers: origin, body: "name=Ada+Lovelace", redirect: "manual" });
  assert.doesNotMatch(await locked.text(), /"ok":true/);
  const spun = await fetch(`${base}/draw/practice-round/practice-spin`, { method: "POST", headers: { ...origin, cookie }, body: "name=Ada+Lovelace" });
  assert.equal(spun.status, 200);
  const round = await app.db.get("SELECT status, kind FROM giveaways WHERE slug = ?", ["practice-round"]);
  assert.equal(round.status, "open");
  const result = await app.db.get("SELECT name, status, email FROM giveaway_winners WHERE giveaway_id = (SELECT id FROM giveaways WHERE slug = 'practice-round')");
  assert.equal(result.name, "Ada Lovelace");
  assert.equal(result.status, "practice");
  assert.equal(result.email, "");

  const blocked = await fetch(`${base}/draw/mux-mac-mini/practice-spin`, { method: "POST", headers: { ...origin, cookie }, body: "name=Grace+Hopper" });
  assert.equal(blocked.status, 400);
  const csv = await (await fetch(`${base}/admin/giveaways.csv`, { headers: { cookie } })).text();
  assert.match(csv, /practice\r\n/);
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
