import { logoStatusText, prizeParts } from "./brands.js";
import { cashOnly, durationFor, pickerLabel, segmentSummary, spotLines, tierLabel } from "./domain.js";
import { campaign, money } from "./campaign.js";
import { hostLinksHtml } from "./schedule.js";
import { ASSETS_DUE, STREAM_DAY, STREAM_END, STREAM_START, WINDOW_LABEL, formatClock, formatRange, gridStarts } from "./time.js";

const SAVED = {
  booked: "Booked. That block is yours.",
  released: "Your block is released.",
  assets: "Assets saved.",
  logo: "Logo removed.",
  added: "Sponsor added. Copy their private link and send it over.",
  invite: "The old code no longer works. Copy the new one.",
  override: "Booking updated.",
  removed: "Sponsor removed.",
  edited: "Sponsor updated.",
};

export function flashFrom(url) {
  const key = url.searchParams.get("saved") || "";
  let error = url.searchParams.get("error") || "";
  if (error.length > 300 || /[\u0000-\u0008]/.test(error)) error = "";
  return { saved: SAVED[key] || "", error };
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function prizeNote(details) {
  const { title, detail } = prizeParts(details);
  if (!title) return "No prize noted yet";
  return detail ? `${esc(title)}<br>${esc(detail)}` : esc(title);
}

function shell({ title, body, wide, section = "sponsor" }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400..700;1,400..700&display=swap">
<link rel="stylesheet" href="/theme.css?v=3">
<style>
:root {
  --ground: #e7f6f4; --panel: #fffbed; --line: #c6dbcc;
  --cream: #254f55; --muted: #3e6866; --gold: #8a5a09; --red: #bd373b;
  --display: "JetBrains Mono", ui-monospace, monospace; --label: "JetBrains Mono", ui-monospace, monospace;
  color-scheme: light;
}
* { box-sizing: border-box; }
body {
  margin: 0; color: var(--cream);
  font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 16px; line-height: 1.5;
  background:
    radial-gradient(ellipse at 85% 0%, #fff8d5 0, transparent 28%),
    linear-gradient(180deg, #8fd3f0 0%, #bce8ed 48%, #e6f6f4 100%);
  background-attachment: fixed;
  min-height: 100vh;
}
a { color: var(--gold); }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 3px solid var(--gold); outline-offset: 3px; }
.gutter { padding-left: max(20px, env(safe-area-inset-left, 0px)); padding-right: max(20px, env(safe-area-inset-right, 0px)); }
.wrap { max-width: ${wide ? "1040px" : "880px"}; margin: 0 auto; }
.label { font-family: var(--label); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600; font-size: 0.82rem; }
h1, h2, h3 { margin: 0; font-weight: 700; text-wrap: balance; }
.mast { padding-block: 18px 12px; border-bottom: 4px double var(--line); }
.mast .wrap { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 18px; }
.mast-name { font-weight: 900; font-style: italic; font-size: 1.5rem; text-decoration: none; color: var(--cream); }
.mast-meta { color: var(--muted); font-size: 0.82rem; }
main { padding-block: 32px 64px; }
.kicker { color: var(--gold); font-size: 0.95rem; }
h1 { font-size: clamp(1.8rem, 4vw, 2.6rem); line-height: 1.15; font-weight: 700; letter-spacing: -0.03em; }
h1 em { font-style: italic; color: var(--gold); }
.lede { color: var(--muted); max-width: 62ch; }
.panel { background: var(--panel); border: 2px solid var(--line); border-radius: 24px; padding: 20px; box-shadow: 0 6px 0 #254f5512, 0 16px 32px #254f5514; }
.stack { display: flex; flex-direction: column; gap: 16px; }
.row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.btn, button.btn {
  display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 18px;
  border-radius: 999px; text-decoration: none; font-family: var(--label); text-transform: uppercase;
  letter-spacing: 0.1em; font-weight: 600; font-size: 0.95rem; border: 2px solid transparent; cursor: pointer;
  background: transparent; color: var(--cream);
}
.btn-gold { background: #fbd475; color: #254f55; box-shadow: 0 4px 0 #e2b84a; }
.btn-ghost { border-color: #254f55; color: #254f55; background: #fffbede6; }
.btn-tiny { min-height: 40px; padding: 0 12px; font-size: 0.82rem; }
.banner { padding: 12px 14px; border-radius: 12px; }
.banner.ok { background: #fff4d2; border: 2px solid #fbd475; }
.banner.bad { background: #ffe4e1; border: 2px solid var(--red); }
.banner.warn { background: #fff; border: 2px solid var(--line); color: var(--muted); }
label.field, .field { display: flex; flex-direction: column; gap: 6px; }
.field span, legend { font-family: var(--label); text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.82rem; color: var(--gold); }
input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), select, textarea {
  width: 100%; padding: 12px 14px; border-radius: 10px; border: 2px solid var(--line);
  background: #fff; color: var(--cream); font: inherit; font-size: 1rem;
}
input[type="checkbox"], input[type="radio"] {
  appearance: none; -webkit-appearance: none; width: 22px; height: 22px; min-width: 22px; min-height: 22px;
  margin: 0; padding: 0; flex: 0 0 22px; border: 2px solid var(--gold); border-radius: 6px;
  background: #fff; display: grid; place-content: center; cursor: pointer;
}
input[type="radio"] { border-radius: 50%; }
input[type="checkbox"]:checked, input[type="radio"]:checked { background: #fbd475; }
input[type="checkbox"]:checked::before { content: ""; width: 5px; height: 9px; border: solid #254f55; border-width: 0 2px 2px 0; transform: rotate(45deg) translate(-1px, -1px); }
input[type="radio"]:checked::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: #254f55; }
textarea { min-height: 110px; resize: vertical; }
input.code { font-family: var(--label); letter-spacing: 0.14em; font-size: 1.25rem; text-transform: lowercase; }
.hint, .quiet { color: var(--muted); margin: 0; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.board { border: 2px solid var(--line); border-radius: 20px; overflow: hidden; background: #fff; }
.slot { display: grid; grid-template-columns: 96px 1fr; gap: 10px; align-items: center; padding: 10px 12px; border-top: 1px solid var(--line); }
.slot:first-child { border-top: 0; }
.slot time { font-family: var(--label); letter-spacing: 0.06em; font-size: 0.95rem; }
.slot label.pick { display: flex; gap: 12px; align-items: center; justify-content: flex-start; width: 100%; min-height: 44px; text-align: left; }
.slot.mine { background: #fff4d2; }
.slot.taken { color: var(--muted); }
.check { display: flex; gap: 12px; align-items: center; justify-content: flex-start; width: 100%; text-align: left; }
fieldset { border: 2px solid var(--line); border-radius: 14px; margin: 0; padding: 14px 16px 16px; }
.meter { height: 10px; border-radius: 999px; background: #e7f3ea; overflow: hidden; }
.meter span { display: block; height: 100%; background: #fbd475; }
.logos { display: flex; flex-wrap: wrap; gap: 10px; }
.logo-tile { background: #fff; border: 2px solid var(--line); border-radius: 16px; padding: 8px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.logo-tile img { display: block; max-height: 56px; max-width: 200px; width: auto; height: auto; object-fit: contain; }
.card { display: flex; flex-direction: column; gap: 12px; }
.card h2 { font-size: 1.35rem; }
.picks { display: flex; flex-direction: column; gap: 10px; }
.pick {
  display: flex; align-items: center; width: 100%; min-height: 52px; padding: 12px 16px;
  border-radius: 16px; border: 2px solid var(--line); background: #fff; color: var(--cream);
  font: inherit; text-align: left; cursor: pointer;
}
.pick:hover, .pick:focus-visible { border-color: var(--gold); }
.pick b { font-weight: 700; }
.tier { font-family: var(--label); letter-spacing: 0.12em; text-transform: uppercase; color: var(--gold); font-size: 0.85rem; }
.split { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 16px; align-items: baseline; }
.miss { margin: 0; padding-left: 18px; color: var(--muted); }
.host-links { margin: 12px 0 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.host-links a { font-weight: 700; }
footer { border-top: 4px double var(--line); padding-block: 18px 28px; color: var(--muted); font-size: 0.92rem; }
footer .wrap { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 16px; }
.stamp { display: inline-flex; align-self: flex-start; gap: 10px; align-items: center; padding: 8px 12px; background: var(--red); color: #fff6e0; transform: rotate(-1deg); }
.stamp b { font-size: 1.05rem; }
details { border-top: 1px solid var(--line); padding-top: 10px; }
summary { cursor: pointer; color: var(--gold); font-family: var(--label); letter-spacing: 0.08em; text-transform: uppercase; }
.link-label input { font-size: 0.92rem; }
@media (max-width: 720px) {
  .grid-2 { grid-template-columns: 1fr; }
  .slot { grid-template-columns: 1fr; gap: 4px; }
}
</style>
</head>
<body>
<header class="mast gutter"><div class="wrap">
  <a class="mast-name" href="/">Stream Weekly</a>
  <span class="mast-meta label">${esc(STREAM_DAY)} · ${esc(WINDOW_LABEL)}</span>
  ${section === "admin" ? `<span class="label" style="color:var(--gold)">Admin</span>` : `<a class="label" href="/portal" style="color:var(--cream);text-decoration:none">Sponsor portal</a>`}
</div></header>
<main class="gutter"><div class="wrap stack">
${body}
</div></main>
<footer class="gutter"><div class="wrap">
  <span>Assets due ${esc(ASSETS_DUE)}</span>
  <span>${esc(STREAM_DAY)} · ${esc(WINDOW_LABEL)}</span>
</div></footer>
<script>
document.querySelectorAll("[data-copy]").forEach(function (btn) {
  btn.addEventListener("click", function () {
    var input = document.getElementById(btn.getAttribute("data-copy"));
    if (!input) return;
    var label = btn.getAttribute("data-label") || btn.textContent;
    var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = label; }, 2000); };
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, function () { input.select(); done(); });
    else { input.select(); done(); }
  });
});
</script>
<script src="/snow.js"></script>
</body>
</html>`;
}

function banners({ saved, error }) {
  return `${error ? `<div class="banner bad" role="alert">${esc(error)}</div>` : ""}${saved ? `<div class="banner ok" role="status">${esc(saved)}</div>` : ""}`;
}

export function renderPortalDirectory({ flash, sponsors }) {
  const picks = sponsors
    .map(
      (sponsor) =>
        `<a class="pick" href="/portal?s=${esc(sponsor.slug)}"><b>${esc(pickerLabel(sponsor))}</b></a>`
    )
    .join("");
  const body = `
${banners(flash)}
<p class="kicker label">Private · sponsors only</p>
<h1>Sponsor <em>portal</em></h1>
<p class="lede">Pick your name. The next page asks for the access code Jason sent you, and then you only see your own booking and assets.</p>
<div class="picks">${picks}</div>`;
  return shell({ title: "Sponsor portal · Jason’s Christmas Birthday Stream", body });
}

export function renderLogin({ flash, slug = "", label = "" }) {
  const body = `
${banners(flash)}
<p class="kicker label">Private · sponsors only</p>
<h1>${label ? esc(label) : "Sponsor portal"}</h1>
<p class="lede">${label ? `Enter the access code Jason sent ${esc(label)}. This page will only open ${esc(label)}.` : "Pick your name first, then enter the access code for that sponsor."}</p>
<form class="panel stack" method="post" action="/portal/login">
  ${slug ? `<input type="hidden" name="s" value="${esc(slug)}">` : ""}
  <label class="field"><span>Access code</span>
    <input class="code" name="code" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" required autofocus>
  </label>
  <button class="btn btn-gold" type="submit">Enter</button>
</form>
<p><a href="/portal">Choose a different sponsor</a></p>`;
  return shell({ title: `${label || "Sponsor"} · Sponsor portal`, body });
}

export function renderClaim({ flash, sponsors }) {
  const picks = sponsors
    .map(
      (sponsor) =>
        `<button class="pick" type="submit" name="slug" value="${esc(sponsor.slug)}"><b>${esc(pickerLabel(sponsor))}</b></button>`
    )
    .join("");
  const body = `
${banners(flash)}
<p class="kicker label">Your page only</p>
<h1>Who’s <em>signing in</em></h1>
<p class="lede">Pick your name. After that, this page shows your block, your tier, and your assets.</p>
<form class="picks" method="post" action="/portal/claim">
  ${picks}
</form>
<form method="post" action="/portal/logout"><button class="btn btn-ghost btn-tiny" type="submit">Log out</button></form>`;
  return shell({ title: "Sponsor portal · Jason’s Christmas Birthday Stream", body });
}

export function renderAdminLogin({ flash }) {
  const body = `
${banners(flash)}
<p class="kicker label">Private · Jason only</p>
<h1>Admin <em>desk</em></h1>
<p class="lede">Sponsors, bookings, assets, and opt-in leads. This page takes your admin code, not a sponsor link.</p>
<form class="panel stack" method="post" action="/admin/login">
  <label class="field"><span>Admin code</span>
    <input class="code" name="code" autocomplete="current-password" autocapitalize="off" spellcheck="false" required autofocus>
  </label>
  <button class="btn btn-gold" type="submit">Enter</button>
</form>`;
  return shell({ title: "Admin · Christmas Birthday Stream", body, section: "admin" });
}

export function renderDenied() {
  const body = `
<h1>That’s Jason’s <em>desk</em></h1>
<p class="lede">A sponsor login can’t open the admin desk. Your page is the sponsor portal.</p>
<p><a class="btn btn-gold" href="/portal">Back to your page</a></p>`;
  return shell({ title: "Admin · Christmas Birthday Stream", body, section: "admin" });
}

function assetBlock(sponsor) {
  const report = sponsor.assets;
  const width = Math.round((report.done / report.total) * 100);
  const logos = sponsor.logos
    .map(
      (logo) => `<div class="logo-tile">
        <img src="/portal/logos/${logo.id}" alt="${esc(sponsor.name)} logo">
        <button class="btn btn-ghost btn-tiny" type="submit" name="logo_id" value="${logo.id}" form="remove-${logo.id}">Remove</button>
      </div>`
    )
    .join("");
  const removes = sponsor.logos
    .map((logo) => `<form id="remove-${logo.id}" method="post" action="/portal/logos/remove"><input type="hidden" name="logo_id" value="${logo.id}"></form>`)
    .join("");
  return `<section class="panel stack" aria-labelledby="assets-h">
    <div class="split">
      <h2 id="assets-h">Assets</h2>
      <span class="tier">${report.complete ? "Complete" : `${report.done}/${report.total}`} · due ${esc(ASSETS_DUE)}</span>
    </div>
    <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="${report.total}" aria-valuenow="${report.done}" aria-label="Assets ${report.done} of ${report.total}"><span style="width:${width}%"></span></div>
    ${report.complete ? `<p class="quiet">Jason has everything he needs.</p>` : `<p class="quiet">Still needed: ${esc(report.missing.join(", "))}.</p>`}
    ${removes}
    ${logos ? `<div class="logos">${logos}</div>` : ""}
    <form class="stack" method="post" action="/portal/assets" enctype="multipart/form-data">
      <label class="field"><span>Logo</span>
        <input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" multiple>
      </label>
      <p class="hint">PNG, JPG, WEBP, GIF, or a plain SVG. Up to two files, 1.5 MB each. A mark and a wordmark are perfect. Leave this empty to keep what’s already on file.</p>
      <label class="field"><span>Website</span><input name="url" type="url" inputmode="url" value="${esc(sponsor.url)}" placeholder="https://"></label>
      <label class="field"><span>Talking points</span><textarea name="talking_points" maxlength="5000">${esc(sponsor.talking_points)}</textarea></label>
      ${cashOnly(sponsor.tier) ? "" : `<div class="grid-2">
        <label class="field"><span>Prize details</span><textarea name="prize_details">${esc(sponsor.prize_details)}</textarea></label>
        <label class="field"><span>Shipping and fulfillment</span><textarea name="shipping" placeholder="Where it ships from, and who gets it to the winner.">${esc(sponsor.shipping)}</textarea></label>
      </div>`}
      <div class="grid-2">
        <label class="field"><span>X handle</span><input name="x_handle" value="${esc(sponsor.x_handle)}" placeholder="without the @" maxlength="15"></label>
        <label class="field"><span>How should we credit you?</span><input name="credit" value="${esc(sponsor.credit)}" maxlength="200" placeholder="Name on the lower third and the thank-you wall"></label>
      </div>
      <button class="btn btn-gold" type="submit">Save assets</button>
    </form>
  </section>`;
}

function bookingBlock(sponsor) {
  const duration = durationFor(sponsor.tier);
  if (!duration) {
    const prizeSeat = sponsor.tier === "prize";
    const heading = prizeSeat ? "Your prize" : "Cash gift";
    const copy = prizeSeat
      ? "Your giveaway is already on the lineup. Send the logo, the link, and how it gets to the winner."
      : "This gift is cash for freeCodeCamp. Send your logo, link, talking points, X handle, and the credit line.";
    return `<section class="panel stack"><h2>${heading}</h2><p class="quiet">${copy}</p></section>`;
  }
  const rows = sponsor.rows
    .map((row) => {
      let detail = "";
      if (row.selectable) {
        detail = `<label class="pick"><input type="radio" name="start" value="${row.start}" ${row.current ? "checked" : ""}><span><b>${esc(row.range)}</b>${row.current ? " · your block" : row.own ? " · move here" : " · open"}</span></label>`;
      } else if (row.covering && !row.own) {
        detail = `<span>Taken</span>`;
      } else if (row.reason) {
        detail = `<span>${esc(row.reason)}</span>`;
      } else if (row.own) {
        detail = `<span>Your block continues until ${esc(formatClock(row.covering.end_min))}</span>`;
      } else {
        detail = `<span>Open</span>`;
      }
      const cls = row.own ? "mine" : row.covering ? "taken" : "";
      return `<div class="slot ${cls}"><time datetime="2026-12-18T${String(Math.floor(row.start / 60)).padStart(2, "0")}:${String(row.start % 60).padStart(2, "0")}:00-05:00">${esc(row.label)}</time><div>${detail}</div></div>`;
    })
    .join("");
  const booking = sponsor.booking;
  const mine = booking ? `<div class="banner ok"><b>You’re on ${esc(formatRange(booking.start_min, booking.end_min))}.</b>${segmentSummary(booking) ? ` ${esc(segmentSummary(booking))}.` : ""}</div>` : `<p class="quiet">Nothing booked yet. First open block wins.</p>`;
  const segments =
    sponsor.tier === "platinum"
      ? `<fieldset><legend>Named segment</legend><div class="stack">
          <label class="check"><input type="checkbox" name="gift_drop" ${Number(booking?.gift_drop) ? "checked" : ""}> <span>Gift Drop · your guest draws that hour’s winner live</span></label>
          <label class="check"><input type="checkbox" name="hot_seat" ${Number(booking?.hot_seat) ? "checked" : ""}> <span>Hot Seat · a 10-minute holiday chat with someone from your team</span></label>
          <label class="field"><span>Guest name</span><input name="guest_name" value="${esc(booking?.guest_name || "")}" maxlength="80"></label>
        </div></fieldset>`
      : "";
  const early =
    sponsor.not_before != null ? `<p class="quiet">You asked to go on at ${esc(formatClock(sponsor.not_before))} ET or later.</p>` : "";
  return `<section class="stack" aria-labelledby="book-h">
    <div class="split"><h2 id="book-h">${duration === 60 ? "Book 1 hour" : "Book 30 minutes"}</h2><span class="tier">${esc(WINDOW_LABEL)} · 30-minute grid</span></div>
    ${early}
    ${mine}
    <form class="stack" method="post" action="/portal/booking">
      ${segments}
      <div class="board">${rows}</div>
      <div class="row">
        <button class="btn btn-gold" type="submit" name="action" value="book">Book this block</button>
        ${booking ? `<button class="btn btn-ghost" type="submit" name="action" value="release">Release my block</button>` : ""}
      </div>
    </form>
  </section>`;
}

const BENEFITS = {
  platinum: [
    "A 1-hour block on Friday, Dec 18, 2:00–8:00 PM ET.",
    "Gift Drop, Hot Seat, or both, and a guest name.",
    "Your logo on screen all six hours, plus a thank-you at the open and the close.",
    "$3,000 cash for freeCodeCamp, or a $1,500+ experience, trip, or big-ticket prize.",
  ],
  gold: [
    "A 30-minute block on Friday, Dec 18, 2:00–8:00 PM ET.",
    "Bring a guest or jump into a game, and a live giveaway moment.",
    "$1,000 cash for freeCodeCamp, or a prize. Gear starts at $500. An experience or a trip starts at $1,000.",
  ],
  silver: ["$500 cash for freeCodeCamp.", "A shoutout on the stream and a spot on the logo wall."],
  community: ["$100 or more in cash for freeCodeCamp.", "Your name on the thank-you wall."],
  prize: ["Your giveaway is already on the lineup.", "Send the logo and how it reaches the winner."],
};

const KEY_DATES = [
  ["Friday, Nov 20, 2026", "Assets due"],
  ["Monday, Nov 30, 2026", "Sponsor promo posts start"],
  ["Friday, Dec 18, 2026", "We’re live, 2:00–8:00 PM ET"],
  ["Tuesday, Dec 22, 2026", "Your recap lands"],
];

function benefitsBlock(tier) {
  const items = (BENEFITS[tier] || []).map((item) => `<li>${esc(item)}</li>`).join("");
  const dates = KEY_DATES.map(([when, what]) => `<li><b>${esc(when)}</b> ${esc(what)}</li>`).join("");
  return `<section class="panel stack">
    <h2>Your tier</h2>
    <ul class="miss">${items}</ul>
    <h2>Key dates</h2>
    <ul class="miss">${dates}</ul>
  </section>`;
}

export function renderSponsor({ sponsor, flash }) {
  const who = sponsor.contact_name ? `${sponsor.name} · ${sponsor.contact_name}` : sponsor.name;
  const body = `
${banners(flash)}
<p class="kicker label">${esc(tierLabel(sponsor.tier))}</p>
<div class="split"><h1>${esc(who)}</h1><form method="post" action="/portal/logout"><button class="btn btn-ghost btn-tiny" type="submit">Log out</button></form></div>
<p class="lede">${esc(STREAM_DAY)}, ${esc(WINDOW_LABEL)}. Your page has your block, your assets, and your dates.</p>
<div class="stamp label"><span>Assets due</span><b>${esc(ASSETS_DUE)}</b></div>
${benefitsBlock(sponsor.tier)}
${bookingBlock(sponsor)}
${assetBlock(sponsor)}`;
  return shell({ title: `${sponsor.name} · Sponsor portal`, body });
}

function earliestOptions(selected) {
  let html = `<option value="">Any time in the window</option>`;
  for (let t = STREAM_START; t < STREAM_END; t += 30) {
    html += `<option value="${t}"${selected === t ? " selected" : ""}>${esc(formatClock(t))} ET or later</option>`;
  }
  return html;
}

const HINTS = {
  torc: "On the public logo wall this is Randstad, powered by Torc. The gift cards are already on the prize lineup.",
  tighten: "CEO Matt. The public pages use the official wordmark.",
  luke: "Confirmed Gold. The public pages use the dark wordmark.",
  kunal: "Confirmed Gold as WeMakeDevs. X stays @kunalstwt. The public pages use the dark wordmark.",
  renderatl: "Confirmed Silver. The giveaway is one all-access RenderATL ticket.",
  mux: "Confirmed Platinum. Dave Kiss stays on this card. The public pages use the black wordmark.",
  unkey: "Confirmed Platinum, $5,000 cash.",
  resend: "Confirmed Silver, $500 cash.",
  temporal: "Confirmed Gold, $1,500 cash. The 30-minute block is open until a time is booked.",
  "infinite-red": "Confirmed Community, $350 donation. The public pages use the official mark on a light tile.",
};

function inviteMessage(sponsor, link) {
  const label = pickerLabel(sponsor);
  return `Hi ${label} — your page for Jason’s Christmas Birthday Stream is ${link}
Access code: ${sponsor.inviteCode || ""}
Friday, December 18, 2026, 2:00–8:00 PM ET. This code opens only your page, so you’ll see your own booking and assets.`;
}

function adminCard(sponsor, base) {
  const booking = sponsor.booking;
  const block = booking ? `Booked · ${formatRange(booking.start_min, booking.end_min)}` : "No block booked";
  const extra = segmentSummary(booking);
  const by = booking && booking.set_by === "admin" ? " Jason set this." : "";
  const report = sponsor.assets;
  const link = `${base}/portal?s=${encodeURIComponent(sponsor.slug)}`;
  const duration = durationFor(sponsor.tier);
  let bookForm = `<p class="quiet">No stream block at the ${esc(tierLabel(sponsor.tier))} tier. Assets only.</p>`;
  if (duration) {
    let options = `<option value="">No block</option>`;
    for (const start of gridStarts(duration)) {
      const selected = booking && booking.start_min === start ? " selected" : "";
      options += `<option value="${start}"${selected}>${esc(formatRange(start, start + duration))}</option>`;
    }
    const segments =
      sponsor.tier === "platinum"
        ? `<label class="check"><input type="checkbox" name="gift_drop" ${Number(booking?.gift_drop) ? "checked" : ""}> Gift Drop</label>
           <label class="check"><input type="checkbox" name="hot_seat" ${Number(booking?.hot_seat) ? "checked" : ""}> Hot Seat</label>
           <label class="field"><span>Guest</span><input name="guest_name" value="${esc(booking?.guest_name || "")}" maxlength="80"></label>`
        : "";
    bookForm = `<form class="stack" method="post" action="/admin/booking">
      <input type="hidden" name="sponsor_id" value="${sponsor.id}">
      <label class="field"><span>Block</span><select name="start">${options}</select></label>
      ${segments}
      <label class="check"><input type="checkbox" name="force" value="yes"> Take it even if someone else has it. Their booking will be cleared.</label>
      <button class="btn btn-gold btn-tiny" type="submit">Save booking</button>
    </form>`;
  }
  const handle = sponsor.x_handle ? ` · @${sponsor.x_handle}` : "";
  const hint = HINTS[sponsor.slug] ? `<p class="quiet">${esc(HINTS[sponsor.slug])}</p>` : "";
  const early = sponsor.not_before != null ? `<p class="quiet">Earliest ${esc(formatClock(sponsor.not_before))} ET.</p>` : "";
  return `<article class="panel card" id="sponsor-${esc(sponsor.slug)}" data-sponsor="${esc(sponsor.slug)}">
    <div class="split">
      <h2>${esc(sponsor.name)}</h2>
      <span class="tier">${esc(tierLabel(sponsor.tier))}${esc(handle)}</span>
    </div>
    <p><b>${esc(block)}</b>${extra ? ` · ${esc(extra)}` : ""}${esc(by)}</p>
    ${early}
    ${hint}
    <p class="quiet">${sponsor.contact_name ? `Guest: ${esc(sponsor.contact_name)} · ` : ""}${prizeNote(sponsor.prize_details)}</p>
    ${sponsor.talking_points ? `<p class="quiet">${esc(sponsor.talking_points)}</p>` : ""}
    <p class="quiet" data-logo-status="${esc(sponsor.slug)}">${esc(logoStatusText(sponsor))}</p>
    <p class="quiet">Website: ${sponsor.url ? `<a href="${esc(sponsor.url)}">${esc(sponsor.url)}</a>` : "blank"}</p>
    <p><b>${report.complete ? "Complete" : `${report.done}/${report.total}`}</b>${report.missing.length ? ` · still needs ${esc(report.missing.join(", "))}` : " · assets are in"} · ${sponsor.leadCount || 0} leads</p>
    <div class="row">
      <a class="btn btn-ghost btn-tiny" href="/admin/leads/${sponsor.id}.csv">Leads CSV</a>
    </div>
    <form class="stack" method="post" action="/admin/leads">
      <input type="hidden" name="sponsor_id" value="${sponsor.id}">
      <div class="grid-2">
        <label class="field"><span>Opt-in name</span><input name="lead_name" maxlength="120"></label>
        <label class="field"><span>Email</span><input name="lead_email" type="email" maxlength="200"></label>
      </div>
      <label class="field"><span>Platform</span><input name="lead_platform" maxlength="40" placeholder="X, YouTube, LinkedIn, or Twitch"></label>
      <button class="btn btn-ghost btn-tiny" type="submit">Add lead</button>
    </form>
    ${sponsor.logos.length ? `<div class="logos">${sponsor.logos.map((logo) => `<div class="logo-tile"><img src="/portal/logos/${logo.id}" alt=""></div>`).join("")}</div>` : ""}
    <label class="field link-label"><span>Direct link</span><input id="link-${esc(sponsor.slug)}" readonly value="${esc(link)}"></label>
    <button class="btn btn-ghost btn-tiny" type="button" data-copy="link-${esc(sponsor.slug)}" data-label="Copy link">Copy link</button>
    <label class="field link-label"><span>Access code</span><input id="code-${esc(sponsor.slug)}" readonly value="${esc(sponsor.inviteCode || "")}" spellcheck="false"></label>
    <div class="row">
      <button class="btn btn-ghost btn-tiny" type="button" data-copy="code-${esc(sponsor.slug)}" data-label="Copy code">Copy code</button>
      <form method="post" action="/admin/invite" onsubmit="return confirm('Replace this access code? The old one stops working.')">
        <input type="hidden" name="sponsor_id" value="${sponsor.id}">
        <button class="btn btn-ghost btn-tiny" type="submit">New code</button>
      </form>
      <button class="btn btn-ghost btn-tiny" type="button" data-copy="invite-${esc(sponsor.slug)}" data-label="Copy invite message">Copy invite message</button>
    </div>
    <textarea id="invite-${esc(sponsor.slug)}" readonly rows="5">${esc(inviteMessage(sponsor, link))}</textarea>
    <p class="quiet">This code opens only ${esc(pickerLabel(sponsor))}. The shared sponsor code still works during the switch, when it is set.</p>
    <details>
      <summary>Override booking</summary>
      <div class="stack" style="padding-top:12px">${bookForm}</div>
    </details>
    <details>
      <summary>Edit sponsor</summary>
      <form class="stack" style="padding-top:12px" method="post" action="/admin/sponsor">
        <input type="hidden" name="sponsor_id" value="${sponsor.id}">
        <div class="grid-2">
          <label class="field"><span>Name</span><input name="name" value="${esc(sponsor.name)}" required maxlength="80"></label>
          <label class="field"><span>Tier</span><select name="tier">
            ${["platinum", "gold", "prize", "silver", "community"].map((tier) => `<option value="${tier}"${tier === sponsor.tier ? " selected" : ""}>${esc(tierLabel(tier))}</option>`).join("")}
          </select></label>
          <label class="field"><span>Contact</span><input name="contact_name" value="${esc(sponsor.contact_name)}" maxlength="80"></label>
          <label class="field"><span>X handle</span><input name="x_handle" value="${esc(sponsor.x_handle)}" maxlength="15"></label>
          <label class="field"><span>Website</span><input name="url" type="url" inputmode="url" value="${esc(sponsor.url)}" placeholder="https://" maxlength="500"></label>
        </div>
        <label class="field"><span>Prize or cash</span><textarea name="prize_details">${esc(sponsor.prize_details)}</textarea></label>
        <label class="field"><span>Earliest start</span><select name="not_before">${earliestOptions(sponsor.not_before)}</select></label>
        <button class="btn btn-ghost btn-tiny" type="submit">Save sponsor</button>
      </form>
      <form class="stack" method="post" action="/admin/sponsor/delete" style="margin-top:12px">
        <input type="hidden" name="sponsor_id" value="${sponsor.id}">
        <label class="check"><input type="checkbox" name="confirm" value="yes" required> Remove ${esc(sponsor.name)} and their booking</label>
        <button class="btn btn-ghost btn-tiny" type="submit">Remove sponsor</button>
      </form>
    </details>
  </article>`;
}

export function renderAdmin({ sponsors, caps, flash, base, ephemeral, giveaway, raised = 0 }) {
  const spots = spotLines(sponsors, caps);
  const body = `
${banners(flash)}
${ephemeral ? `<div class="banner warn">Temporary storage. Unkey wipes the container disk on restart, and a preview sleeps after an idle hour. Set <b>DATABASE_URL</b>, <b>SESSION_SECRET</b>, and <b>ADMIN_CODE</b> before real sponsors use this.</div>` : ""}
<div class="split">
  <div>
    <p class="kicker label">Jason’s desk</p>
    <h1>Every <em>sponsor</em></h1>
  </div>
  <form method="post" action="/admin/logout"><button class="btn btn-ghost btn-tiny" type="submit">Log out</button></form>
</div>
<p class="lede">${esc(STREAM_DAY)}, ${esc(WINDOW_LABEL)}. ${spots.lines.map(esc).join(" ")} Prize sponsors: ${spots.prize}. Silver: ${spots.silver}. Community: ${spots.community}.</p>
<p>Giveaway entries: <b>${giveaway?.total || 0}</b>. ${(giveaway?.lines || []).map(esc).join(" · ") || "No prize entries yet."}</p>
<p>Tiltify donations: <b id="raised-amount">${esc(money(raised))}</b> of <span id="raised-goal">${esc(money(campaign.goal))}</span>. Sponsor cash is not included.</p>
<div class="raise-track" id="raised-meter" role="meter" aria-valuemin="0" aria-valuemax="${campaign.goal}" aria-valuenow="${Math.max(0, Math.round(Number(raised) || 0))}" aria-label="${esc(money(raised))} of ${esc(money(campaign.goal))} raised for freeCodeCamp" style="max-width:460px"><span id="raised-fill" style="width:${campaign.goal > 0 ? Math.min(100, Math.round((Math.max(0, Number(raised) || 0) / campaign.goal) * 100)) : 0}%"></span></div>
<script src="/raise.js"></script>
<p><a class="btn btn-ghost btn-tiny" href="/admin">Sponsors</a> <a class="btn btn-ghost btn-tiny" href="/admin/guests">Guests</a> <a class="btn btn-ghost btn-tiny" href="/admin/giveaways">Giveaways</a> <a class="btn btn-ghost btn-tiny" href="/admin/leads.csv">All leads CSV</a> <a class="btn btn-ghost btn-tiny" href="/admin/giveaway.csv">Entrants CSV</a> <a class="btn btn-ghost btn-tiny" href="/draw">Draw a winner</a> <a class="btn btn-ghost btn-tiny" href="/overlays">Overlays</a> <a class="btn btn-ghost btn-tiny" href="/videorc-banner.zip">VideoRC banner</a></p>
${hostLinksHtml()}
<details class="panel" open>
  <summary>Add a sponsor</summary>
  <form class="stack" style="padding-top:14px" method="post" action="/admin/sponsors">
    <div class="grid-2">
      <label class="field"><span>Name</span><input name="name" required maxlength="80" placeholder="Company or person"></label>
      <label class="field"><span>Tier</span><select name="tier">
        <option value="platinum">Platinum · 1 hour</option>
        <option value="gold" selected>Gold · 30 minutes</option>
        <option value="prize">Prize sponsor · tier TBD</option>
        <option value="silver">Silver · cash</option>
        <option value="community">Community · cash</option>
      </select></label>
      <label class="field"><span>Contact</span><input name="contact_name" maxlength="80"></label>
      <label class="field"><span>X handle</span><input name="x_handle" maxlength="15" placeholder="without the @"></label>
      <label class="field"><span>Website</span><input name="url" type="url" inputmode="url" placeholder="https://" maxlength="500"></label>
    </div>
    <label class="field"><span>Prize or cash</span><textarea name="prize_details" placeholder="$1,000 cash, or the gear they’re sending"></textarea></label>
    <label class="field"><span>Earliest start</span><select name="not_before">${earliestOptions(null)}</select></label>
    <button class="btn btn-gold" type="submit">Add and make a link</button>
  </form>
</details>
${sponsors.map((sponsor) => adminCard(sponsor, base)).join("")}`;
  return shell({ title: "Admin · Christmas Birthday Stream", body, wide: true, section: "admin" });
}
