import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalCode, clearCookie, codeHash, codesEqual, generateCode, readSession, safeEqualHex, sessionCookie, signSession } from "./auth.js";
import { openDatabase } from "./db.js";
import {
  AppError,
  addLead,
  addSponsor,
  book,
  deleteSponsor,
  confirmKunal,
  confirmLaravel,
  confirmLuke,
  confirmMux,
  confirmRenderAtl,
  confirmResend,
  confirmTorc,
  confirmUnkey,
  refreshTightenWordmark,
  ensureAccessCodes,
  ensureWebsites,
  getLogo,
  getSponsor,
  leadsCsv,
  listLeads,
  listSponsors,
  parseStart,
  pickerLabel,
  regenerateInvite,
  releaseBooking,
  removeLogo,
  saveAssets,
  scheduleRows,
  seedIfEmpty,
  updateSponsor,
} from "./domain.js";
import { boundaryFrom, parseMultipart } from "./multipart.js";
import { prizePlain } from "./brands.js";
import { applyHome } from "./campaign.js";
import { tiersHtml } from "./pitch.js";
import { GAME_NIGHT_URL, scheduleHtml, onAir } from "./schedule.js";
import { tickerText } from "./ticker.js";
import { liveFundraiser } from "./tiltify.js";
import { privateKeyMatches, privateEntryKey, scriptedReel,
  clearDummyEntries,
  createGiveaway,
  deleteGiveaway,
  drawPicker,
  entrantRows,
  entriesCsv,
  entryCount,
  formToken,
  deviceCookie,
  entryStillThere,
  giveawayBoard,
  acceptsPublicEntries,
  giveawayBySlug,
  giveawayKind,
  giveawaySnapshot,
  liveDeviceEntries,
  signDeviceEntries,
  listEntries,
  listGiveaways,
  liveGiveawaySlug,
  openGiveaways,
  removeEntry,
  resetDraw,
  recordPracticeSpin,
  seedDummyEntries,
  seedGiveaways,
  setGiveawayStatus,
  setLiveGiveaway,
  SLUG_ALIASES,
  submitEntry,
  testSpinInfo,
  updateGiveaway,
} from "./picker.js";
import { drawCredit } from "./brands.js";
import { DRAW_VERSION, entryUrlFor, renderDrawScreen, renderGiveawayAdmin, renderGiveawayDetail, renderPickerEnter } from "./pickerpages.js";
import QRCode from "qrcode";
import { zipStore } from "./zip.js";
import {
  closedPrizeSlugs,
  drawLog,
  drawWinner,
  entryCounts,
  entrantCsv,
  prizeCatalog,
  redrawWinner,
  saveEntry,
} from "./giveaway.js";
import {
  galleryCopy,
  modeFrom,
  renderDraw,
  renderEnter,
  renderGallery,
  renderLiveAlerts,
  renderLiveGoal,
  renderLiveTicker,
  renderRules,
  renderUpNext,
  renderWinnerCard,
} from "./showpages.js";
import {
  addGuest,
  blockSlot,
  guestDuring,
  icsFor,
  listBlocks,
  listGuests,
  moveGuest,
  requestGuest,
  runOfShowCsv,
  saveStreamyardLink,
  setGuestStatus,
  streamyardLink,
  unblockSlot,
} from "./guests.js";
import { renderGuestAdmin, renderGuestConfirm, renderGuests } from "./guestpages.js";
import { flashFrom, renderAdmin, renderAdminLogin, renderDenied, renderLogin, renderPortalDirectory, renderSponsor } from "./pages.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const failures = [];

export class ConfigError extends Error {}

function header(req, name) {
  const value = req.headers[name];
  if (Array.isArray(value)) return value[0] || "";
  return value || "";
}

function loadOrCreate(file, create) {
  try {
    return { value: fs.readFileSync(file, "utf8").trim(), created: false };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const value = create();
  try {
    fs.writeFileSync(file, `${value}\n`, { mode: 0o600, flag: "wx" });
    return { value, created: true };
  } catch (err) {
    if (err.code === "EEXIST") return { value: fs.readFileSync(file, "utf8").trim(), created: false };
    throw err;
  }
}

function resolveCode(env, { key, file, memory, dir }) {
  const provided = env[key];
  let code = provided == null ? "" : canonicalCode(provided);
  let generated = "";
  if (code) {
    return { code, generated };
  }
  if (!memory && provided == null) {
    if (!code) {
      const loaded = loadOrCreate(path.join(dir, file), generateCode);
      code = loaded.value;
      if (loaded.created) generated = loaded.value;
    }
  } else if (provided == null) {
    code = generateCode();
    generated = code;
  }
  return { code: canonicalCode(code), generated };
}

function resolveSecrets(env) {
  const databaseUrl = env.DATABASE_URL || "";
  const memory = env.SQLITE_PATH === ":memory:";
  const dir = env.DATA_DIR || "/tmp/xmas-stream";
  let sessionSecret = env.SESSION_SECRET || "";
  if (databaseUrl) {
    if (!sessionSecret) throw new ConfigError("SESSION_SECRET is required when DATABASE_URL is set. Unkey disk does not survive a restart, so the signing key has to live in the environment.");
  } else if (!memory && !sessionSecret) {
    sessionSecret = loadOrCreate(path.join(dir, "session-secret"), () => generateCode() + generateCode()).value;
  } else if (!sessionSecret) {
    sessionSecret = generateCode() + generateCode();
  }
  if (sessionSecret.length < 16) throw new ConfigError("SESSION_SECRET needs at least 16 characters.");
  const admin = resolveCode(env, { key: "ADMIN_CODE", file: "admin-code", memory, dir });
  const sponsor = resolveCode(env, { key: "SPONSOR_CODE", file: "sponsor-code", memory, dir });
  if (admin.code && sponsor.code && admin.code === sponsor.code) {
    throw new ConfigError("ADMIN_CODE and SPONSOR_CODE have to be different.");
  }
  return {
    sessionSecret,
    adminCode: admin.code,
    sponsorCode: sponsor.code,
    generatedAdminCode: admin.generated,
    generatedSponsorCode: sponsor.generated,
    databaseUrl,
  };
}

export async function createApp(env = {}) {
  const secrets = resolveSecrets(env);
  const sqlitePath = env.SQLITE_PATH || path.join(env.DATA_DIR || "/tmp/xmas-stream", "portal.sqlite");
  const db = await openDatabase({ databaseUrl: secrets.databaseUrl, sqlitePath });
  await db.migrate();
  await seedIfEmpty(db, secrets.sessionSecret, secrets.adminCode);
  await confirmLaravel(db);
  await confirmLuke(db);
  await confirmKunal(db);
  await confirmRenderAtl(db);
  await refreshTightenWordmark(db);
  await confirmUnkey(db);
  await confirmTorc(db);
  await confirmMux(db);
  await confirmResend(db);
  await seedGiveaways(db);
  await ensureWebsites(db);
  await ensureAccessCodes(db, secrets.sessionSecret, secrets.adminCode);
  const caps = { platinum: 0, gold: 0 };
  const publicDir = path.resolve(env.PUBLIC_DIR || path.join(root, "..", "public"));
  const config = {
    ...secrets,
    caps,
    ephemeral: !secrets.databaseUrl,
    appBaseUrl: (env.APP_BASE_URL || "").replace(/\/$/, ""),
    publicDir,
    sqlitePath,
    tiltify: {
      token: String(env.TILTIFY_TOKEN || ""),
      clientId: String(env.TILTIFY_CLIENT_ID || ""),
      clientSecret: String(env.TILTIFY_CLIENT_SECRET || ""),
      campaignId: String(env.TILTIFY_CAMPAIGN_ID || ""),
    },
  };

  async function handle(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    try {
      if (req.method === "GET" && url.pathname === "/health") {
        return json(res, 200, {
          ok: true,
          adminCodeSet: Boolean(config.adminCode),
          sponsorCodeSet: Boolean(config.sponsorCode),
          tiltifyTokenSet: Boolean(config.tiltify.token || (config.tiltify.clientId && config.tiltify.clientSecret)),
        });
      }
      if (req.method !== "GET" && req.method !== "POST") return text(res, 405, "Method not allowed\n");
      if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) {
        await routeAdmin(req, res, url, db, config);
        return;
      }
      if (url.pathname === "/portal" || url.pathname.startsWith("/portal/")) {
        await routePortal(req, res, url, db, config);
        return;
      }
      if (await routeShow(req, res, url, db, config)) return;
      if (req.method !== "GET") return text(res, 405, "Method not allowed\n");
      if (url.pathname === "/" || url.pathname === "/index.html" || url.pathname === "/sponsor" || url.pathname === "/sponsor.html") {
        const sponsors = await listSponsors(db, config.sessionSecret);
        const file = url.pathname === "/sponsor" || url.pathname === "/sponsor.html" ? "sponsor.html" : "index.html";
        const raw = await fs.promises.readFile(path.join(publicDir, file), "utf8");
        const live = await liveFundraiser(config.tiltify);
        const body = applyHome(raw, sponsors, live.raised).replaceAll("__TIERS__", tiersHtml(sponsors, config.caps)).replaceAll("__SCHEDULE__", scheduleHtml());
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "no-cache");
        res.end(body);
        return;
      }
      await serveStatic(res, url.pathname, publicDir, config.tiltify);
    } catch (err) {
      if (err instanceof AppError || err.status) {
        const message = err instanceof AppError ? err.message : "That didn’t work.";
        if (req.method === "POST") {
          const target = url.pathname === "/admin" || url.pathname.startsWith("/admin/") ? "/admin" : "/portal";
          return redirect(res, `${target}?error=${encodeURIComponent(message)}`);
        }
        const page = url.pathname === "/admin" || url.pathname.startsWith("/admin/") ? renderAdminLogin : renderLogin;
        return html(res, err.status || 400, page({ flash: { saved: "", error: message } }));
      }
      console.error(err);
      html(res, 500, renderLogin({ flash: { saved: "", error: "Something went wrong on the server." } }));
    }
  }

  return {
    handle,
    config,
    db,
    generatedAdminCode: secrets.generatedAdminCode,
    generatedSponsorCode: secrets.generatedSponsorCode,
    async close() {
      await db.close();
    },
  };
}

