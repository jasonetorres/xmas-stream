import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createApp } from "../server/app.js";
import { MIN_FILL_MS, giveawayBySlug, listEntries, resetPickerLimits, setGiveawayStatus } from "../server/picker.js";
import { GAME_NIGHT_URL } from "../server/schedule.js";

test("Game Night can post a sign-up for an open drawing", async (t) => {
  resetPickerLimits();
  const app = await createApp({ SESSION_SECRET: "test-secret-test-secret", ADMIN_CODE: "admin-test-code", SPONSOR_CODE: "sponsor-test-code", SQLITE_PATH: ":memory:" });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { server.close(); await app.close(); });

  const giveaway = await giveawayBySlug(app.db, "tighten-switch");
  const state = async () => (await fetch(`${base}/api/giveaways/tighten-switch/state`)).json();
  const post = (fields, origin = GAME_NIGHT_URL) => fetch(`${base}/api/giveaways/tighten-switch/enter`, {
    method: "POST",
    headers: { origin },
    body: new URLSearchParams({ name: "Ada Lovelace", email: "ada@example.com", us: "yes", adult: "yes", sponsors: "yes", release: "yes", ...fields }),
  });
  const token = (await state()).formToken;
  await new Promise((resolve) => setTimeout(resolve, MIN_FILL_MS + 200));

  const draft = await post({ form_token: token });
  assert.equal(draft.status, 400);
  assert.match((await draft.json()).error, /isn’t open/);

  await setGiveawayStatus(app.db, giveaway.id, "open");
  assert.equal((await post({ form_token: token }, "https://elsewhere.example")).status, 403);
  assert.match((await (await post({ form_token: token, sponsors: "" })).json()).error, /sponsors/);
  assert.match((await (await post({ form_token: token, release: "" })).json()).error, /winner/);

  const ok = await post({ form_token: token });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("access-control-allow-origin"), GAME_NIGHT_URL);
  const saved = await ok.json();
  assert.ok(saved.entryId > 0);

  assert.equal((await post({ form_token: token, email: "Ada+2@example.com" })).status, 409);
  assert.equal((await post({ form_token: token, email: "other@example.com", device_entry: String(saved.entryId) })).status, 409);
  const rows = await listEntries(app.db, giveaway.id);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].consented_at);
});

test("Clear all entries empties a drawing", async (t) => {
  resetPickerLimits();
  const app = await createApp({ SESSION_SECRET: "test-secret-test-secret", ADMIN_CODE: "admin-test-code", SPONSOR_CODE: "sponsor-test-code", SQLITE_PATH: ":memory:" });
  t.after(async () => { await app.close(); });
  const { clearAllEntries, drawPicker, seedDummyEntries } = await import("../server/picker.js");
  const giveaway = await giveawayBySlug(app.db, "tighten-switch");
  await setGiveawayStatus(app.db, giveaway.id, "open");
  await seedDummyEntries(app.db, giveaway.id, 5);
  await drawPicker(app.db, "tighten-switch");
  await clearAllEntries(app.db, giveaway.id);
  assert.equal((await listEntries(app.db, giveaway.id)).length, 0);
  assert.equal((await giveawayBySlug(app.db, "tighten-switch")).status, "draft");
});
