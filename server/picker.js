import crypto from "node:crypto";
import { laravelPrize } from "./campaign.js";
import { AppError } from "./domain.js";
import { publicName } from "./giveaway.js";

export const MIN_FILL_MS = 3000;
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT = 5;

const DISPOSABLE = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamailblock.com",
  "sharklasers.com",
  "grr.la",
  "10minutemail.com",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "trashmail.com",
  "getnada.com",
  "dispostable.com",
  "maildrop.cc",
  "fakeinbox.com",
  "throwawaymail.com",
  "emailondeck.com",
  "guerrillamail.info",
  "spam4.me",
  "trashmail.de",
  "moakt.com",
]);

const PROFANITY = [
  "fuck", "shit", "bitch", "asshole", "bastard", "dick", "cunt", "piss",
  "nigger", "nigga", "faggot", "retard", "slut", "whore",
];

const STOCK_DECOYS = [
  "Avery M.", "Blake T.", "Casey R.", "Drew L.", "Eden P.",
  "Finley K.", "Gray S.", "Harper J.", "Indie C.", "Jules N.",
  "Kai P.", "Logan S.", "Morgan A.", "Noah B.", "Parker D.",
];

const SEED = [
  { slug: "laravel-macbook", title: "15-inch MacBook Air from Laravel", sponsor: "Laravel", sponsor_slug: "laravel", prize: laravelPrize, winners_count: 1 },
  { slug: "mux-mac-mini", title: "Mac mini (M6) from Mux", sponsor: "Mux", sponsor_slug: "mux", prize: "Apple Mac mini (M6)", winners_count: 1 },
  { slug: "level-up-watch", title: "Apple Watch Series 12 from Level Up", sponsor: "Level Up Financial Planning", sponsor_slug: "luke", prize: "Apple Watch Series 12 (GPS + Cellular) 42mm", winners_count: 1 },
  { slug: "wemakedevs-keychron", title: "5 Keychron keyboards from WeMakeDevs", sponsor: "WeMakeDevs", sponsor_slug: "kunal", prize: "5 Keychron keyboards", winners_count: 5 },
  { slug: "tighten-switch", title: "Nintendo Switch 2 from Tighten", sponsor: "Tighten", sponsor_slug: "tighten", prize: "Nintendo Switch 2", winners_count: 1 },
  { slug: "coderabbit-keyboard", title: "Work Louder keyboard from CodeRabbit", sponsor: "CodeRabbit", sponsor_slug: "coderabbit", prize: "Work Louder keyboard", winners_count: 1 },
  { slug: "torc-amazon", title: "2 × $100 Amazon gift cards from Torc", sponsor: "Torc", sponsor_slug: "torc", prize: "Two $100 Amazon gift cards", winners_count: 2 },
  { slug: "renderatl-ticket", title: "All-access RenderATL ticket", sponsor: "RenderATL", sponsor_slug: "renderatl", prize: "All-access RenderATL ticket", winners_count: 1 },
  { slug: "drawing-2", title: "Giveaway", sponsor: "", prize: "", winners_count: 1, scripted: 1, kind: "scripted" },
  { slug: "drawing-1", title: "Test drawing", sponsor: "", prize: "", winners_count: 1, kind: "practice", status: "open" },
];

export const SLUG_ALIASES = {
  "practice-round": "drawing-1",
  special: "drawing-2",
};

const hits = new Map();

export function emailKey(email) {
  const lower = String(email || "").trim().toLowerCase();
  const at = lower.lastIndexOf("@");
  if (at < 1) return lower;
  let local = lower.slice(0, at);
  let domain = lower.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus >= 0) local = local.slice(0, plus);
  if (domain === "gmail.com" || domain === "googlemail.com") {
    local = local.replace(/\./g, "");
    domain = "gmail.com";
  }
  return `${local}@${domain}`;
}

export function ipHash(secret, ip) {
  return crypto.createHash("sha256").update(`${secret}|${ip || "local"}`).digest("hex");
}