async function routeAdmin(req, res, url, db, config) {
  if (url.pathname === "/admin/api/sponsor-codes" && req.method === "GET") {
    return sponsorCodesApi(req, res, db, config);
  }
  if (req.method === "POST") assertSameOrigin(req);
  if (url.pathname === "/admin/login" && req.method === "GET") return redirect(res, "/admin");
  if (url.pathname === "/admin/login" && req.method === "POST") {
    const fields = await readForm(req);
    return loginAdmin(req, res, db, config, fields.code || "");
  }
  if (url.pathname === "/admin/logout" && req.method === "POST") return finishLogout(req, res, "/admin");

  const session = await currentSession(req, db, config);
  const leadFile = url.pathname.match(/^\/admin\/leads\/(\d+)\.csv$/);
  if ((url.pathname === "/admin/leads.csv" || leadFile) && req.method === "GET") {
    return sendLeads(res, db, session, leadFile ? Number(leadFile[1]) : null);
  }
  const giveawayFile = url.pathname.match(/^\/admin\/giveaway(?:\/([a-z0-9-]+))?\.csv$/);
  if (giveawayFile && req.method === "GET") return sendGiveaway(res, db, session, giveawayFile[1] || "");
  if (url.pathname === "/admin/leads" && req.method === "POST") return postLead(req, res, db, session);
  if (url.pathname === "/admin/sponsors" && req.method === "POST") return postAddSponsor(req, res, db, config, session);
  if (url.pathname === "/admin/booking" && req.method === "POST") return postAdminBooking(req, res, db, session);
  if (url.pathname === "/admin/invite" && req.method === "POST") return postInvite(req, res, db, config, session);
  if (url.pathname === "/admin/sponsor" && req.method === "POST") return postEditSponsor(req, res, db, config, session);
  if (url.pathname === "/admin/sponsor/delete" && req.method === "POST") return postDeleteSponsor(req, res, db, session);
  if (url.pathname === "/admin/guests/run-of-show.csv" && req.method === "GET") return sendRunOfShow(res, db, session);
  if (url.pathname.startsWith("/admin/guests")) return routeGuestAdmin(req, res, url, db, config, session);
  if (url.pathname.startsWith("/admin/giveaways")) return routePickerAdmin(req, res, url, db, config, session);
  if (req.method !== "GET") throw new AppError("That page isn’t here.", 404);
  if (url.pathname !== "/admin") throw new AppError("That page isn’t here.", 404);
  if (!session) return html(res, 200, renderAdminLogin({ flash: flashFrom(url) }));
  if (session.role !== "admin") return html(res, 403, renderDenied());
  const sponsors = await listSponsors(db, config.sessionSecret, { withCodes: true });
  const prizes = await prizeBoard(db, sponsors);
  const counts = await entryCounts(db, prizes);
  const live = await liveFundraiser(config.tiltify);
  return html(
    res,
    200,
    renderAdmin({
      sponsors,
      caps: config.caps,
      flash: flashFrom(url),
      base: baseUrl(req, config),
      ephemeral: config.ephemeral,
      raised: live.raised,
      giveaway: {
        total: counts.total,
        lines: prizes.map((prize) => `${prizePlain(prize.prize)}: ${counts.counts.get(prize.slug) || 0} in the pool`),
      },
    })
  );
}

async function prizeBoard(db, sponsors) {
  const closed = await closedPrizeSlugs(db);
  return prizeCatalog(sponsors).map((prize) => ({ ...prize, closed: closed.has(prize.slug) }));
}

const enterHits = new Map();

function entryAllowed(ip) {
  const now = Date.now();
  const recent = (enterHits.get(ip) || []).filter((at) => now - at < 15 * 60 * 1000);
  if (recent.length >= 8) return false;
  recent.push(now);
  enterHits.set(ip, recent);
  return true;
}

