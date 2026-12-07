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