export function formToken(secret, giveawayId, openedAt) {
  const payload = `${giveawayId}.${openedAt}`;
  const mac = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${mac}`;
}

const DEVICE_MAX_AGE = 30 * 24 * 60 * 60;

export function signDeviceEntries(secret, entries) {
  const payload = {
    v: 1,
    kind: "entries",
    exp: Math.floor(Date.now() / 1000) + DEVICE_MAX_AGE,
    entries,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readDeviceEntries(secret, token) {
  if (!token || !token.includes(".")) return {};
  const [body, sig] = String(token).split(".");
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return {};
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return {};
  }
  if (!payload || payload.kind !== "entries" || !payload.exp || payload.exp * 1000 < Date.now()) return {};
  const entries = {};
  for (const [giveawayId, entryId] of Object.entries(payload.entries || {})) {
    const id = Number(entryId);
    if (/^\d+$/.test(giveawayId) && Number.isFinite(id) && id > 0) entries[giveawayId] = id;
  }
  return entries;
}

export function deviceCookie(token, { secure }) {
  const parts = [`giveaway_device=${encodeURIComponent(token)}`, "HttpOnly", "SameSite=Lax", "Path=/", `Max-Age=${DEVICE_MAX_AGE}`];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export async function liveDeviceEntries(db, secret, token) {
  const raw = readDeviceEntries(secret, token);
  const live = {};
  for (const [giveawayId, entryId] of Object.entries(raw)) {
    const row = await db.get(
      "SELECT id FROM giveaway_entries WHERE id = ? AND giveaway_id = ?",
      [entryId, Number(giveawayId)]
    );
    if (row) live[giveawayId] = entryId;
  }
  return live;
}

export async function entryStillThere(db, giveawayId, entryId) {
  const id = Number(entryId);
  if (!Number.isFinite(id) || id <= 0) return false;
  const row = await db.get("SELECT id FROM giveaway_entries WHERE id = ? AND giveaway_id = ?", [id, giveawayId]);
  return Boolean(row);
}

export function readFormToken(secret, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const [id, opened, mac] = parts;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(opened) || !/^[a-f0-9]{64}$/.test(mac)) return null;
  const expected = crypto.createHmac("sha256", secret).update(`${id}.${opened}`).digest("hex");
  const left = Buffer.from(expected);
  const right = Buffer.from(mac);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return null;
  return { id: Number(id), openedAt: Number(opened) };
}

function cleanLine(value, max) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

function slugify(title) {
  const base = cleanLine(title, 80).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  return base || "giveaway";
}

function badName(name) {
  const folded = name.toLowerCase();
  return PROFANITY.some((word) => new RegExp(`\\b${word}\\b`, "i").test(folded));
}

function validName(name) {
  return /^[\p{L}][\p{L}\s.'-]{0,59}$/u.test(name) && name.length >= 2 && name.length <= 60;
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

function rateOk(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((at) => now - at < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  return true;
}

export function resetPickerLimits() {
  hits.clear();
}

export async function ensureDummyColumn(db) {
  try {
    await db.run("ALTER TABLE giveaway_entries ADD COLUMN is_dummy INTEGER NOT NULL DEFAULT 0");
  } catch (err) {
    if (!/duplicate column|already exists/i.test(String(err?.message || ""))) throw err;
  }
}

/** What each entrant agreed to, and when. The sponsor list only holds people who said yes. */
export const SPONSOR_CONSENT = "The stream’s sponsors can have my name and email and contact me";
export const WINNER_RELEASE = "If I win, you can share my name and that I won, and I’ll post about winning on social media";

async function ensureConsentColumn(db) {
  try {
    await db.run("ALTER TABLE giveaway_entries ADD COLUMN consented_at TEXT NOT NULL DEFAULT ''");
  } catch (err) {
    if (!/duplicate column|already exists/i.test(String(err?.message || ""))) throw err;
  }
}

async function ensureSponsorSlug(db) {
  try {
    await db.run("ALTER TABLE giveaways ADD COLUMN sponsor_slug TEXT NOT NULL DEFAULT ''");
  } catch (err) {
    if (!/duplicate column|already exists/i.test(String(err?.message || ""))) throw err;
  }
}

const SPONSOR_LINKS = {
  "laravel-macbook": "laravel",
  "mux-mac-mini": "mux",
  "level-up-watch": "luke",
  "wemakedevs-keychron": "kunal",
  "tighten-switch": "tighten",
  "coderabbit-keyboard": "coderabbit",
  "torc-amazon": "torc",
  "renderatl-ticket": "renderatl",
};

async function ensurePracticeColumns(db) {
  try {
    await db.run("ALTER TABLE giveaways ADD COLUMN kind TEXT NOT NULL DEFAULT 'normal'");
  } catch (err) {
    if (!/duplicate column|already exists/i.test(String(err?.message || ""))) throw err;
  }
  try {
    await db.run("ALTER TABLE giveaway_entries ADD COLUMN is_practice INTEGER NOT NULL DEFAULT 0");
  } catch (err) {
    if (!/duplicate column|already exists/i.test(String(err?.message || ""))) throw err;
  }
  await db.run("UPDATE giveaways SET kind = 'scripted' WHERE scripted = 1 AND (kind IS NULL OR kind = '')");
  await db.run("UPDATE giveaways SET scripted = 0 WHERE kind IN ('normal', 'practice') AND scripted != 0");
  await db.run("UPDATE giveaways SET scripted = 1 WHERE kind = 'scripted' AND scripted != 1");
}

export function giveawayKind(row) {
  const kind = String(row?.kind || "").toLowerCase();
  if (kind === "scripted" || kind === "practice" || kind === "normal") return kind;
  return Number(row?.scripted) ? "scripted" : "normal";
}

/** The link a scripted drawing hands out. Only people with it can enter. */
export function privateEntryKey(secret, giveaway) {
  return crypto.createHmac("sha256", secret).update("private-entry:" + giveaway.slug).digest("base64url").slice(0, 18);
}

export function privateKeyMatches(secret, giveaway, key) {
  const want = Buffer.from(privateEntryKey(secret, giveaway));
  const got = Buffer.from(String(key || ""));
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** Public entry follows the type admin shows, not the legacy scripted flag. */
export function acceptsPublicEntries(giveaway) {
  return Boolean(giveaway) && giveaway.status === "open" && giveawayKind(giveaway) !== "scripted";
}

function kindFrom(input) {
  const kind = String(input.kind || "").toLowerCase();
  if (kind === "scripted" || kind === "practice" || kind === "normal") return kind;
  if (input.scripted === "yes" || input.scripted === "on") return "scripted";
  return "normal";
}

async function renameLegacyGiveaways(db) {
  const now = new Date().toISOString();
  const moves = [
    ["practice-round", "drawing-1", "Practice round", "Test drawing"],
    ["special", "drawing-2", "Special giveaway", "Giveaway"],
  ];
  for (const [from, to, oldTitle, nextTitle] of moves) {
    const row = await db.get("SELECT id, title FROM giveaways WHERE slug = ?", [from]);
    if (!row) {
      const current = await db.get("SELECT id, title FROM giveaways WHERE slug = ?", [to]);
      if (current && current.title === oldTitle) {
        await db.run("UPDATE giveaways SET title = ?, updated_at = ? WHERE id = ?", [nextTitle, now, current.id]);
      }
      continue;
    }
    const taken = await db.get("SELECT id FROM giveaways WHERE slug = ?", [to]);
    if (taken) continue;
    const title = row.title === oldTitle ? nextTitle : row.title;
    await db.run("UPDATE giveaways SET slug = ?, title = ?, updated_at = ? WHERE id = ?", [to, title, now, row.id]);
  }
}

async function tuneGiveaways(db) {
  const now = new Date().toISOString();
  const titled = [
    ["wemakedevs-keychron", "Keychron keyboards from WeMakeDevs", "5 Keychron keyboards from WeMakeDevs", 5],
    ["torc-amazon", "$100 Amazon gift cards from Torc", "2 × $100 Amazon gift cards from Torc", 2],
  ];
  for (const [slug, oldTitle, title, winners] of titled) {
    const row = await db.get("SELECT id, title, winners_count FROM giveaways WHERE slug = ?", [slug]);
    if (!row) continue;
    const nextTitle = row.title === oldTitle ? title : row.title;
    const count = Math.max(Number(row.winners_count) || 1, winners);
    await db.run("UPDATE giveaways SET title = ?, winners_count = ?, updated_at = ? WHERE id = ?", [nextTitle, count, now, row.id]);
  }
  const air = await db.get("SELECT id, title, prize FROM giveaways WHERE slug = ?", ["laravel-macbook"]);
  if (air && (/macbook pro/i.test(`${air.title} ${air.prize}`))) {
    await db.run(
      "UPDATE giveaways SET title = ?, prize = ?, updated_at = ? WHERE id = ?",
      ["15-inch MacBook Air from Laravel", laravelPrize, now, air.id]
    );
  }
  for (const [slug, sponsorSlug] of Object.entries(SPONSOR_LINKS)) {
    await db.run(
      "UPDATE giveaways SET sponsor_slug = ? WHERE slug = ? AND (sponsor_slug IS NULL OR sponsor_slug = '')",
      [sponsorSlug, slug]
    );
  }
}

export function giveawayPrizeLine(giveaway) {
  const n = Number(giveaway?.winners_count) || 1;
  if (n <= 1) return "";
  const blob = `${giveaway.title || ""} ${giveaway.prize || ""}`.toLowerCase();
  if (blob.includes("keyboard")) return `${n} keyboards to give away`;
  if (blob.includes("gift card")) return `${n} gift cards to give away`;
  return `${n} winners to give away`;
}

export async function seedGiveaways(db) {
  await ensureDummyColumn(db);
  await ensureConsentColumn(db);
  await ensurePracticeColumns(db);
  await ensureSponsorSlug(db);
  await renameLegacyGiveaways(db);
  await tuneGiveaways(db);
  const now = new Date().toISOString();
  for (const item of SEED) {
    const existing = await db.get("SELECT id FROM giveaways WHERE slug = ?", [item.slug]);
    if (existing) continue;
    const kind = item.kind || (item.scripted ? "scripted" : "normal");
    await db.run(
      `INSERT INTO giveaways (slug, title, sponsor, sponsor_slug, prize, winners_count, status, scripted, kind, preset_name, preset_email, decoys, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', ?, ?)`,
      [item.slug, item.title, item.sponsor, item.sponsor_slug || "", item.prize, item.winners_count, item.status || "draft", kind === "scripted" ? 1 : 0, kind, now, now]
    );
  }
}