async function routeShow(req, res, url, db, config) {
  if (url.pathname === "/api/live/goal" && req.method === "GET") {
    const data = await liveFundraiser(config.tiltify);
    json(res, 200, { goal: data.goal, raised: data.raised, source: data.source, donations: data.donations });
    return true;
  }
  if (url.pathname === "/overlays/pack.zip" && req.method === "GET") {
    await sendOverlayZip(res, config.publicDir);
    return true;
  }
  if (url.pathname === "/videorc-banner.zip" && req.method === "GET") {
    await sendVideorcZip(res);
    return true;
  }
  if (url.pathname === "/overlays" && req.method === "GET") {
    const sponsors = await listSponsors(db, config.sessionSecret);
    const items = await overlayItems(config.publicDir);
    const copy = galleryCopy(sponsors);
    html(res, 200, renderGallery({ items, ticker: copy.ticker, lines: copy.lines }));
    return true;
  }
  if (url.pathname === "/rules" && req.method === "GET") {
    const sponsors = await listSponsors(db, config.sessionSecret);
    html(res, 200, renderRules({ prizes: await prizeBoard(db, sponsors) }));
    return true;
  }
  const enterOne = url.pathname.match(/^\/enter\/([a-z0-9-]+)$/);
  if (enterOne && canonicalGiveawaySlug(enterOne[1]) !== enterOne[1]) {
    redirectPermanent(res, `/enter/${canonicalGiveawaySlug(enterOne[1])}`);
    return true;
  }
  if ((url.pathname === "/enter" || enterOne) && req.method === "GET") {
    const selected = enterOne ? canonicalGiveawaySlug(enterOne[1]) : "";
    let error = url.searchParams.get("error") || "";
    let visible;
    let privateKey = "";
    if (selected) {
      const giveaway = await giveawayBySlug(db, selected);
      if (!giveaway) {
        visible = [];
        if (!error) error = "That drawing isn’t here.";
      } else {
        privateKey = giveawayKind(giveaway) === "scripted" && giveaway.status === "open" && privateKeyMatches(config.sessionSecret, giveaway, url.searchParams.get("k")) ? url.searchParams.get("k") : "";
        visible = acceptsPublicEntries(giveaway) || privateKey ? [giveaway] : [];
      }
    } else {
      visible = await openGiveaways(db);
    }
    const remembered = await liveDeviceEntries(db, config.sessionSecret, readCookie(req, "giveaway_device"));
    html(res, 200, renderPickerEnter({
      giveaways: visible,
      selected,
      message: "",
      error,
      secret: config.sessionSecret,
      enteredIds: Object.keys(remembered).map(Number),
      remembered,
      justSaved: url.searchParams.get("saved") ? selected : "",
      privateKey,
    }));
    return true;
  }
  if ((url.pathname === "/enter" || enterOne) && req.method === "POST") {
    await postPickerEnter(req, res, db, config, enterOne ? enterOne[1] : "");
    return true;
  }
  if (url.pathname === "/live/goal" && req.method === "GET") {
    html(res, 200, renderLiveGoal(modeFrom(url)));
    return true;
  }
  if (url.pathname === "/live/alerts" && req.method === "GET") {
    html(res, 200, renderLiveAlerts(modeFrom(url)));
    return true;
  }
  if (url.pathname === "/live/ticker" && req.method === "GET") {
    const sponsors = await listSponsors(db, config.sessionSecret);
    html(res, 200, renderLiveTicker(modeFrom(url), tickerText(sponsors)));
    return true;
  }
  if (url.pathname === "/live/up-next" && req.method === "GET") {
    html(res, 200, renderUpNext(modeFrom(url), onAir(), await upNextGuest(db)));
    return true;
  }
  if (url.pathname === "/guests" && req.method === "GET") {
    const sponsors = await listSponsors(db, config.sessionSecret);
    html(res, 200, renderGuests({
      sponsors,
      guests: await listGuests(db),
      blocks: await listBlocks(db),
      message: url.searchParams.get("saved") ? "Request received. Jason will approve it before it shows on the schedule." : "",
      error: url.searchParams.get("error") || "",
    }));
    return true;
  }
  if (url.pathname === "/guests" && req.method === "POST") {
    await postGuest(req, res, db, config);
    return true;
  }
  const confirmIcs = url.pathname.match(/^\/guests\/c\/([a-f0-9]{32})\.ics$/);
  if (confirmIcs && req.method === "GET") {
    const guest = await db.get("SELECT * FROM guest_requests WHERE token = ? AND status = 'approved'", [confirmIcs[1]]);
    if (!guest) {
      html(res, 404, renderRules().replace("Giveaway rules", "Not found"));
      return true;
    }
    const body = icsFor(guest, await streamyardLink(db));
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=\"guest-slot.ics\"");
    res.end(body);
    return true;
  }
  const confirmPage = url.pathname.match(/^\/guests\/c\/([a-f0-9]{32})$/);
  if (confirmPage && req.method === "GET") {
    const guest = await db.get("SELECT * FROM guest_requests WHERE token = ? AND status = 'approved'", [confirmPage[1]]);
    if (!guest) {
      html(res, 404, renderGuests({ sponsors: [], guests: [], blocks: [], message: "", error: "That confirmation isn’t ready yet." }));
      return true;
    }
    html(res, 200, renderGuestConfirm({ guest, link: await streamyardLink(db) }));
    return true;
  }
  if (url.pathname === "/api/giveaways/board" && req.method === "GET") {
    const now = Date.now();
    const rows = await giveawayBoard(db);
    json(res, 200, {
      giveaways: rows.map((row) => ({
        ...row,
        formToken: row.id ? formToken(config.sessionSecret, row.id, now) : "",
      })),
    });
    return true;
  }
  if (url.pathname === "/api/giveaways/overview" && req.method === "GET") {
    const session = await currentSession(req, db, config);
    if (!session || session.role !== "admin") return json(res, 401, { error: "Sign in required." });
    const giveaways = await listGiveaways(db);
    const rows = [];
    for (const giveaway of giveaways) rows.push(await giveawaySnapshot(db, giveaway.slug));
    json(res, 200, { giveaways: rows.filter(Boolean) });
    return true;
  }
  const stateApi = url.pathname.match(/^\/api\/giveaways\/([a-z0-9-]+)\/state$/);
  if (stateApi && req.method === "GET") {
    const slug = canonicalGiveawaySlug(stateApi[1]);
    if (slug !== stateApi[1]) {
      redirect(res, `/api/giveaways/${slug}/state`);
      return true;
    }
    const snap = await giveawaySnapshot(db, slug);
    if (!snap) {
      json(res, 404, { error: "That drawing isn’t here." });
      return true;
    }
    const sponsors = await listSponsors(db, config.sessionSecret);
    const credit = drawCredit(sponsors.find((sponsor) => sponsor.slug === snap.sponsorSlug));
    json(res, 200, {
      ...snap,
      version: DRAW_VERSION,
      formToken: formToken(config.sessionSecret, snap.id, Date.now()),
      sponsorCredit: credit
        ? { name: credit.name, logo: credit.logo, href: credit.href || "", ink: Boolean(credit.ink) }
        : null,
    });
    return true;
  }
  const countApi = url.pathname.match(/^\/api\/giveaways\/([a-z0-9-]+)\/count$/);
  if (countApi && req.method === "GET") {
    const slug = canonicalGiveawaySlug(countApi[1]);
    const giveaway = await giveawayBySlug(db, slug);
    json(res, giveaway ? 200 : 404, { count: giveaway ? await entryCount(db, giveaway.id) : 0 });
    return true;
  }
  const enterApi = url.pathname.match(/^\/api\/giveaways\/([a-z0-9-]+)\/enter$/);
  if (enterApi && req.method === "POST") {
    await postGameNightEntry(req, res, db, config, canonicalGiveawaySlug(enterApi[1]));
    return true;
  }
  if (url.pathname === "/api/giveaways/live" && req.method === "GET") {
    json(res, 200, await liveDrawPayload(db, config));
    return true;
  }
  if (url.pathname === "/draw" || url.pathname.startsWith("/draw/")) {
    await routeDraw(req, res, url, db, config);
    return true;
  }
  return false;
}

async function upNextGuest(db) {
  const air = onAir();
  const guests = (await listGuests(db)).filter((guest) => guest.status === "approved");
  const window = air.current || air.next;
  if (!window) return "";
  const hits = guestDuring(guests, window.start, window.end);
  if (!hits.length) return "";
  const guest = hits[0];
  const handle = guest.handle ? `, @${String(guest.handle).replace(/^@/, "")}` : "";
  return `Guest: ${guest.name}${handle}`;
}

async function postGuest(req, res, db, config) {
  assertSameOrigin(req);
  const ip = header(req, "x-forwarded-for").split(",")[0].trim() || req.socket?.remoteAddress || "local";
  if (!entryAllowed(ip)) return redirect(res, "/guests?error=" + encodeURIComponent("Too many tries. Wait a few minutes."));
  const fields = await readForm(req);
  const sponsors = await listSponsors(db, config.sessionSecret);
  try {
    const saved = await requestGuest(db, fields, sponsors);
    return redirect(res, saved.silent ? "/guests?saved=1" : "/guests?saved=1");
  } catch (err) {
    if (err instanceof AppError) return redirect(res, "/guests?error=" + encodeURIComponent(err.message));
    throw err;
  }
}

async function routeGuestAdmin(req, res, url, db, config, session) {
  if (!session || session.role !== "admin") return html(res, 200, renderAdminLogin({ flash: { saved: "", error: "Jason’s code is required." } }));
  const sponsors = await listSponsors(db, config.sessionSecret);
  if (req.method === "POST") {
    const fields = await readForm(req);
    try {
      if (url.pathname === "/admin/guests/approve") await setGuestStatus(db, Number(fields.id), "approved");
      else if (url.pathname === "/admin/guests/decline") await setGuestStatus(db, Number(fields.id), "declined");
      else if (url.pathname === "/admin/guests/move") await moveGuest(db, Number(fields.id), fields.start_min);
      else if (url.pathname === "/admin/guests/block") await blockSlot(db, fields.start_min, fields.reason);
      else if (url.pathname === "/admin/guests/unblock") await unblockSlot(db, fields.start_min);
      else if (url.pathname === "/admin/guests/add") await addGuest(db, fields, sponsors);
      else if (url.pathname === "/admin/guests/streamyard") await saveStreamyardLink(db, fields.streamyard_guest_url);
      else throw new AppError("That page isn’t here.", 404);
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      return redirect(res, "/admin/guests?error=" + encodeURIComponent(err.message));
    }
    return redirect(res, "/admin/guests?saved=1");
  }
  if (url.pathname !== "/admin/guests") throw new AppError("That page isn’t here.", 404);
  const flash = flashFrom(url);
  if (url.searchParams.get("saved")) flash.saved = "Saved.";
  return html(res, 200, renderGuestAdmin({
    guests: await listGuests(db),
    blocks: await listBlocks(db),
    sponsors,
    link: await streamyardLink(db),
    flash,
  }));
}

async function sendRunOfShow(res, db, session) {
  if (!session || session.role !== "admin") {
    res.statusCode = 401;
    res.end("Jason’s code is required.\n");
    return;
  }
  const sponsors = await listSponsors(db, "");
  const body = runOfShowCsv(await listGuests(db), await listBlocks(db), sponsors);
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=\"run-of-show.csv\"");
  res.end(body);
}

async function overlayItems(publicDir) {
  const dir = path.join(publicDir, "overlays");
  let names = [];
  try { names = (await fs.promises.readdir(dir)).filter((name) => /\.(png|gif)$/i.test(name)).sort(); } catch { names = []; }
  return names.map((file) => ({ file, title: file.replace(/-/g, " ") }));
}

async function sendVideorcZip(res) {
  const dir = path.join(root, "..", "videorc-banner");
  const names = (await fs.promises.readdir(dir)).filter((name) => !name.startsWith("."));
  const files = [];
  for (const name of names) {
    const full = path.join(dir, name);
    if (!(await fs.promises.stat(full)).isFile()) continue;
    files.push({ name: `videorc-banner/${name}`, data: await fs.promises.readFile(full) });
  }
  const body = zipStore(files);
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", "attachment; filename=\"videorc-banner.zip\"");
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

async function sendOverlayZip(res, publicDir) {
  const dir = path.join(publicDir, "overlays");
  const names = (await fs.promises.readdir(dir)).filter((name) => /\.(png|gif)$/i.test(name));
  const files = [];
  for (const name of names) files.push({ name, data: await fs.promises.readFile(path.join(dir, name)) });
  const body = zipStore(files);
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", "attachment; filename=\"streamyard-overlays.zip\"");
  res.end(body);
}

async function postPickerEnter(req, res, db, config, slug) {
  assertSameOrigin(req);
  const ip = header(req, "x-forwarded-for").split(",")[0].trim() || req.socket?.remoteAddress || "local";
  const fields = await readForm(req);
  const keep = fields.private_key ? "k=" + encodeURIComponent(fields.private_key) + "&" : "";
  if (!fields.giveaway && slug) fields.giveaway = slug;
  if (!fields.giveaway) return postEnter(req, res, db, config, fields, ip);
  try {
    const giveaway = await giveawayBySlug(db, fields.giveaway);
    const remembered = await liveDeviceEntries(db, config.sessionSecret, readCookie(req, "giveaway_device"));
    const hinted = remembered[String(giveaway?.id)] || fields.device_entry;
    if (giveaway && await entryStillThere(db, giveaway.id, hinted)) {
      return redirect(res, `/enter/${encodeURIComponent(fields.giveaway)}?${keep}error=` + encodeURIComponent("You’re already entered in this drawing."));
    }
    const saved = await submitEntry(db, fields, { secret: config.sessionSecret, ip });
    if (!saved.silent && saved.entryId) {
      const next = { ...remembered, [saved.giveawayId]: saved.entryId };
      res.setHeader("Set-Cookie", deviceCookie(signDeviceEntries(config.sessionSecret, next), { secure: isHttps(req) }));
    }
    return redirect(res, `/enter/${saved.slug || fields.giveaway}?${keep}saved=1`);
  } catch (err) {
    if (err instanceof AppError) return redirect(res, `/enter/${encodeURIComponent(fields.giveaway)}?${keep}error=` + encodeURIComponent(err.message));
    throw err;
  }
}

/** The sign-up form on Game Night's /react page. Same checks as /enter, answered as JSON. */
async function postGameNightEntry(req, res, db, config, slug) {
  if (header(req, "origin") !== new URL(GAME_NIGHT_URL).origin) {
    json(res, 403, { error: "That request came from somewhere else." });
    return;
  }
  res.setHeader("Access-Control-Allow-Origin", new URL(GAME_NIGHT_URL).origin);
  res.setHeader("Vary", "Origin");
  const ip = header(req, "x-forwarded-for").split(",")[0].trim() || req.socket?.remoteAddress || "local";
  try {
    const fields = await readForm(req);
    const giveaway = await giveawayBySlug(db, slug);
    if (giveaway && await entryStillThere(db, giveaway.id, fields.device_entry)) throw new AppError("You’re already entered in this drawing.", 409);
    const saved = await submitEntry(db, { ...fields, giveaway: slug }, { secret: config.sessionSecret, ip });
    json(res, 200, { ok: true, entryId: saved.entryId || 0 });
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    json(res, /already entered/.test(err.message) ? 409 : err.status || 400, { error: err.message });
  }
}

async function rememberLive(db, id) {
  const row = await db.get("SELECT slug FROM giveaways WHERE id = ?", [Number(id)]);
  if (!row?.slug) throw new AppError("That giveaway is gone.");
  await setLiveGiveaway(db, row.slug);
}

const qrCache = new Map();

async function qrData(url) {
  if (!url) return "";
  if (qrCache.has(url)) return qrCache.get(url);
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: "#254f55", light: "#fffbed" } });
  qrCache.set(url, qr);
  return qr;
}