export async function listGiveaways(db) {
  return db.all("SELECT * FROM giveaways ORDER BY id");
}

export async function openGiveaways(db) {
  const rows = await db.all("SELECT * FROM giveaways WHERE status = 'open' ORDER BY id");
  return rows.filter((row) => giveawayKind(row) !== "scripted");
}

export async function giveawayBySlug(db, slug) {
  return db.get("SELECT * FROM giveaways WHERE slug = ?", [slug]);
}

const LIVE_KEY = "live_giveaway";

export async function setLiveGiveaway(db, slug) {
  const clean = String(slug || "").trim();
  if (!clean) return;
  await db.run(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [LIVE_KEY, clean]
  );
}

export async function liveGiveawaySlug(db) {
  const row = await db.get("SELECT value FROM settings WHERE key = ?", [LIVE_KEY]);
  return String(row?.value || "");
}

async function uniqueSlug(db, title) {
  const base = slugify(title);
  let slug = base;
  let n = 2;
  while (await db.get("SELECT id FROM giveaways WHERE slug = ?", [slug])) {
    slug = `${base}-${n}`;
    n += 1;
  }
  return slug;
}

export async function createGiveaway(db, input) {
  const title = cleanLine(input.title, 120);
  if (title.length < 2) throw new AppError("Add a title.");
  const now = new Date().toISOString();
  const slug = await uniqueSlug(db, title);
  const winners = clampWinners(input.winners_count);
  const row = await db.get(
    `INSERT INTO giveaways (slug, title, sponsor, sponsor_slug, prize, winners_count, status, scripted, kind, preset_name, preset_email, decoys, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    [
      slug,
      title,
      cleanLine(input.sponsor, 80),
      cleanLine(input.sponsor_slug, 40),
      cleanLine(input.prize, 200),
      winners,
      kindFrom(input) === "scripted" ? 1 : 0,
      kindFrom(input),
      cleanLine(input.preset_name, 80),
      cleanLine(input.preset_email, 200).toLowerCase(),
      cleanBlock(input.decoys),
      now,
      now,
    ]
  );
  return { id: Number(row.id), slug };
}

function clampWinners(value) {
  const n = Number.parseInt(String(value ?? "1"), 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(20, n);
}

function cleanBlock(value) {
  return String(value ?? "").replace(/\r\n/g, "\n").split("\n").map((line) => cleanLine(line, 80)).filter(Boolean).slice(0, 40).join("\n");
}

export async function updateGiveaway(db, input) {
  const id = Number(input.id);
  const row = await db.get("SELECT * FROM giveaways WHERE id = ?", [id]);
  if (!row) throw new AppError("That giveaway is gone.");
  if (input.note === "preset") {
    await db.run(
      "UPDATE giveaways SET preset_name = ?, preset_email = ?, updated_at = ? WHERE id = ?",
      [
        cleanLine(input.preset_name, 80),
        input.preset_email !== undefined ? cleanLine(input.preset_email, 200).toLowerCase() : row.preset_email,
        new Date().toISOString(),
        id,
      ]
    );
    return;
  }
  const extrasOnly = input.note === "extras";
  const title = extrasOnly ? row.title : cleanLine(input.title, 120);
  if (!extrasOnly && title.length < 2) throw new AppError("Add a title.");
  const kind = input.kind !== undefined || input.scripted !== undefined ? kindFrom(input) : giveawayKind(row);
  const presetName = input.preset_name !== undefined ? cleanLine(input.preset_name, 80) : row.preset_name;
  const presetEmail = input.preset_email !== undefined ? cleanLine(input.preset_email, 200).toLowerCase() : row.preset_email;
  const decoys = input.decoys !== undefined ? cleanBlock(input.decoys) : row.decoys;
  await db.run(
    `UPDATE giveaways SET title = ?, sponsor = ?, sponsor_slug = ?, prize = ?, winners_count = ?, scripted = ?, kind = ?, preset_name = ?, preset_email = ?, decoys = ?, updated_at = ? WHERE id = ?`,
    [
      title,
      extrasOnly || input.sponsor === undefined ? row.sponsor : cleanLine(input.sponsor, 80),
      extrasOnly || input.sponsor_slug === undefined ? (row.sponsor_slug || "") : cleanLine(input.sponsor_slug, 40),
      extrasOnly || input.prize === undefined ? row.prize : cleanLine(input.prize, 200),
      extrasOnly || input.winners_count === undefined ? Number(row.winners_count) || 1 : clampWinners(input.winners_count),
      kind === "scripted" ? 1 : 0,
      kind,
      presetName,
      presetEmail,
      decoys,
      new Date().toISOString(),
      id,
    ]
  );
}

export async function setGiveawayStatus(db, id, status) {
  if (status !== "open" && status !== "closed") throw new AppError("That status isn’t available.");
  const row = await db.get("SELECT id, scripted FROM giveaways WHERE id = ?", [id]);
  if (!row) throw new AppError("That giveaway is gone.");
  await db.run("UPDATE giveaways SET status = ?, updated_at = ? WHERE id = ?", [status, new Date().toISOString(), id]);
}

export async function deleteGiveaway(db, id) {
  const row = await db.get("SELECT id FROM giveaways WHERE id = ?", [id]);
  if (!row) throw new AppError("That giveaway is gone.");
  await db.run("DELETE FROM giveaway_winners WHERE giveaway_id = ?", [id]);
  await db.run("DELETE FROM giveaway_entries WHERE giveaway_id = ?", [id]);
  await db.run("DELETE FROM giveaways WHERE id = ?", [id]);
}

export async function removeEntry(db, id) {
  const row = await db.get("SELECT giveaway_id FROM giveaway_entries WHERE id = ?", [id]);
  const res = await db.run("DELETE FROM giveaway_entries WHERE id = ?", [id]);
  if (!res.changes) throw new AppError("That entry is gone.");
  return Number(row?.giveaway_id || 0);
}

export async function listEntries(db, giveawayId) {
  return db.all("SELECT * FROM giveaway_entries WHERE giveaway_id = ? ORDER BY id", [giveawayId]);
}

export async function listWinners(db, giveawayId) {
  return db.all("SELECT * FROM giveaway_winners WHERE giveaway_id = ? ORDER BY id", [giveawayId]);
}

export async function entryCount(db, giveawayId) {
  const row = await db.get("SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?", [giveawayId]);
  return Number(row?.n || 0);
}

export async function giveawaySnapshot(db, slug) {
  const giveaway = await giveawayBySlug(db, slug);
  if (!giveaway) return null;
  const entries = await listEntries(db, giveaway.id);
  const winners = await listWinners(db, giveaway.id);
  const active = winners.filter((row) => row.status === "winner");
  const current = winners.filter((row) => row.status === "winner" || row.status === "practice").at(-1);
  return {
    id: Number(giveaway.id),
    slug: giveaway.slug,
    title: giveaway.title,
    status: giveaway.status,
    kind: giveawayKind(giveaway),
    prize: giveaway.prize || "",
    sponsor: giveaway.sponsor || "",
    sponsorSlug: giveaway.sponsor_slug || "",
    count: entries.length,
    names: entries.map((entry) => onScreen(entry.name)),
    winner: current?.name || "",
    winners: active.map((row) => row.name),
    winnersCount: Number(giveaway.winners_count) || 1,
    accepting: acceptsPublicEntries(giveaway),
  };
}

export async function giveawayBoard(db) {
  const open = await openGiveaways(db);
  const cards = [];
  for (const giveaway of open) {
    const snap = await giveawaySnapshot(db, giveaway.slug);
    cards.push({
      ...snap,
      prize: giveaway.prize || "",
      sponsor: giveaway.sponsor || "",
    });
  }
  return cards;
}

/** Hidden rehearsal. Practice rounds stay available with live entries. Prize drawings do not. */
export async function testSpinInfo(db, giveaway) {
  const kind = giveawayKind(giveaway);
  const real = await db.get(
    "SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ? AND is_dummy = 0",
    [giveaway.id]
  );
  const openToPublic = giveaway.status === "open" && kind === "normal";
  const allowed = kind === "scripted" || kind === "practice" || (Number(real?.n || 0) === 0 && !openToPublic);
  const rows = await db.all(
    "SELECT name, is_dummy FROM giveaway_entries WHERE giveaway_id = ? ORDER BY id",
    [giveaway.id]
  );
  const decoys = String(giveaway.decoys || "").split("\n").map((line) => line.trim()).filter(Boolean);
  const picks = rows.filter((row) => (kind === "practice" ? !Number(row.is_dummy) : Number(row.is_dummy))).map((row) => row.name);
  return {
    allowed,
    record: kind === "practice" && allowed,
    dummies: picks,
    reel: [...new Set([...rows.map((row) => onScreen(row.name)), ...decoys.map((line) => onScreen(line))])].filter(Boolean),
  };
}

export async function recordPracticeSpin(db, slug, name) {
  const giveaway = await giveawayBySlug(db, slug);
  if (!giveaway || giveawayKind(giveaway) !== "practice") throw new AppError("That drawing isn’t a practice round.");
  const shown = cleanLine(name, 80);
  if (shown.length < 2) throw new AppError("Type a name to land on.");
  await db.run("DELETE FROM giveaway_winners WHERE giveaway_id = ? AND status = 'practice'", [giveaway.id]);
  await db.run(
    `INSERT INTO giveaway_winners (giveaway_id, entry_id, name, email, email_key, status, drawn_at)
     VALUES (?, NULL, ?, '', '', 'practice', ?)`,
    [giveaway.id, shown, new Date().toISOString()]
  );
  return { winner: shown };
}

export async function submitEntry(db, input, { secret, ip }) {
  if (cleanLine(input.company_site, 80)) return { ok: true, silent: true };
  if (!rateOk(ip || "local")) throw new AppError("Too many tries. Wait a few minutes.");
  const slug = cleanLine(input.giveaway, 60);
  const giveaway = await giveawayBySlug(db, slug);
  const invited = giveaway && giveawayKind(giveaway) === "scripted" && privateKeyMatches(secret, giveaway, input.private_key);
  if (!giveaway || giveaway.status !== "open" || (giveawayKind(giveaway) === "scripted" && !invited)) {
    throw new AppError("That drawing isn’t open.");
  }
  const name = cleanLine(input.name, 60);
  const email = cleanLine(input.email, 200).toLowerCase();
  if (!validName(name)) throw new AppError("Use your name, letters only, up to 60 characters.");
  if (badName(name)) throw new AppError("Please use a name we can say on stream.");
  if (!validEmail(email)) throw new AppError("That email doesn’t look right.");
  const domain = email.slice(email.lastIndexOf("@") + 1);
  if (DISPOSABLE.has(domain)) throw new AppError("Use a regular email address.");
  const us = input.us === "yes" || input.us === "on";
  const adult = input.adult === "yes" || input.adult === "on";
  if (!us) throw new AppError("Confirm that you live in the United States.");
  if (!adult) throw new AppError("Confirm that you are 18 or older.");
  if (input.sponsors !== "yes") throw new AppError("Agree that the sponsors can contact you.");
  if (input.release !== "yes") throw new AppError("Agree to the winner announcement and post.");
  const token = readFormToken(secret, input.form_token);
  const now = Date.now();
  if (!token || token.id !== Number(giveaway.id) || now - token.openedAt < MIN_FILL_MS || token.openedAt > now + 5000 || now - token.openedAt > TOKEN_TTL_MS) {
    throw new AppError("That was too fast, or the form expired. Refresh the page and try again.");
  }
  const key = emailKey(email);
  const existing = await db.get("SELECT id FROM giveaway_entries WHERE giveaway_id = ? AND email_key = ?", [giveaway.id, key]);
  if (existing) throw new AppError("You’re already entered in this drawing.");
  const hash = ipHash(secret, ip);
  const prior = await db.get(
    "SELECT COUNT(DISTINCT email_key) AS n FROM giveaway_entries WHERE ip_hash = ? AND email_key != ? AND is_dummy = 0",
    [hash, key]
  );
  const flagged = Number(prior?.n || 0) + 1 > 3 ? 1 : 0;
  try {
    const row = await db.get(
      `INSERT INTO giveaway_entries (giveaway_id, name, email, email_key, ip_hash, flagged, is_dummy, is_practice, created_at, consented_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?) RETURNING id`,
      [giveaway.id, name, email, key, hash, flagged, giveawayKind(giveaway) === "practice" ? 1 : 0, new Date(now).toISOString(), new Date(now).toISOString()]
    );
    return { ok: true, silent: false, slug: giveaway.slug, entryId: Number(row.id), giveawayId: Number(giveaway.id) };
  } catch (err) {
    if (/UNIQUE|duplicate key/i.test(String(err?.message || ""))) {
      throw new AppError("You’re already entered in this drawing.");
    }
    throw err;
  }
}

async function wonKeys(db) {
  const rows = await db.all(
    `SELECT w.email_key FROM giveaway_winners w
     JOIN giveaways g ON g.id = w.giveaway_id
     LEFT JOIN giveaway_entries e ON e.id = w.entry_id
     WHERE w.status = 'winner' AND w.email_key != '' AND g.kind != 'practice' AND (e.id IS NULL OR e.is_dummy = 0)`
  );
  return new Set(rows.map((row) => row.email_key));
}

async function activeWinnerCount(db, giveawayId) {
  const row = await db.get("SELECT COUNT(*) AS n FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner'", [giveawayId]);
  return Number(row?.n || 0);
}

function onScreen(name) {
  return publicName({ name });
}

export async function drawPicker(db, slug, { redraw = false } = {}) {
  const giveaway = await giveawayBySlug(db, slug);
  if (!giveaway) throw new AppError("That giveaway is gone.");
  const kind = giveawayKind(giveaway);
  const preset = cleanLine(giveaway.preset_name, 80);
  const guided = (kind === "scripted" || kind === "practice") && Boolean(preset);
  let skipKey = "";
  if (redraw) {
    const current = await db.get(
      "SELECT id, entry_id, email_key FROM giveaway_winners WHERE giveaway_id = ? AND status = 'winner' ORDER BY id DESC LIMIT 1",
      [giveaway.id]
    );
    if (!current && !guided) throw new AppError("Draw a winner before you re-draw.");
    if (current) {
      skipKey = current.email_key || "";
      await db.run("UPDATE giveaway_winners SET status = 'forfeited' WHERE id = ?", [current.id]);
    }
  }
  const taken = await activeWinnerCount(db, giveaway.id);
  if (!redraw && !guided && taken >= Number(giveaway.winners_count)) throw new AppError("Every winner for this drawing is already picked.");
  const now = new Date().toISOString();
  if (kind === "scripted" && !preset) throw new AppError("Type the preset winner before you draw a scripted round.");
  if (guided) {
    await db.run(
      `INSERT INTO giveaway_winners (giveaway_id, entry_id, name, email, email_key, status, drawn_at)
       VALUES (?, NULL, ?, ?, ?, 'winner', ?)`,
      [giveaway.id, preset, cleanLine(giveaway.preset_email, 200).toLowerCase(), emailKey(giveaway.preset_email), now]
    );
    if (kind === "scripted" && taken + 1 >= Number(giveaway.winners_count)) {
      await db.run("UPDATE giveaways SET status = 'drawn', updated_at = ? WHERE id = ?", [now, giveaway.id]);
    }
    return { giveaway, winner: preset, decoys: await scriptedReel(db, giveaway, preset), place: taken + 1, total: Number(giveaway.winners_count) || 1 };
  }
  const practice = kind === "practice";
  const blocked = practice ? new Set() : await wonKeys(db);
  const entries = await listEntries(db, giveaway.id);
  const eligible = entries.filter((entry) => entry.email_key !== skipKey && (practice || Number(entry.is_dummy) || !blocked.has(entry.email_key)));
  if (!eligible.length) throw new AppError("Nobody eligible is left for this drawing.");
  const pick = eligible[crypto.randomInt(eligible.length)];
  const shown = onScreen(pick.name);
  await db.run(
    `INSERT INTO giveaway_winners (giveaway_id, entry_id, name, email, email_key, status, drawn_at)
     VALUES (?, ?, ?, ?, ?, 'winner', ?)`,
    [giveaway.id, pick.id, shown, pick.email, pick.email_key, now]
  );
  if (!practice && taken + 1 >= Number(giveaway.winners_count)) {
    await db.run("UPDATE giveaways SET status = 'drawn', updated_at = ? WHERE id = ?", [now, giveaway.id]);
  }
  const others = entries.filter((entry) => entry.id !== pick.id).map((entry) => onScreen(entry.name));
  return { giveaway, winner: shown, decoys: others.slice(0, 24), place: taken + 1, total: Number(giveaway.winners_count) || 1 };
}

export async function scriptedReel(db, giveaway, winner) {
  const dummies = await db.all(
    "SELECT name FROM giveaway_entries WHERE giveaway_id = ? ORDER BY is_dummy, id",
    [giveaway.id]
  );
  const dummyNames = dummies.map((row) => onScreen(row.name)).filter((name) => name && name !== winner);
  const custom = String(giveaway.decoys || "").split("\n").map((line) => line.trim()).filter(Boolean).map((line) => onScreen(line)).filter((name) => name && name !== winner);
  const reel = [...new Set([...dummyNames, ...custom])];
  if (reel.length) return reel.slice(0, 40);
  return STOCK_DECOYS.filter((name) => name !== winner);
}

const DUMMY_FIRST = ["Maya", "Jonah", "Priya", "Luis", "Hannah", "Owen", "Sofia", "Marcus", "Elena", "Noah", "Aisha", "Caleb", "Nora", "Felix", "Leila", "Hugo", "Mina", "Andre", "Rosa", "Theo"];
const DUMMY_LAST = ["Nguyen", "Patel", "Garcia", "Brooks", "Kim", "Walker", "Singh", "Diaz", "Cohen", "Murphy", "Ali", "Berg", "Santos", "Ibrahim", "Clark", "Sato", "Moreau", "Okoye", "Silva", "Novak"];

export async function seedDummyEntries(db, id, count) {
  const giveaway = await db.get("SELECT id FROM giveaways WHERE id = ?", [id]);
  if (!giveaway) throw new AppError("That giveaway is gone.");
  const requested = Number.parseInt(String(count ?? "50"), 10);
  const n = Math.min(200, Math.max(1, Number.isFinite(requested) ? requested : 50));
  const existing = await db.all("SELECT email_key FROM giveaway_entries WHERE giveaway_id = ?", [id]);
  const used = new Set(existing.map((row) => row.email_key));
  const now = new Date().toISOString();
  let made = 0;
  let i = 0;
  while (made < n && i < n + used.size + 400) {
    const first = DUMMY_FIRST[i % DUMMY_FIRST.length];
    const last = DUMMY_LAST[Math.floor(i / DUMMY_FIRST.length) % DUMMY_LAST.length];
    const extra = Math.floor(i / (DUMMY_FIRST.length * DUMMY_LAST.length));
    const local = `${first}.${last}${extra ? extra : ""}`.toLowerCase();
    const email = `${local}@example.test`;
    const key = emailKey(email);
    i += 1;
    if (used.has(key)) continue;
    used.add(key);
    await db.run(
      `INSERT INTO giveaway_entries (giveaway_id, name, email, email_key, ip_hash, flagged, is_dummy, is_practice, created_at)
       VALUES (?, ?, ?, ?, '', 0, 1, 0, ?)`,
      [id, `${first} ${last}`, email, key, now]
    );
    made += 1;
  }
  return made;
}

export async function clearDummyEntries(db, id) {
  const giveaway = await db.get("SELECT id FROM giveaways WHERE id = ?", [id]);
  if (!giveaway) throw new AppError("That giveaway is gone.");
  await db.run("DELETE FROM giveaway_entries WHERE giveaway_id = ? AND is_dummy = 1", [id]);
}

export async function resetDraw(db, id) {
  const row = await db.get("SELECT id, status FROM giveaways WHERE id = ?", [id]);
  if (!row) throw new AppError("That giveaway is gone.");
  await db.run("DELETE FROM giveaway_winners WHERE giveaway_id = ?", [id]);
  if (row.status === "drawn") {
    await db.run("UPDATE giveaways SET status = 'open', updated_at = ? WHERE id = ?", [new Date().toISOString(), id]);
  }
}

export async function entrantRows(db, slug) {
  const dummy = "AND giveaway_entries.is_dummy = 0";
  const order = "ORDER BY giveaway_entries.is_practice, giveaway_entries.id";
  if (!slug) {
    return db.all(
      `SELECT giveaways.title AS giveaway, giveaway_entries.name, giveaway_entries.email, giveaway_entries.created_at, giveaway_entries.flagged, giveaway_entries.is_practice, giveaway_entries.consented_at
       FROM giveaway_entries JOIN giveaways ON giveaways.id = giveaway_entries.giveaway_id
       WHERE giveaway_entries.is_dummy = 0
       ${order}`
    );
  }
  return db.all(
    `SELECT giveaways.title AS giveaway, giveaway_entries.name, giveaway_entries.email, giveaway_entries.created_at, giveaway_entries.flagged, giveaway_entries.is_practice, giveaway_entries.consented_at
     FROM giveaway_entries JOIN giveaways ON giveaways.id = giveaway_entries.giveaway_id
     WHERE giveaways.slug = ? ${dummy} ${order}`,
    [slug]
  );
}

export function entriesCsv(rows) {
  const lines = ["giveaway,name,email,entered_at,flagged,practice,sponsor_contact_ok"];
  for (const row of rows) {
    lines.push([row.giveaway, row.name, row.email, row.created_at, Number(row.flagged) ? "yes" : "no", Number(row.is_practice) ? "yes" : "no", row.consented_at ? "yes" : "no"].map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

function csvCell(value) {
  const text = String(value ?? "");
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}