async function liveDrawPayload(db, config) {
  const slug = await liveGiveawaySlug(db);
  const giveaway = slug ? await giveawayBySlug(db, slug) : null;
  if (!giveaway) return { active: false, version: DRAW_VERSION };
  const snap = await giveawaySnapshot(db, giveaway.slug);
  const sponsors = await listSponsors(db, config.sessionSecret);
  const credit = drawCredit(sponsors.find((sponsor) => sponsor.slug === snap.sponsorSlug));
  const entryUrl = entryUrlFor(giveaway.slug);
  let entryHost = "";
  let entryPath = `/enter/${giveaway.slug}`;
  try {
    const parsed = new URL(entryUrl);
    entryHost = parsed.host;
    entryPath = parsed.pathname || entryPath;
  } catch {
    entryHost = String(entryUrl).replace(/^https?:\/\//, "").split("/")[0];
  }
  const scripted = giveawayKind(giveaway) === "scripted";
  return {
    active: true,
    version: DRAW_VERSION,
    ...snap,
    preset: String(giveaway.preset_name || "").trim(),
    entryHost,
    entryPath,
    qr: scripted ? "" : await qrData(entryUrl),
    // Game Night spins these names before landing on the preset winner.
    decoys: scripted ? await scriptedReel(db, giveaway, String(giveaway.preset_name || "").trim()) : [],
    sponsorCredit: credit
      ? { name: credit.name, logo: credit.logo, href: credit.href || "", ink: Boolean(credit.ink) }
      : null,
  };
}

async function drawPickerScreen(req, res, db, config, slug, { follow = false } = {}) {
  const giveaway = await giveawayBySlug(db, slug);
  if (!giveaway) return html(res, 404, renderPickerEnter({ giveaways: [], selected: "", message: "", error: "That drawing isn’t here.", secret: config.sessionSecret }));
  let reveal = null;
  let error = "";
  if (req.method === "POST" && !follow) {
    await setLiveGiveaway(db, slug);
    const fields = await readForm(req);
    if (fields.reset === "yes") {
      await resetDraw(db, giveaway.id);
    } else try {
      reveal = await drawPicker(db, slug, { redraw: fields.redraw === "yes" });
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      error = err.message;
    }
  }
  const fresh = await giveawayBySlug(db, slug);
  const count = await entryCount(db, fresh.id);
  const entryUrl = entryUrlFor(fresh.slug);
  const qr = await QRCode.toDataURL(entryUrl, { margin: 1, width: 320, color: { dark: "#254f55", light: "#fffbed" } });
  const testSpin = await testSpinInfo(db, fresh);
  const snap = await giveawaySnapshot(db, fresh.slug);
  const sponsors = await listSponsors(db, config.sessionSecret);
  const credit = drawCredit(sponsors.find((sponsor) => sponsor.slug === fresh.sponsor_slug));
  return html(res, 200, renderDrawScreen({
    giveaway: fresh,
    count,
    qr,
    reveal,
    error,
    entryUrl,
    testSpin,
    names: snap?.names || [],
    preset: String(fresh.preset_name || "").trim(),
    winners: snap?.winners || [],
    credit,
    follow,
  }));
}

async function routePickerAdmin(req, res, url, db, config, session) {
  if (!session || session.role !== "admin") {
    if (url.pathname.endsWith(".csv")) return text(res, 401, "Jason’s code is required for that.\n");
    return html(res, 200, renderAdminLogin({ flash: { saved: "", error: "Jason’s code is required." } }));
  }
  const file = url.pathname.match(/^\/admin\/giveaways(?:\/([a-z0-9-]+))?\.csv$/);
  if (file && req.method === "GET") {
    const rows = await entrantRows(db, file[1] || "");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Content-Disposition", `attachment; filename="${file[1] || "giveaways"}.csv"`);
    res.end(entriesCsv(rows));
    return;
  }
  if (req.method === "POST") {
    const fields = await readForm(req);
    let returnId = Number(fields.id) || 0;
    let note = "saved";
    try {
      if (url.pathname === "/admin/giveaways") {
        const created = await createGiveaway(db, fields);
        return redirect(res, `/admin/giveaways/${created.slug}?saved=created`);
      } else if (url.pathname === "/admin/giveaways/save") {
        await updateGiveaway(db, fields);
        note = fields.note === "extras" ? "extras" : fields.note === "preset" ? "preset" : "saved";
      } else if (url.pathname === "/admin/giveaways/open") {
        await setGiveawayStatus(db, returnId, "open");
        await rememberLive(db, returnId);
        note = "opened";
      } else if (url.pathname === "/admin/giveaways/show") {
        await rememberLive(db, returnId);
        note = "shown";
      } else if (url.pathname === "/admin/giveaways/close") {
        await setGiveawayStatus(db, returnId, "closed");
        note = "closed";
      } else if (url.pathname === "/admin/giveaways/delete") {
        if (fields.confirm !== "yes") throw new AppError("Confirm the delete.");
        await deleteGiveaway(db, returnId);
        return redirect(res, "/admin/giveaways?saved=deleted");
      } else if (url.pathname === "/admin/giveaways/remove-entry") {
        returnId = await removeEntry(db, returnId);
        note = "removed";
      } else if (url.pathname === "/admin/giveaways/seed-dummies") {
        await seedDummyEntries(db, returnId, fields.count);
        note = "seeded";
      } else if (url.pathname === "/admin/giveaways/clear-dummies") {
        await clearDummyEntries(db, returnId);
        note = "cleared";
      } else if (url.pathname === "/admin/giveaways/reset") {
        await resetDraw(db, returnId);
        await rememberLive(db, returnId);
        note = "reset";
      } else throw new AppError("That page isn’t here.", 404);
    } catch (err) {
      if (err instanceof AppError) return adminGiveawayRedirect(res, db, returnId, `error=${encodeURIComponent(err.message)}`);
      throw err;
    }
    return adminGiveawayRedirect(res, db, returnId, `saved=${note}`);
  }
  const detail = url.pathname.match(/^\/admin\/giveaways\/([a-z0-9-]+)$/);
  if (detail && req.method === "GET") return renderGiveawayDetailPage(res, db, config, detail[1], url);
  if (url.pathname !== "/admin/giveaways" || req.method !== "GET") throw new AppError("That page isn’t here.", 404);
  const giveaways = await listGiveaways(db);
  const summaries = [];
  for (const giveaway of giveaways) {
    const snap = await giveawaySnapshot(db, giveaway.slug);
    summaries.push({ ...giveaway, count: snap?.count || 0, winner: snap?.winner || "", winners: snap?.winners || [], winnersCount: snap?.winnersCount || giveaway.winners_count });
  }
  return html(res, 200, renderGiveawayAdmin({
    giveaways: summaries,
    sponsors: await listSponsors(db, config.sessionSecret),
    flash: adminFlash(url),
  }));
}

const ADMIN_NOTES = {
  created: "Giveaway created.",
  saved: "Title saved.",
  extras: "Extras saved.",
  preset: "Winner saved.",
  opened: "Entries are open.",
  closed: "Entries are closed.",
  reset: "Winner cleared. You can draw again.",
  shown: "This drawing is on the draw screen.",
  seeded: "Sample names added.",
  cleared: "Sample names removed.",
  removed: "Entry removed.",
  deleted: "Giveaway deleted.",
};

function adminFlash(url) {
  const saved = url.searchParams.get("saved");
  return { saved: saved ? (ADMIN_NOTES[saved] || "Saved.") : "", error: url.searchParams.get("error") || "" };
}

async function adminGiveawayRedirect(res, db, id, query) {
  const row = id ? await db.get("SELECT slug FROM giveaways WHERE id = ?", [id]) : null;
  return redirect(res, row ? `/admin/giveaways/${row.slug}?${query}` : `/admin/giveaways?${query}`);
}

async function renderGiveawayDetailPage(res, db, config, slug, url) {
  const giveaway = await giveawayBySlug(db, canonicalGiveawaySlug(slug));
  if (!giveaway) throw new AppError("That giveaway is gone.", 404);
  const entries = await listEntries(db, giveaway.id);
  const snap = await giveawaySnapshot(db, giveaway.slug);
  const entryUrl = entryUrlFor(giveaway.slug);
  const qr = giveawayKind(giveaway) === "scripted"
    ? ""
    : await QRCode.toDataURL(entryUrl, { margin: 1, width: 280, color: { dark: "#254f55", light: "#fffbed" } });
  return html(res, 200, renderGiveawayDetail({
    giveaway: { ...giveaway, winner: snap?.winner || "", winners: snap?.winners || [] },
    entries,
    sponsors: await listSponsors(db, config.sessionSecret),
    flash: adminFlash(url),
    qr,
    entryUrl,
    privateLink: giveawayKind(giveaway) === "scripted" ? `${entryUrl}?k=${privateEntryKey(config.sessionSecret, giveaway)}` : "",
  }));
}

function canonicalGiveawaySlug(slug) {
  return SLUG_ALIASES[slug] || slug;
}

async function postEnter(req, res, db, config, preset, presetIp) {
  assertSameOrigin(req);
  const ip = presetIp || header(req, "x-forwarded-for").split(",")[0].trim() || req.socket?.remoteAddress || "local";
  if (!entryAllowed(ip)) return redirect(res, "/enter?error=" + encodeURIComponent("Too many tries. Wait a few minutes."));
  const fields = preset || await readForm(req);
  const sponsors = await listSponsors(db, config.sessionSecret);
  try {
    const saved = await saveEntry(db, fields, await prizeBoard(db, sponsors));
    if (saved.silent) return redirect(res, "/enter?saved=1");
    return redirect(res, "/enter?saved=1");
  } catch (err) {
    if (err instanceof AppError) return redirect(res, "/enter?error=" + encodeURIComponent(err.message));
    throw err;
  }
}

async function routeDraw(req, res, url, db, config) {
  if (req.method === "POST") assertSameOrigin(req);
  const oldDraw = url.pathname.match(/^\/draw\/(practice-round|special)(\/.*)?$/);
  if (oldDraw) {
    redirectPermanent(res, `/draw/${canonicalGiveawaySlug(oldDraw[1])}${oldDraw[2] || ""}`);
    return;
  }
  const session = await currentSession(req, db, config);
  if (!session || session.role !== "admin") return html(res, 200, renderAdminLogin({ flash: { saved: "", error: "Jason’s code is required for the drawing." } }));
  const practiceSpin = url.pathname.match(/^\/draw\/([a-z0-9-]+)\/land$/);
  if (practiceSpin && req.method === "POST") {
    const fields = await readForm(req);
    try {
      await recordPracticeSpin(db, canonicalGiveawaySlug(practiceSpin[1]), fields.name);
      return json(res, 200, { ok: true });
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      return json(res, err.status || 400, { error: err.message });
    }
  }
  if (url.pathname === "/draw" && req.method === "GET") {
    const slug = await liveGiveawaySlug(db);
    const giveaway = slug ? await giveawayBySlug(db, slug) : null;
    if (!giveaway) {
      return html(res, 200, renderDrawScreen({
        giveaway: { slug: "", title: "", status: "draft", winners_count: 1, prize: "", kind: "normal", preset_name: "" },
        count: 0,
        qr: "",
        reveal: null,
        error: "",
        entryUrl: entryUrlFor("waiting"),
        testSpin: { allowed: false, dummies: [], reel: [], record: false },
        names: [],
        preset: "",
        winners: [],
        credit: null,
        follow: true,
        idle: true,
      }));
    }
    return drawPickerScreen(req, res, db, config, giveaway.slug, { follow: true });
  }
  const pickerDraw = url.pathname.match(/^\/draw\/([a-z0-9-]+)$/);
  if (pickerDraw && pickerDraw[1] !== "card") {
    const slug = canonicalGiveawaySlug(pickerDraw[1]);
    if (slug !== pickerDraw[1]) return redirectPermanent(res, `/draw/${slug}`);
    return drawPickerScreen(req, res, db, config, slug);
  }
  const sponsors = await listSponsors(db, config.sessionSecret);
  const prizes = await prizeBoard(db, sponsors);
  if (url.pathname === "/draw/card" && req.method === "GET") {
    return html(res, 200, renderWinnerCard({ name: url.searchParams.get("name") || "Winner!", prize: url.searchParams.get("prize") || "", mode: modeFrom(url) }));
  }
  let reveal = null;
  if (req.method === "POST") {
    const fields = await readForm(req);
    try {
      reveal = fields.redraw === "yes" ? await redrawWinner(db, fields.prize, prizes) : await drawWinner(db, fields.prize, prizes);
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      const counts = await entryCounts(db, prizes);
      return html(res, 200, renderDraw({ prizes, counts: counts.counts, log: await drawLog(db), reveal: null, error: err.message }));
    }
  }
  const fresh = await prizeBoard(db, sponsors);
  const counts = await entryCounts(db, fresh);
  return html(res, 200, renderDraw({ prizes: fresh, counts: counts.counts, log: await drawLog(db), reveal }));
}

async function sendGiveaway(res, db, session, prizeSlug) {
  if (!session || session.role !== "admin") {
    res.statusCode = 401;
    res.end("Jason’s code is required.\n");
    return;
  }
  const entries = await db.all("SELECT name, email, handle, prizes, share_opt_in, created_at FROM entries ORDER BY id");
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=\"giveaway.csv\"");
  res.end(entrantCsv(entries, prizeSlug));
}

async function routePortal(req, res, url, db, config) {
  if (url.pathname === "/portal/admin" || url.pathname.startsWith("/portal/admin/")) {
    throw new AppError("That page isn’t here.", 404);
  }
  if (req.method === "POST") assertSameOrigin(req);
  if (/^\/portal\/i\/[A-Za-z0-9-]+$/.test(url.pathname) && req.method === "GET") return redirect(res, "/portal");
  if (url.pathname === "/portal/login" && req.method === "GET") return redirect(res, "/portal");
  if (url.pathname === "/portal/login" && req.method === "POST") {
    const fields = await readForm(req);
    return loginSponsor(req, res, db, config, fields.code || "", fields.s || "");
  }
  if (url.pathname === "/portal/logout" && req.method === "POST") return finishLogout(req, res, "/portal");
  if (url.pathname === "/portal/claim" && req.method === "POST") {
    const session = await currentSession(req, db, config);
    return claimSponsor(req, res, db, config, session);
  }

  const logoMatch = url.pathname.match(/^\/portal\/logos\/(\d+)$/);
  if (logoMatch && req.method === "GET") return sendLogo(req, res, db, config, Number(logoMatch[1]));

  const session = await currentSession(req, db, config);

  if (url.pathname === "/portal/booking" && req.method === "POST") return postBooking(req, res, db, session);
  if (url.pathname === "/portal/assets" && req.method === "POST") return postAssets(req, res, db, session);
  if (url.pathname === "/portal/logos/remove" && req.method === "POST") return postRemoveLogo(req, res, db, session);

  if (req.method !== "GET") throw new AppError("That page isn’t here.", 404);

  if (url.pathname === "/portal") {
    const slug = requestedSlug(url);
    const sponsors = await listSponsors(db, config.sessionSecret);
    const requested = slug ? sponsors.find((item) => item.slug === slug) : null;
    const flash = flashFrom(url);
    if (slug && !requested) {
      return html(res, 200, renderPortalDirectory({ flash: { saved: flash.saved, error: flash.error || "That sponsor link isn’t on the list." }, sponsors }));
    }
    const loggedIn = session?.role === "sponsor" && session.sponsor;
    if (!loggedIn || (requested && session.sponsor.id !== requested.id)) {
      if (!requested) return html(res, 200, renderPortalDirectory({ flash, sponsors }));
      return html(res, 200, renderLogin({ flash, slug: requested.slug, label: pickerLabel(requested) }));
    }
    const sponsor = sponsors.find((item) => item.id === session.sponsor.id);
    if (!sponsor) return html(res, 200, renderPortalDirectory({ flash, sponsors }));
    sponsor.rows = scheduleRows(sponsor, sponsors);
    return html(res, 200, renderSponsor({ sponsor, flash }));
  }

  throw new AppError("That page isn’t here.", 404);
}

function codeMatches(secret, provided, expected) {
  if (!canonicalCode(expected)) return false;
  return codesEqual(secret, provided, expected);
}

function requestedSlug(url) {
  const slug = String(url.searchParams.get("s") || "").trim().toLowerCase();
  return /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "";
}

async function loginSponsor(req, res, db, config, code, slug) {
  const clean = requestedSlug({ searchParams: new URLSearchParams(slug ? `s=${slug}` : "") });
  const back = clean ? `&s=${encodeURIComponent(clean)}` : "";
  if (tooMany()) {
    await sleep(250);
    return redirect(res, `/portal?error=${encodeURIComponent("Too many tries. Wait 15 minutes and use the code Jason sent.")}${back}`);
  }
  if (!clean) {
    return redirect(res, `/portal?error=${encodeURIComponent("Pick your name first. Each sponsor has their own access code.")}`);
  }
  const row = await db.get("SELECT id, code_hash FROM sponsors WHERE slug = ?", [clean]);
  if (!row) {
    return redirect(res, `/portal?error=${encodeURIComponent("That sponsor link isn’t on the list.")}`);
  }
  const own = safeEqualHex(codeHash(config.sessionSecret, code), row.code_hash);
  const shared = Boolean(config.sponsorCode) && codeMatches(config.sessionSecret, code, config.sponsorCode);
  const admin = Boolean(config.adminCode) && codeMatches(config.sessionSecret, code, config.adminCode);
  if (admin || !(own || shared)) {
    markFailure();
    await sleep(250);
    return redirect(res, `/portal?error=${encodeURIComponent("That code doesn’t open this sponsor’s page.")}${back}`);
  }
  return startSession(req, res, { v: 1, role: "sponsor", sid: Number(row.id), exp: expiry() }, `/portal?s=${encodeURIComponent(clean)}`, config);
}

async function sponsorCodesApi(req, res, db, config) {
  if (tooMany()) {
    await sleep(250);
    return json(res, 429, { error: "Too many tries. Wait 15 minutes." });
  }
  if (!config.adminCode) return json(res, 503, { error: "ADMIN_CODE is not set." });
  const header = req.headers["x-admin-code"];
  const provided = Array.isArray(header) ? header[0] : header || "";
  if (!codeMatches(config.sessionSecret, provided, config.adminCode)) {
    markFailure();
    await sleep(250);
    return json(res, 401, { error: "Admin code required." });
  }
  const sponsors = await listSponsors(db, config.sessionSecret, { withCodes: true });
  return json(res, 200, {
    sponsors: sponsors.map((sponsor) => ({ slug: sponsor.slug, name: sponsor.name, code: sponsor.inviteCode })),
  });
}

async function loginAdmin(req, res, db, config, code) {
  if (tooMany()) {
    await sleep(250);
    return redirect(res, `/admin?error=${encodeURIComponent("Too many tries. Wait 15 minutes.")}`);
  }
  if (!config.adminCode) {
    return redirect(res, `/admin?error=${encodeURIComponent("ADMIN_CODE is not set on this server. Add it in the Unkey environment and redeploy.")}`);
  }
  const ok = codeMatches(config.sessionSecret, code, config.adminCode);
  const sponsor = codeMatches(config.sessionSecret, code, config.sponsorCode);
  if (!ok || sponsor) {
    markFailure();
    await sleep(250);
    return redirect(res, `/admin?error=${encodeURIComponent("That code doesn’t open the admin desk.")}`);
  }
  return startSession(req, res, { v: 1, role: "admin", exp: expiry() }, "/admin", config);
}

async function claimSponsor(req, res, db, config, session) {
  if (!session || session.role !== "sponsor") throw new AppError("Enter the access code on your sponsor link.", 401);
  throw new AppError("Enter the access code on your sponsor link.");
}

function startSession(req, res, payload, location, config) {
  const token = signSession(config.sessionSecret, payload);
  res.statusCode = 303;
  res.setHeader("Location", location);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Set-Cookie", sessionCookie(token, { secure: isHttps(req) }));
  res.end();
}

function finishLogout(req, res, location) {
  res.statusCode = 303;
  res.setHeader("Location", location);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", clearCookie({ secure: isHttps(req) }));
  res.end();
}

async function postBooking(req, res, db, session) {
  if (!session?.sponsor) throw new AppError("Enter the sponsor code and your name first.", 401);
  const fields = await readForm(req);
  const sponsor = session.sponsor;
  if (!sponsor) throw new AppError("That sponsor login is no longer active.", 401);
  if (fields.action === "release") {
    await releaseBooking(db, sponsor.id);
    return redirect(res, "/portal?saved=released");
  }
  const start = parseStart(fields.start);
  if (start == null) throw new AppError("Pick a block first.");
  await book(db, {
    sponsor,
    start,
    giftDrop: fields.gift_drop === "on",
    hotSeat: fields.hot_seat === "on",
    guestName: fields.guest_name,
    force: false,
    actor: "sponsor",
  });
  return redirect(res, "/portal?saved=booked");
}

async function postAssets(req, res, db, session) {
  if (!session?.sponsor) throw new AppError("Enter the sponsor code and your name first.", 401);
  const { fields, files } = await readMultipart(req);
  await saveAssets(db, session.sponsor.id, fields, files);
  return redirect(res, "/portal?saved=assets");
}

async function postRemoveLogo(req, res, db, session) {
  if (!session?.sponsor) throw new AppError("Enter the sponsor code and your name first.", 401);
  const fields = await readForm(req);
  const logoId = Number(fields.logo_id);
  if (!Number.isInteger(logoId)) throw new AppError("Pick a logo to remove.");
  await removeLogo(db, session.sponsor.id, logoId);
  return redirect(res, "/portal?saved=logo");
}

async function postAddSponsor(req, res, db, config, session) {
  requireAdmin(session);
  const fields = await readForm(req);
  await addSponsor(db, fields, config.sessionSecret, config.adminCode);
  return redirect(res, "/admin?saved=added");
}

async function postAdminBooking(req, res, db, session) {
  requireAdmin(session);
  const fields = await readForm(req);
  const sponsor = await getSponsor(db, Number(fields.sponsor_id));
  if (!sponsor) throw new AppError("That sponsor is gone.");
  const start = parseStart(fields.start);
  if (start == null) {
    await releaseBooking(db, sponsor.id);
    return redirect(res, "/admin?saved=override");
  }
  await book(db, {
    sponsor,
    start,
    giftDrop: fields.gift_drop === "on",
    hotSeat: fields.hot_seat === "on",
    guestName: fields.guest_name,
    force: fields.force === "yes",
    actor: "admin",
  });
  return redirect(res, "/admin?saved=override");
}

async function postInvite(req, res, db, config, session) {
  requireAdmin(session);
  const fields = await readForm(req);
  await regenerateInvite(db, Number(fields.sponsor_id), config.sessionSecret, config.adminCode);
  return redirect(res, "/admin?saved=invite");
}

async function postEditSponsor(req, res, db, config, session) {
  requireAdmin(session);
  const fields = await readForm(req);
  await updateSponsor(db, Number(fields.sponsor_id), fields);
  return redirect(res, "/admin?saved=edited");
}

async function postDeleteSponsor(req, res, db, session) {
  requireAdmin(session);
  const fields = await readForm(req);
  if (fields.confirm !== "yes") throw new AppError("Check the box to remove that sponsor.");
  await deleteSponsor(db, Number(fields.sponsor_id));
  return redirect(res, "/admin?saved=removed");
}

async function sendLogo(req, res, db, config, id) {
  const session = await currentSession(req, db, config);
  if (!session?.sponsor && session?.role !== "admin") return text(res, 401, "Log in first\n");
  const logo = await getLogo(db, id);
  if (!logo) return text(res, 404, "No logo\n");
  if (session.role !== "admin" && Number(logo.sponsor_id) !== session.sponsor.id) return text(res, 404, "No logo\n");
  const bytes = Buffer.from(logo.bytes);
  res.statusCode = 200;
  res.setHeader("Content-Type", logo.mime);
  res.setHeader("Content-Length", bytes.length);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Content-Disposition", `inline; filename="${logo.filename.replace(/[^a-z0-9.-]/gi, "")}"`);
  res.end(bytes);
}

function requireAdmin(session) {
  if (!session || session.role !== "admin") throw new AppError("Jason’s code is required for that.", 401);
}

async function postLead(req, res, db, session) {
  requireAdmin(session);
  const fields = await readForm(req);
  await addLead(db, Number(fields.sponsor_id), fields);
  return redirect(res, "/admin?saved=edited");
}

async function sendLeads(res, db, session, sponsorId) {
  if (!session || session.role !== "admin") return text(res, 401, "Jason’s code is required for that.\n");
  const rows = await listLeads(db, sponsorId);
  const body = leadsCsv(rows, { includeSponsor: sponsorId == null });
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${sponsorId ? `sponsor-${sponsorId}-leads.csv` : "leads.csv"}"`);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(body);
}

async function currentSession(req, db, config) {
  const token = readCookie(req, "stream_session");
  const session = readSession(config.sessionSecret, token);
  if (!session) return null;
  if (session.role === "admin") return { role: "admin" };
  if (session.role !== "sponsor") return null;
  if (!session.sid) return { role: "sponsor", sponsor: null };
  const sponsor = await getSponsor(db, Number(session.sid));
  if (!sponsor) return { role: "sponsor", sponsor: null };
  return { role: "sponsor", sponsor };
}

function expiry() {
  return Math.floor(Date.now() / 1000) + 14 * 24 * 60 * 60;
}

function tooMany() {
  const now = Date.now();
  while (failures.length && now - failures[0] > 15 * 60 * 1000) failures.shift();
  return failures.length >= 40;
}

function markFailure() {
  failures.push(Date.now());
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isHttps(req) {
  const proto = header(req, "x-forwarded-proto").split(",")[0].trim();
  if (proto === "https") return true;
  const host = header(req, "x-forwarded-host") || header(req, "host");
  return String(host).endsWith(".unkey.app");
}

function baseUrl(req, config) {
  if (config.appBaseUrl) return config.appBaseUrl;
  const host = (header(req, "x-forwarded-host") || header(req, "host")).split(",")[0].trim();
  return `${isHttps(req) ? "https" : "http"}://${host}`;
}

function splitHost(value) {
  const trimmed = String(value || "").trim().replace(/^\[|\]$/g, "");
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    return { name: trimmed.slice(1, end).toLowerCase(), port: trimmed.slice(end + 2) };
  }
  const idx = trimmed.lastIndexOf(":");
  if (idx > -1 && /^\d+$/.test(trimmed.slice(idx + 1))) {
    return { name: trimmed.slice(0, idx).toLowerCase(), port: trimmed.slice(idx + 1) };
  }
  return { name: trimmed.toLowerCase(), port: "" };
}

function sameSiteHost(originHost, headerValue) {
  if (!headerValue) return false;
  const left = splitHost(originHost);
  const right = splitHost(headerValue.split(",")[0]);
  const alias = { localhost: "127.0.0.1", "127.0.0.1": "localhost" };
  const namesMatch = left.name === right.name || alias[left.name] === right.name;
  if (!namesMatch) return false;
  if (left.port && right.port && left.port !== right.port) return false;
  return true;
}

function assertSameOrigin(req) {
  const origin = header(req, "origin");
  if (!origin || origin === "null") return;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new AppError("That request came from somewhere else.", 403);
  }
  const candidates = [header(req, "host"), header(req, "x-forwarded-host")].filter(Boolean);
  if (candidates.some((value) => sameSiteHost(originHost, value))) return;
  console.error(`Rejected cross-origin form post from ${origin}`);
  throw new AppError("That request came from somewhere else.", 403);
}

function readCookie(req, name) {
  for (const part of header(req, "cookie").split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return "";
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        const err = new Error("That upload is too big.");
        err.status = 413;
        req.destroy();
        fail(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on("error", fail);
  });
}

async function readForm(req) {
  const type = header(req, "content-type");
  if (!type.includes("application/x-www-form-urlencoded")) throw new AppError("Send the form again.");
  const body = await readBody(req, 100 * 1024);
  const params = new URLSearchParams(body.toString("utf8"));
  const fields = {};
  for (const [key, value] of params) {
    if (Object.prototype.hasOwnProperty.call(fields, key)) fields[key] = [].concat(fields[key], value);
    else fields[key] = value;
  }
  return fields;
}

async function readMultipart(req) {
  const type = header(req, "content-type");
  const boundary = boundaryFrom(type);
  if (!boundary) throw new AppError("Upload the form again.");
  const body = await readBody(req, 4 * 1024 * 1024);
  const parts = parseMultipart(body, boundary);
  const fields = {};
  const files = [];
  for (const part of parts) {
    if (part.filename) {
      if (part.data.length) files.push({ filename: part.filename, bytes: part.data });
    } else if (part.name) fields[part.name] = part.data.toString("utf8");
  }
  return { fields, files };
}

function privateNoStore(res) {
  res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Surrogate-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

function redirect(res, location) {
  res.statusCode = 303;
  res.setHeader("Location", location);
  privateNoStore(res);
  res.setHeader("Referrer-Policy", "no-referrer");
  res.end();
}

function redirectPermanent(res, location) {
  res.statusCode = 301;
  res.setHeader("Location", location);
  privateNoStore(res);
  res.end();
}

function html(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  privateNoStore(res);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.end(body);
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  privateNoStore(res);
  res.end(JSON.stringify(body));
}

function text(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  privateNoStore(res);
  res.end(body);
}

async function serveStatic(res, pathname, publicDir, tiltify = {}) {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return text(res, 400, "Bad path\n");
  }
  if (decoded.includes("\0")) return text(res, 400, "Bad path\n");
  const file = decoded === "/" ? path.join(publicDir, "index.html") : path.resolve(publicDir, `.${decoded}`);
  const root = publicDir.endsWith(path.sep) ? publicDir : publicDir + path.sep;
  if (file !== path.join(publicDir, "index.html") && !file.startsWith(root)) return text(res, 404, "Not found\n");
  let stat;
  try {
    stat = await fs.promises.stat(file);
  } catch {
    return text(res, 404, "Not found\n");
  }
  if (!stat.isFile()) return text(res, 404, "Not found\n");
  const ext = path.extname(file).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
    ".webp": "image/webp",
    ".gif": "image/gif",
  };
  res.statusCode = 200;
  res.setHeader("Content-Type", types[ext] || "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", ext === ".html" ? "no-cache" : "public, max-age=3600");
  const body = await fs.promises.readFile(file);
  if (path.basename(file) === "index.html" || path.basename(file) === "sponsor.html") {
    const live = await liveFundraiser(tiltify);
    return res.end(applyHome(body.toString("utf8"), [], live.raised));
  }
  res.end(body);
}
