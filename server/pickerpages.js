import { drawCredit } from "./brands.js";

export const DRAW_VERSION = "draw-live-1";
import { SPONSOR_CONSENT, WINNER_RELEASE, formToken, giveawayKind, giveawayPrizeLine } from "./picker.js";
import { siteUrl } from "./campaign.js";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const css = `
:root { --ground:#e7f6f4; --panel:#fffbed; --line:#c6dbcc; --cream:#254f55; --muted:#3e6866; --gold:#8a5a09; --red:#bd373b; }
* { box-sizing: border-box; }
body { margin:0; min-height:100vh; color:var(--cream); font-family:"JetBrains Mono",ui-monospace,monospace; font-size:16px; line-height:1.5; background:radial-gradient(ellipse at 85% 0%, #fff8d5 0, transparent 28%), linear-gradient(180deg, #8fd3f0 0%, #bce8ed 48%, #e6f6f4 100%); background-attachment:fixed; }
a { color:var(--gold); }
.wrap { max-width:980px; margin:0 auto; padding:28px 20px 72px; }
h1 { font-size:clamp(1.8rem,4vw,2.6rem); margin:8px 0; letter-spacing:-0.03em; }
h2 { margin:28px 0 8px; }
.note { color:var(--muted); }
.banner { padding:12px 14px; border-radius:16px; background:#fff4d2; border:2px solid #fbd475; }
.card { margin-top:14px; padding:16px; border:2px solid var(--line); border-radius:22px; background:#fffbed; box-shadow:0 5px 0 #254f5512; }
label { display:block; margin:12px 0; }
input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea, select { width:100%; min-height:48px; padding:10px 12px; border-radius:12px; border:2px solid var(--line); background:#fff; color:var(--cream); font:inherit; }
textarea { min-height:96px; }
input[type="checkbox"] {
  appearance:none; -webkit-appearance:none; width:22px; height:22px; min-width:22px; min-height:22px; margin:0; flex:0 0 22px;
  border:2px solid var(--gold); background:#fff; display:grid; place-content:center; cursor:pointer; border-radius:6px;
}
input[type="checkbox"]:checked { background:#fbd475; }
input[type="checkbox"]:checked::before { content:""; width:5px; height:9px; border:solid #254f55; border-width:0 2px 2px 0; transform:rotate(45deg) translate(-1px,-1px); }
label.prize {
  display:flex; align-items:center; justify-content:flex-start; gap:14px; width:100%; margin:8px 0; padding:12px 14px;
  min-height:56px; text-align:left; border:2px solid var(--line); border-radius:16px; background:#fff; cursor:pointer;
}
label.prize > span { display:flex; flex-direction:column; align-items:flex-start; text-align:left; gap:2px; min-width:0; }
.btn, button.btn { display:inline-flex; align-items:center; min-height:44px; margin-top:8px; padding:0 16px; border-radius:999px; background:#fbd475; color:#254f55; text-decoration:none; font-weight:700; border:0; font:inherit; cursor:pointer; box-shadow:0 4px 0 #e2b84a; }
.ghost { background:#fff; box-shadow:none; border:2px solid var(--cream); }
.row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.hp { position:absolute; left:-9999px; }
.flag { color:var(--red); font-weight:700; }
.badge { display:inline-flex; align-items:center; min-height:28px; padding:0 10px; border-radius:999px; border:2px solid var(--line); background:#fff; font-size:.78rem; font-weight:700; text-transform:uppercase; letter-spacing:.06em; }
.badge.open { background:#e7f6df; }
.badge.drawn { background:#fbd475; }
.kind { color:var(--muted); font-size:.82rem; }
.pick { display:grid; grid-template-columns:minmax(0,1.6fr) auto auto auto auto auto; gap:10px 14px; align-items:center; }
.pick-link { display:contents; color:inherit; text-decoration:none; }
.pick form { margin:0; }
.pick .btn { margin-top:0; }
.head-row { display:flex; align-items:center; justify-content:space-between; gap:16px; }
.head-row h1 { margin:0; }
.head-row form { margin:0; }
.head-row .btn { margin-top:0; }
.pick strong { font-size:1.05rem; }
.step { margin-top:18px; }
.step h2 { margin:0 0 4px; font-size:1.2rem; }
.qr { width:180px; height:auto; background:#fff; border-radius:16px; padding:8px; border:2px solid var(--line); }
.btn.big { min-height:64px; padding:0 28px; font-size:1.05rem; }
.toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); margin:0; padding:12px 18px; border-radius:999px; background:#254f55; color:#fffbed; z-index:6; }
details { margin-top:22px; }
summary { cursor:pointer; font-weight:700; }
#names, #winner-line { max-width:18ch; margin:8px auto; color:var(--muted); }
table { width:100%; border-collapse:collapse; margin-top:8px; }
td, th { text-align:left; padding:8px 6px; border-bottom:1px solid var(--line); vertical-align:top; font-size:0.92rem; }
body.stage { position:relative; overflow:hidden; height:100vh; height:100dvh; }
.stage-fit { position:absolute; left:50%; top:50%; width:1920px; height:1080px; transform-origin:center center; transform:translate(-50%, -50%) scale(1); }
.board { width:1920px; height:1080px; display:flex; flex-direction:column; justify-content:center; align-items:stretch; gap:36px; padding:48px 80px; box-sizing:border-box; }
.board h1 { margin:0; font-size:84px; line-height:1.05; text-align:center; max-width:none; }
.cards { display:grid; grid-template-columns:minmax(0, 1fr) 520px; gap:40px; height:660px; min-height:0; align-items:stretch; }
.presented { display:flex; align-items:center; justify-content:center; gap:14px; margin:0; min-height:72px; }
.presented[hidden] { display:none; }
.presented .credit { font-size:18px; letter-spacing:.12em; text-transform:uppercase; color:var(--gold); font-weight:700; }
.logo-pill { display:inline-flex; align-items:center; justify-content:center; height:64px; max-width:280px; padding:8px 16px; border-radius:18px; background:#fff; border:2px solid var(--line); }
.logo-pill.ink { background:#254f55; border-color:#254f55; }
.logo-pill img { display:block; max-height:44px; max-width:240px; width:auto; height:auto; }
.reel { position:relative; height:100%; min-height:0; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; border-radius:40px; background:#fffbedcc; border:3px solid var(--line); box-shadow:0 10px 0 #254f5514; box-sizing:border-box; }
.rail { height:100%; min-height:0; display:flex; flex-direction:column; gap:32px; }
.qr-card, .count-card { border-radius:36px; background:#fffbed; border:3px solid #fbd475; text-align:center; box-shadow:0 8px 0 #254f5512; box-sizing:border-box; }
.qr-card { flex:1 1 auto; min-height:0; display:flex; flex-direction:column; align-items:stretch; justify-content:center; padding:32px; overflow:hidden; }
.qr-open { flex:1 1 auto; min-height:0; display:flex; flex-direction:column; align-items:stretch; gap:16px; }
.qr-open[hidden] { display:none; }
.qr-fit { flex:1 1 auto; min-height:0; min-width:0; width:100%; display:grid; place-items:center; overflow:hidden; container-type:size; }
.qr-card img.qr { width:min(100cqw, 100cqh); height:min(100cqw, 100cqh); max-width:100%; max-height:100%; aspect-ratio:1; object-fit:contain; background:#fff; border-radius:20px; padding:16px; box-sizing:border-box; display:block; }
.qr-card .url { margin:0; flex:0 0 auto; min-width:0; width:100%; display:flex; flex-direction:column; align-items:center; gap:4px; }
.qr-card .host, .qr-card .path { display:block; max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; line-height:1.15; }
.qr-card .host { font-size:16px; color:var(--muted); }
.qr-card .path { font-size:30px; font-weight:700; }
.qr-card .closed { margin:0; font-size:42px; font-weight:700; }
.qr-card .closed[hidden] { display:none; }
.count-card { flex:0 0 auto; padding:28px 20px; }
.count-card .count { margin:0; font-size:42px; font-weight:700; color:var(--gold); }
.slot { width:100%; line-height:1.05; }
.slot.prev, .slot.next { height:110px; font-size:40px; opacity:.32; }
.slot.now { min-height:180px; font-size:112px; font-weight:700; }
.give { margin:0 0 8px; font-size:28px; font-weight:700; color:var(--gold); }
.win-flag { margin:0 0 8px; font-size:54px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; color:var(--gold); }
.reel.revealed .slot.prev, .reel.revealed .slot.next { opacity:0; height:0; min-height:0; overflow:hidden; margin:0; padding:0; }
.reel.revealed .win-flag { margin:0 0 40px; }
.win-flag[hidden] { display:none; }
.board[hidden] { display:none; }
.gone { position:fixed; inset:0; z-index:9; display:flex; align-items:center; justify-content:center; margin:0; padding:48px; text-align:center; font-size:42px; font-weight:700; }
.gone[hidden] { display:none; }
#confetti { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
#show { display:flex; flex-direction:column; gap:36px; min-height:0; }
#show[hidden], #idle[hidden] { display:none; }
#idle { text-align:center; }
#idle h1 { margin:0; }
.controls { position:fixed; left:50%; bottom:4vh; transform:translateX(-50%); display:flex; gap:8px; align-items:center; margin:0; padding:8px 14px; border-radius:999px; background:#fffbed; border:2px solid var(--line); opacity:0; pointer-events:none; z-index:6; }
.controls[hidden] { display:none; }
body.stage:hover .controls, .controls.on { opacity:1; pointer-events:auto; }
#spin-hotspot { position:fixed; top:0; right:0; width:28px; height:28px; padding:0; border:0; background:transparent; opacity:0; cursor:pointer; z-index:7; }
#spin-overlay { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; background:#254f55cc; z-index:8; }
#spin-overlay[hidden] { display:none; }
#spin-panel { width:min(420px, 92vw); padding:16px; border-radius:18px; background:#fffbed; border:2px solid var(--line); text-align:left; }
#spin-picks { display:flex; flex-wrap:wrap; gap:6px; max-height:180px; overflow:auto; }
#spin-picks button { min-height:36px; margin:0; padding:0 10px; font-size:.82rem; }
@media (max-width:800px) { .pick { grid-template-columns:minmax(0,1fr); } }
`;

function page(title, body, { stage = false } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&display=swap"><style>${css}</style></head><body class="${stage ? "stage" : ""}">${body}<script src="/snow.js"></script></body></html>`;
}

function when(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(date);
}

export function renderPickerEnter({ giveaways, selected, message, error, secret, enteredIds = [], remembered = {}, justSaved = "", privateKey = "" }) {
  const openedAt = Date.now();
  const entered = new Set(enteredIds.map(Number));
  const missing = error === "That drawing isn’t here.";
  const flash = missing ? "" : error ? `<p class="banner">${esc(error)}</p>` : message ? `<p class="banner">${esc(message)}</p>` : "";
  const rules = `<p class="note">You must be watching live to win. Winners have 5 minutes to reply in the stream chat. No purchase necessary. Open to US residents only. One win per person across the whole stream. You must be 18 or older.</p>`;
  const cards = (giveaways || []).map((giveaway) => {
    const token = formToken(secret, giveaway.id, openedAt);
    const prize = giveaway.prize ? `${giveaway.prize}${giveaway.sponsor ? ` · ${giveaway.sponsor}` : ""}` : "";
    const savedNow = justSaved === giveaway.slug;
    const already = entered.has(Number(giveaway.id));
    const enteredNow = savedNow || already;
    const done = savedNow
      ? `<p class="banner">You’re in for ${esc(giveaway.title)}! <a href="/">Watch the stream</a> to see if you win.</p>`
      : already
        ? `<p class="banner">You’re already entered.</p>`
        : "";
    const form = `<form method="post" action="/enter/${esc(giveaway.slug)}">
        <input type="hidden" name="giveaway" value="${esc(giveaway.slug)}">
        <input type="hidden" name="form_token" value="${esc(token)}">
        ${privateKey ? `<input type="hidden" name="private_key" value="${esc(privateKey)}">` : ""}
        <input type="hidden" name="device_entry" data-device-entry="${giveaway.id}" value="">
        <label>Name<input name="name" required maxlength="60" autocomplete="name"></label>
        <label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label>
        <label class="prize"><input type="checkbox" name="us" value="yes" required><span>I live in the United States</span></label>
        <label class="prize"><input type="checkbox" name="adult" value="yes" required><span>I am 18 or older</span></label>
        <label class="prize"><input type="checkbox" name="sponsors" value="yes" required><span>${esc(SPONSOR_CONSENT)}</span></label>
        <label class="prize"><input type="checkbox" name="release" value="yes" required><span>${esc(WINNER_RELEASE)}</span></label>
        <label class="hp">Company<input name="company_site" tabindex="-1" autocomplete="off"></label>
        <button class="btn" type="submit">Enter</button>
      </form>`;
    return `<article class="card" id="${esc(giveaway.slug)}" data-giveaway="${esc(giveaway.slug)}" data-id="${giveaway.id}"${enteredNow ? ' data-entered="1"' : ""}>
      <h2>${esc(giveaway.title)}</h2>
      <p data-prize>${esc(prize)}</p>
      <p class="note" data-count></p>
      <p class="note" data-names></p>
      <p class="note" data-winner></p>
      <div data-panel="done"${done ? "" : " hidden"}>${done}</div>
      <div data-panel="closed" hidden><p class="banner">Entries are closed.</p></div>
      <div data-panel="form"${done ? " hidden" : ""}>${done ? "" : form}</div>
    </article>`;
  }).join("");
  const body = `<div class="wrap"><p class="note">Friday, December 18, 2026 · 2:00–8:00 PM ET</p><h1>Enter the drawing</h1>
    <p class="banner">Open to US residents only.</p>
    ${rules}
    ${flash}
    <div id="cards">${cards}</div>
    <p class="card" id="missing" ${missing ? "" : "hidden"}><b>That drawing isn’t here.</b></p>
    <p class="card" id="empty" ${cards || missing ? "hidden" : ""}><b>No drawing open right now, stay tuned.</b></p>
    <p class="note"><a href="/rules">Official rules</a></p></div>
    <script>
      const selected = ${JSON.stringify(selected || "")};
      let enteredMap = {};
      try {
        const key = "giveaway-entered";
        enteredMap = JSON.parse(localStorage.getItem(key) || "{}");
        const known = ${JSON.stringify(remembered)};
        Object.keys(known).forEach(function (id) { enteredMap[id] = known[id]; });
        localStorage.setItem(key, JSON.stringify(enteredMap));
        document.querySelectorAll("[data-device-entry]").forEach(function (input) {
          const id = input.getAttribute("data-device-entry");
          if (enteredMap[id] && !input.value) input.value = String(enteredMap[id]);
        });
      } catch (e) {}
      function panel(card, name) { return card.querySelector('[data-panel="' + name + '"]'); }
      function showMode(card, mode) {
        ["done", "closed", "form"].forEach(function (name) {
          const el = panel(card, name);
          if (!el) return;
          const hide = name !== mode;
          if (el.hidden !== hide) el.hidden = hide;
        });
      }
      function showMissing() {
        document.querySelectorAll("[data-giveaway]").forEach(function (card) { card.remove(); });
        const empty = document.getElementById("empty");
        if (empty) empty.hidden = true;
        const missing = document.getElementById("missing");
        if (missing) missing.hidden = false;
      }
      function addHidden(form, name, value) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value || "";
        form.appendChild(input);
        return input;
      }
      function ensureForm(card, row) {
        const wrap = panel(card, "form");
        if (!wrap || wrap.querySelector("form")) return;
        const form = document.createElement("form");
        form.method = "post";
        form.action = "/enter/" + row.slug;
        addHidden(form, "giveaway", row.slug);
        addHidden(form, "form_token", row.formToken || "");
        const device = addHidden(form, "device_entry", "");
        device.setAttribute("data-device-entry", String(row.id || ""));
        if (enteredMap[row.id]) device.value = String(enteredMap[row.id]);
        function labeled(text, input, klass) {
          const label = document.createElement("label");
          if (klass) label.className = klass;
          if (text) label.appendChild(document.createTextNode(text));
          label.appendChild(input);
          form.appendChild(label);
        }
        const name = document.createElement("input");
        name.name = "name";
        name.required = true;
        name.maxLength = 60;
        name.autocomplete = "name";
        labeled("Name", name, "");
        const email = document.createElement("input");
        email.name = "email";
        email.type = "email";
        email.required = true;
        email.maxLength = 200;
        email.autocomplete = "email";
        labeled("Email", email, "");
        const boxes = { us: "I live in the United States", adult: "I am 18 or older", sponsors: ${JSON.stringify(SPONSOR_CONSENT)}, release: ${JSON.stringify(WINNER_RELEASE)} };
        Object.keys(boxes).forEach(function (field) {
          const box = document.createElement("input");
          box.type = "checkbox";
          box.name = field;
          box.value = "yes";
          box.required = true;
          const span = document.createElement("span");
          span.textContent = boxes[field];
          const label = document.createElement("label");
          label.className = "prize";
          label.appendChild(box);
          label.appendChild(span);
          form.appendChild(label);
        });
        const company = document.createElement("input");
        company.name = "company_site";
        company.tabIndex = -1;
        company.autocomplete = "off";
        const trap = document.createElement("label");
        trap.className = "hp";
        trap.appendChild(document.createTextNode("Company"));
        trap.appendChild(company);
        form.appendChild(trap);
        const button = document.createElement("button");
        button.className = "btn";
        button.type = "submit";
        button.textContent = "Enter";
        form.appendChild(button);
        wrap.appendChild(form);
      }
      function buildCard(row) {
        const card = document.createElement("article");
        card.className = "card";
        card.id = row.slug;
        card.setAttribute("data-giveaway", row.slug);
        if (row.id) card.setAttribute("data-id", String(row.id));
        const title = document.createElement("h2");
        card.appendChild(title);
        const prize = document.createElement("p");
        prize.setAttribute("data-prize", "");
        card.appendChild(prize);
        ["count", "names", "winner"].forEach(function (name) {
          const note = document.createElement("p");
          note.className = "note";
          note.setAttribute("data-" + name, "");
          card.appendChild(note);
        });
        ["done", "closed", "form"].forEach(function (name) {
          const el = document.createElement("div");
          el.setAttribute("data-panel", name);
          el.hidden = true;
          if (name === "closed") {
            const banner = document.createElement("p");
            banner.className = "banner";
            banner.textContent = "Entries are closed.";
            el.appendChild(banner);
          }
          card.appendChild(el);
        });
        document.getElementById("cards").appendChild(card);
        return card;
      }
      function paint(row) {
        if (!row || !row.slug || (row.kind && row.kind !== "normal" && row.kind !== "practice")) return;
        let card = document.querySelector('[data-giveaway="' + row.slug + '"]');
        if (!card) card = buildCard(row);
        const title = card.querySelector("h2");
        if (title) title.textContent = row.title || "";
        const prize = card.querySelector("[data-prize]");
        if (prize) prize.textContent = row.prize ? (row.sponsor ? row.prize + " · " + row.sponsor : row.prize) : "";
        const count = card.querySelector("[data-count]");
        const n = Number(row.count) || 0;
        if (count) count.textContent = n + (n === 1 ? " entry" : " entries");
        const names = card.querySelector("[data-names]");
        if (names) names.textContent = (row.names || []).join(" · ");
        const winner = card.querySelector("[data-winner]");
        if (winner) winner.textContent = row.winner ? "Winner: " + row.winner : "";
        const mode = card.getAttribute("data-entered") === "1" ? "done" : (row.accepting ? "form" : "closed");
        if (mode === "form") ensureForm(card, row);
        showMode(card, mode);
      }
      function syncChrome() {
        const missing = document.getElementById("missing");
        const empty = document.getElementById("empty");
        if (missing && !missing.hidden) {
          if (empty) empty.hidden = true;
          return;
        }
        if (empty) empty.hidden = Boolean(document.querySelector("[data-giveaway]"));
      }
      let pulling = false;
      async function pull() {
        if (pulling) return;
        pulling = true;
        try {
          if (selected) {
            const one = await fetch("/api/giveaways/" + encodeURIComponent(selected) + "/state?t=" + Date.now(), { cache: "no-store" });
            if (one.status === 404) { showMissing(); return; }
            if (one.ok) paint(await one.json());
          } else {
            const res = await fetch("/api/giveaways/board?t=" + Date.now(), { cache: "no-store" });
            if (!res.ok) return;
            const data = await res.json();
            const rows = data.giveaways || [];
            const seen = {};
            rows.forEach(function (row) { if (row.slug) seen[row.slug] = true; paint(row); });
            document.querySelectorAll("[data-giveaway]").forEach(function (card) {
              const slug = card.getAttribute("data-giveaway");
              if (seen[slug]) return;
              showMode(card, card.getAttribute("data-entered") === "1" ? "done" : "closed");
            });
          }
          const missing = document.getElementById("missing");
          if (missing && missing.hidden === false && document.querySelector("[data-giveaway]")) missing.hidden = true;
          syncChrome();
        } catch (e) {}
        finally { pulling = false; }
      }
      pull();
      setInterval(pull, 2000);
    </script>`;
  return page("Enter the drawing", body);
}

function statusLabel(status) {
  if (status === "open") return "Entries open";
  if (status === "closed") return "Entries closed";
  if (status === "drawn") return "Winner picked";
  return "Not open yet";
}

function statusBadge(status, id = "") {
  const label = status === "open" ? "Open" : status === "closed" ? "Closed" : status === "drawn" ? "Drawn" : "Draft";
  return `<span class="badge ${esc(status)}" data-status ${id ? `id="${id}"` : ""}>${label}</span>`;
}

function kindNote(giveaway) {
  const kind = giveawayKind(giveaway);
  const label = kind === "scripted" ? "Scripted" : kind === "practice" ? "Practice" : "Prize";
  return `<span class="kind">${label}</span>`;
}

function winnerSummary(giveaway) {
  const total = Number(giveaway.winners_count || giveaway.winnersCount) || 1;
  const names = giveaway.winners || [];
  const slots = total > 1 ? `${total} winners` : "";
  if (slots && names.length) return `${slots} · ${names.join(" · ")}`;
  if (slots) return slots;
  return names.length ? `Winner: ${names[names.length - 1]}` : giveaway.winner ? `Winner: ${giveaway.winner}` : "No winner yet";
}

function presentedLine(credit) {
  if (!credit?.logo) return "";
  const klass = `logo-pill${credit.ink ? " ink" : ""}`;
  const img = `<img src="${esc(credit.logo)}" alt="${esc(credit.name)}">`;
  const pill = credit.href ? `<a class="${klass}" href="${esc(credit.href)}">${img}</a>` : `<span class="${klass}">${img}</span>`;
  return `<p class="presented" id="presented"><span class="credit">Presented by</span>${pill}</p>`;
}

export function renderDrawScreen({ giveaway, count, qr, reveal, error, entryUrl, testSpin, names = [], preset = "", winners = [], credit = null, follow = false, idle = false }) {
  let entryHost = "";
  let entryPath = `/enter/${giveaway.slug}`;
  try {
    const parsed = new URL(entryUrl);
    entryHost = parsed.host;
    entryPath = parsed.pathname || entryPath;
  } catch {
    entryHost = String(entryUrl || "").replace(/^https?:\/\//, "").split("/")[0];
  }
  const reelNames = reveal ? [...(reveal.decoys || []), reveal.winner] : [];
  const rehearsal = testSpin || { allowed: false, dummies: [], reel: [], record: false };
  const spinPanel = rehearsal.allowed
    ? `<label>Name<input id="spin-name" maxlength="80" autocomplete="off"></label><div id="spin-picks">${rehearsal.dummies.map((name) => `<button class="btn ghost" type="button" data-pick="${esc(name)}">${esc(name)}</button>`).join("")}</div><button class="btn" type="button" id="spin-go">Spin</button>`
    : `<p id="spin-block">Not available: this drawing has real entries</p>`;
  const kind = giveawayKind(giveaway);
  const total = Number(giveaway.winners_count) || 1;
  const place = reveal?.place || winners.length || 0;
  const prizeLine = giveawayPrizeLine(giveaway);
  const accepting = giveaway.status === "open" && kind !== "scripted";
  const qrImage = kind === "scripted" ? "" : `<img class="qr" id="qr-image" alt="QR code for the entry page" src="${esc(qr)}">`;
  const qrBlock = `<div class="qr-open" id="qr-open"${accepting ? "" : " hidden"}><div class="qr-fit">${qrImage}</div><p class="url" id="entry-link"><span class="host">${esc(entryHost)}</span><span class="path">${esc(entryPath)}</span></p></div><p class="closed" id="qr-closed"${accepting ? " hidden" : ""}>Entries closed</p>`;
  const body = `<p class="gone" id="draw-gone" hidden>This drawing isn’t here. It may have been renamed or deleted.</p>
    <div class="stage-fit" id="stage"><div class="board" id="board">
      <div id="idle"${idle ? "" : " hidden"}><h1>Next giveaway coming up</h1></div>
      <div id="show"${idle ? " hidden" : ""}>
      <h1 id="draw-title">${esc(giveaway.title)}</h1>
      ${presentedLine(credit)}
      <div class="cards">
      <div class="reel" id="reel">
        ${prizeLine ? `<p class="give" id="give-line">${esc(prizeLine)}</p>` : `<p class="give" id="give-line" hidden></p>`}
        <p class="win-flag" id="winner-banner" hidden></p>
        <div class="slot prev" id="reel-prev"></div>
        <div class="slot now" id="reel-now">Scan to enter</div>
        <div class="slot next" id="reel-next"></div>
        <canvas id="confetti" width="1200" height="700"></canvas>
      </div>
      <aside class="rail">
        <div class="qr-card">${qrBlock}</div>
        <div class="count-card"><p class="count" id="count">${count} ${count === 1 ? "entry" : "entries"}</p></div>
      </aside>
      </div>
      </div>
    </div></div>
    <div class="controls" id="controls"${idle ? " hidden" : ""}>
      ${error ? `<p class="banner">${esc(error)}</p>` : ""}
      <form method="post" action="/draw/${esc(giveaway.slug)}"><button class="btn" type="submit">Draw</button> <button class="btn ghost" name="redraw" value="yes" type="submit">Redraw</button> <button class="btn ghost" name="reset" value="yes" type="submit">Reset</button></form>
      <button class="btn ghost" type="button" id="snow-toggle">Full snow</button>
    </div>
    <button id="spin-hotspot" type="button"></button>
    <div id="spin-overlay" hidden><div id="spin-panel">${spinPanel}</div></div>
    <script>
      const boot = ${JSON.stringify({ names: names.slice(0, 40), preset, revealWinner: reveal?.winner || "", revealReel: reelNames, place, total, winners, accepting: kind !== "scripted", slug: giveaway.slug || "" })};
      const follow = ${follow ? "true" : "false"};
      const drawVersion = ${JSON.stringify(DRAW_VERSION)};
      let currentSlug = boot.slug;
      let spinStarted = 0;
      const board = document.getElementById("board");
      const stage = document.getElementById("stage");
      function fit(){
        const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
        if (stage) stage.style.transform = "translate(-50%, -50%) scale(" + scale + ")";
      }
      fit();
      window.addEventListener("resize", fit);
      const prev = document.getElementById("reel-prev");
      const now = document.getElementById("reel-now");
      const next = document.getElementById("reel-next");
      const banner = document.getElementById("winner-banner");
      let roster = boot.names.filter(function (name) { return name && name !== boot.revealWinner; });
      if (boot.preset && boot.preset !== boot.revealWinner && roster.indexOf(boot.preset) < 0) roster.push(boot.preset);
      let cursor = 0;
      let revealedName = boot.revealWinner ? "" : ((boot.winners || []).slice(-1)[0] || "");
      let spinningFor = "";
      let queued = null;
      function show(list, index){
        if (!list.length) { prev.textContent = ""; now.textContent = "Scan to enter"; next.textContent = ""; return; }
        const at = function (i) { return list[(i + list.length) % list.length]; };
        prev.textContent = at(index - 1);
        now.textContent = at(index);
        next.textContent = at(index + 1);
      }
      if (!boot.revealWinner) show(roster, 0);
      window.runDrawSpin = function (winner, extras) {
        if (!winner || (window.spinBusy && spinningFor === winner)) return;
        spinningFor = winner;
        window.spinBusy = true;
        spinStarted = Date.now();
        document.getElementById("reel").classList.remove("revealed");
        banner.hidden = true;
        banner.textContent = "";
        const pool = (extras || []).concat(roster).filter(function (name, i, all) { return name && name !== winner && all.indexOf(name) === i; });
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const canvas = document.getElementById("confetti");
        function burst(){
          const x = canvas.getContext("2d");
          const bits = Array.from({length:110}, function () { return { x: Math.random() * canvas.width, y: Math.random() * canvas.height * 0.45, v: 3 + Math.random() * 6, color: Math.random() > .5 ? "#f2b33d" : "#fff" }; });
          function frame(){ x.clearRect(0, 0, canvas.width, canvas.height); bits.forEach(function (b) { b.y += b.v; x.fillStyle = b.color; x.fillRect(b.x, b.y, 8, 12); }); if (bits.some(function (b) { return b.y < canvas.height; })) requestAnimationFrame(frame); }
          frame();
        }
        function land(){
          document.getElementById("reel").classList.add("revealed");
          prev.textContent = "";
          next.textContent = "";
          now.textContent = winner;
          const spot = boot.place || 1;
          banner.textContent = boot.total > 1 ? "Winner " + spot + " of " + boot.total : "Winner!";
          banner.hidden = false;
          burst();
          revealedName = winner;
          spinningFor = "";
          window.spinBusy = false;
          if (queued) { const nextState = queued; queued = null; applyState(nextState); }
        }
        if (reduced || !pool.length) { land(); return; }
        let step = 0;
        const totalSteps = 26;
        function tick(){ show(pool, step); step += 1; if (step < totalSteps) setTimeout(tick, 36 + Math.pow(step / totalSteps, 2) * 420); else land(); }
        tick();
      };
      if (roster.length > 1) setInterval(function () { if (window.spinBusy || !banner.hidden) return; cursor = (cursor + 1) % roster.length; show(roster, cursor); }, 1600);
      const spinState = ${JSON.stringify({ allowed: rehearsal.allowed, record: Boolean(rehearsal.record), reel: rehearsal.reel, preset })};
      const overlay = document.getElementById("spin-overlay");
      const controls = document.getElementById("controls");
      function openSpin(){ overlay.hidden = false; const field = document.getElementById("spin-name"); if (field) field.focus(); }
      function closeSpin(){ overlay.hidden = true; }
      async function spinTo(name){
        const landing = (name || "").trim() || spinState.preset || "";
        if (!landing || !spinState.allowed) return;
        if (spinState.record) {
          const res = await fetch("/draw/${esc(giveaway.slug)}/land", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "name=" + encodeURIComponent(landing) });
          if (!res.ok) return;
        }
        closeSpin();
        window.runDrawSpin(landing, spinState.reel.filter(function (item) { return item !== landing; }));
      }
      document.getElementById("spin-hotspot").onclick = openSpin;
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") { closeSpin(); return; }
        const typing = event.target && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA");
        if (!typing && (event.key === "H" || event.key === "h") && !event.shiftKey) { controls.classList.toggle("on"); return; }
        if (!typing && event.shiftKey && (event.key === "T" || event.key === "t")) {
          event.preventDefault();
          const field = document.getElementById("spin-name");
          const typed = field ? field.value.trim() : "";
          if (!typed && spinState.preset) { spinTo(spinState.preset); return; }
          openSpin();
        }
      });
      overlay.addEventListener("click", function (event) { if (event.target === overlay) closeSpin(); });
      document.querySelectorAll("[data-pick]").forEach(function (button) {
        button.onclick = function () { document.getElementById("spin-name").value = button.getAttribute("data-pick"); };
      });
      const go = document.getElementById("spin-go");
      if (go) go.onclick = function () { const field = document.getElementById("spin-name"); spinTo(field ? field.value : ""); };
      function applySponsor(data) {
        const credit = data.sponsorCredit;
        let presented = document.getElementById("presented");
        if (!credit || !credit.logo) {
          if (presented) presented.hidden = true;
          return;
        }
        const title = document.getElementById("draw-title");
        if (!presented && title) {
          presented = document.createElement("p");
          presented.className = "presented";
          presented.id = "presented";
          const label = document.createElement("span");
          label.className = "credit";
          label.textContent = "Presented by";
          presented.appendChild(label);
          title.insertAdjacentElement("afterend", presented);
        }
        if (!presented) return;
        presented.hidden = false;
        let pill = presented.querySelector(".logo-pill");
        const wantLink = Boolean(credit.href);
        if (!pill || (wantLink && pill.tagName !== "A") || (!wantLink && pill.tagName === "A")) {
          const next = document.createElement(wantLink ? "a" : "span");
          next.className = "logo-pill";
          next.appendChild(document.createElement("img"));
          if (pill) pill.replaceWith(next);
          else presented.appendChild(next);
          pill = next;
        }
        pill.className = "logo-pill" + (credit.ink ? " ink" : "");
        if (wantLink) pill.href = credit.href;
        const img = pill.querySelector("img");
        if (img.getAttribute("src") !== credit.logo) img.setAttribute("src", credit.logo);
        img.alt = credit.name || "";
      }
      function applyChrome(data) {
        const title = document.getElementById("draw-title");
        if (title && data.title) title.textContent = data.title;
        applySponsor(data);
        const n = Number(data.count) || 0;
        const count = document.getElementById("count");
        if (count) count.textContent = n + " " + (n === 1 ? "entry" : "entries");
        const showCode = data.accepting === true;
        const qrOpen = document.getElementById("qr-open");
        const qrClosed = document.getElementById("qr-closed");
        if (qrOpen) qrOpen.hidden = !showCode;
        if (qrClosed) qrClosed.hidden = showCode;
        if (data.winnersCount) boot.total = Number(data.winnersCount) || boot.total;
      }
      function applyState(data){
        applyChrome(data);
        const host = document.querySelector("#entry-link .host");
        const path = document.querySelector("#entry-link .path");
        if (host && data.entryHost) host.textContent = data.entryHost;
        if (path && data.entryPath) path.textContent = data.entryPath;
        const qrImage = document.getElementById("qr-image");
        if (qrImage && data.qr && qrImage.getAttribute("src") !== data.qr) qrImage.setAttribute("src", data.qr);
        const latest = (data.winners || []).slice(-1)[0] || "";
        if (!latest && revealedName) {
          revealedName = "";
          banner.hidden = true;
          banner.textContent = "";
          const reel = document.getElementById("reel");
          if (reel) reel.classList.remove("revealed");
          show(roster, cursor);
        }
        if (latest && latest !== revealedName && latest !== spinningFor) {
          boot.place = (data.winners || []).length || boot.place;
          boot.total = Number(data.winnersCount) || boot.total;
          window.runDrawSpin(latest, data.names || []);
          return;
        }
        roster = (data.names || []).filter(function (name) { return name && name !== latest; }).slice(0, 40);
        if (spinState.preset && spinState.preset !== latest && roster.indexOf(spinState.preset) < 0) roster.push(spinState.preset);
        if (!window.spinBusy && banner.hidden) show(roster, cursor);
      }
      function showGone(){
        const gone = document.getElementById("draw-gone");
        if (gone) gone.hidden = false;
        if (board) board.hidden = true;
      }
      function showIdle() {
        const idle = document.getElementById("idle");
        const show = document.getElementById("show");
        const controls = document.getElementById("controls");
        if (idle) idle.hidden = false;
        if (show) show.hidden = true;
        if (controls) controls.hidden = true;
        const gone = document.getElementById("draw-gone");
        if (gone) gone.hidden = true;
        if (board) board.hidden = false;
      }
      function showLive() {
        const idle = document.getElementById("idle");
        const show = document.getElementById("show");
        const controls = document.getElementById("controls");
        if (idle) idle.hidden = true;
        if (show) show.hidden = false;
        if (controls) controls.hidden = false;
        const gone = document.getElementById("draw-gone");
        if (gone) gone.hidden = true;
        if (board) board.hidden = false;
      }
      function adopt(data) {
        currentSlug = data.slug || "";
        boot.preset = data.preset || "";
        spinState.preset = data.preset || "";
        boot.total = Number(data.winnersCount) || 1;
        boot.place = (data.winners || []).length || 0;
        revealedName = (data.winners || []).slice(-1)[0] || "";
        spinningFor = "";
        window.spinBusy = false;
        applyState(data);
        roster = (data.names || []).filter(function (name) { return name && name !== revealedName; }).slice(0, 40);
        const reel = document.getElementById("reel");
        const drawForm = document.querySelector("#controls form");
        if (drawForm && currentSlug) drawForm.action = "/draw/" + currentSlug;
        if (revealedName) {
          if (reel) reel.classList.add("revealed");
          prev.textContent = "";
          next.textContent = "";
          now.textContent = revealedName;
          banner.textContent = boot.total > 1 ? "Winner " + (boot.place || 1) + " of " + boot.total : "Winner!";
          banner.hidden = false;
        } else {
          if (reel) reel.classList.remove("revealed");
          banner.hidden = true;
          banner.textContent = "";
          show(roster, 0);
        }
      }
      async function pull() {
        const endpoint = follow ? "/api/giveaways/live" : "/api/giveaways/" + encodeURIComponent(currentSlug) + "/state";
        const res = await fetch(endpoint + "?t=" + Date.now(), { cache: "no-store", headers: { "cache-control": "no-cache", "pragma": "no-cache" }, signal: AbortSignal.timeout(8000) });
        if (!res.ok) {
          if (!follow && res.status === 404) showGone();
          return;
        }
        const data = await res.json();
        if (data.version && data.version !== drawVersion) { location.reload(); return; }
        if (follow && !data.active) { showIdle(); currentSlug = ""; return; }
        if (follow) showLive();
        if (!follow && board && board.hidden) { board.hidden = false; const gone = document.getElementById("draw-gone"); if (gone) gone.hidden = true; }
        if (follow && data.slug && data.slug !== currentSlug) { adopt(data); return; }
        if (window.spinBusy && Date.now() - spinStarted < 20000) { queued = data; return; }
        if (window.spinBusy) window.spinBusy = false;
        applyState(data);
      }
      function arm() { setTimeout(function () { pull().catch(function () {}).then(arm); }, 2000); }
      document.addEventListener("visibilitychange", function () { if (!document.hidden) pull().catch(function () {}); });
      window.addEventListener("focus", function () { pull().catch(function () {}); });
      arm();
      if (boot.revealWinner) window.runDrawSpin(boot.revealWinner, boot.revealReel);
      else pull().catch(function () {});
    </script>`;
  return page(giveaway.title, body, { stage: true });
}

function toast(flash) {
  if (flash?.error) return `<p class="banner">${esc(flash.error)}</p>`;
  if (flash?.saved) return `<p class="toast">${esc(flash.saved)}</p>`;
  return "";
}

function sponsorSelect(sponsors, selected) {
  const options = (sponsors || []).map((sponsor) => {
    const label = sponsor.slug === "torc" ? "Randstad powered by Torc" : sponsor.name;
    return `<option value="${esc(sponsor.slug)}" ${sponsor.slug === selected ? "selected" : ""}>${esc(label)}</option>`;
  }).join("");
  return `<label>Sponsor<select name="sponsor_slug"><option value="" ${selected ? "" : "selected"}>None</option>${options}</select></label>`;
}

function deleteControl(giveaway, count) {
  const n = Number(count) || 0;
  const message = `Delete '${giveaway.title}' and its ${n} entries? This can't be undone.`;
  return `<form method="post" action="/admin/giveaways/delete" data-confirm="${esc(message)}" onsubmit="return confirm(this.dataset.confirm)"><input type="hidden" name="id" value="${giveaway.id}"><input type="hidden" name="confirm" value="yes"><button class="btn ghost" type="submit">Delete</button></form>`;
}

function drawScreenBox(extra) {
  const url = `${siteUrl}/draw`;
  return `<section class="step" id="draw-screen">
      <h2>Draw screen</h2>
      <p class="note">Use this one address as the VideoRC browser source. Leave that window open. It follows the drawing you open, show, draw, or reset.</p>
      <p class="row"><input id="draw-url" readonly value="${esc(url)}"><button class="btn" type="button" id="copy-draw">Copy</button> <a class="btn big" href="/draw" target="_blank" rel="noopener">Open draw screen</a></p>
      ${extra || ""}
    </section>
    <script>
      const copyDraw = document.getElementById("copy-draw");
      if (copyDraw) copyDraw.onclick = function () {
        const field = document.getElementById("draw-url");
        const text = field ? field.value : "";
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
        else if (field) { field.select(); document.execCommand("copy"); }
      };
    </script>`;
}

export function renderGiveawayAdmin({ giveaways, sponsors = [], flash }) {
  const rows = (giveaways || []).map((giveaway) => `<article class="card pick" data-slug="${esc(giveaway.slug)}">
      <a class="pick-link" href="/admin/giveaways/${esc(giveaway.slug)}">
        <strong data-title>${esc(giveaway.title)}</strong>
        ${statusBadge(giveaway.status)}
        ${kindNote(giveaway)}
        <span data-count>${Number(giveaway.count) || 0} ${Number(giveaway.count) === 1 ? "entry" : "entries"}</span>
        <span data-winner>${esc(winnerSummary(giveaway))}</span>
      </a>
      ${deleteControl(giveaway, giveaway.count)}
    </article>`).join("");
  const body = `<div class="wrap"><p><a href="/admin">Back to the desk</a></p><h1>Giveaways</h1>
    ${toast(flash)}
    ${drawScreenBox("")}
    <article class="card"><h2>New giveaway</h2>
      <form method="post" action="/admin/giveaways">
        <label>Title<input name="title" required maxlength="120"></label>
        ${sponsorSelect(sponsors, "")}
        <label>Prize<input name="prize" maxlength="200"></label>
        <label>Winners<input name="winners_count" type="number" min="1" max="20" value="1"></label>
        <label>Type<select name="kind"><option value="normal">Prize</option><option value="scripted">Scripted</option><option value="practice">Practice</option></select></label>
        <button class="btn" type="submit">Create draft</button>
      </form>
    </article>
    ${rows}
    </div>
    <script>
      async function pull(){
        try {
          const res = await fetch("/api/giveaways/overview?t=" + Date.now(), { cache: "no-store" });
          if (!res.ok) return;
          const data = await res.json();
          (data.giveaways || []).forEach((row) => {
            const card = document.querySelector('[data-slug="' + row.slug + '"]');
            if (!card) return;
            const title = card.querySelector("[data-title]");
            if (title) title.textContent = row.title || "";
            const status = card.querySelector("[data-status]");
            if (status) {
              status.textContent = row.status === "open" ? "Open" : row.status === "closed" ? "Closed" : row.status === "drawn" ? "Drawn" : "Draft";
              status.className = "badge " + (row.status || "draft");
            }
            const count = card.querySelector("[data-count]");
            const n = Number(row.count) || 0;
            if (count) count.textContent = n + (n === 1 ? " entry" : " entries");
            const winner = card.querySelector("[data-winner]");
            if (winner) {
              const total = Number(row.winnersCount) || 1;
              const names = row.winners || [];
              const slots = total > 1 ? total + " winners" : "";
              winner.textContent = slots && names.length ? slots + " · " + names.join(" · ") : slots || (names.length ? "Winner: " + names[names.length - 1] : (row.winner ? "Winner: " + row.winner : "No winner yet"));
            }
          });
        } catch (e) {}
      }
      setInterval(pull, 2000);
    </script>`;
  return page("Giveaways", body);
}

export function renderGiveawayDetail({ giveaway, entries, sponsors = [], flash, qr, entryUrl, privateLink = "" }) {
  const shortUrl = entryUrl.replace(/^https?:\/\//, "");
  const rows = (entries || []).map((entry) => `<tr><td>${esc(entry.name)}</td><td>${esc(entry.email)}</td><td>${esc(when(entry.created_at))}</td><td>${Number(entry.is_dummy) ? `<span class="flag">Dummy</span>` : ""}${Number(entry.flagged) ? `<span class="flag">Flagged</span>` : ""}</td><td><form method="post" action="/admin/giveaways/remove-entry"><input type="hidden" name="id" value="${entry.id}"><button class="btn ghost" type="submit">Remove</button></form></td></tr>`).join("");
  const link = qr
    ? `<img class="qr" alt="QR code for the entry page" src="${esc(qr)}"><p><a href="${esc(entryUrl)}">${esc(shortUrl)}</a></p>`
    : `<p class="note">This drawing does not take public entries.</p>`;
  const body = `<div class="wrap"><p><a href="/admin/giveaways">All giveaways</a></p>
    ${toast(flash)}
    <p class="row">${statusBadge(giveaway.status, "status-badge")} ${kindNote(giveaway)}</p>
    <div class="head-row"><h1 id="admin-title">${esc(giveaway.title)}</h1>${deleteControl(giveaway, entries.length)}</div>
    <p class="note"><span id="admin-count">${entries.length} ${entries.length === 1 ? "entry" : "entries"}</span> · <span id="admin-winner">${esc(winnerSummary(giveaway))}</span></p>
    <section class="step">
      <h2>1. Edit the title</h2>
      <p class="note">People see this name on the entry page and the draw screen.</p>
      <form method="post" action="/admin/giveaways/save">
        <input type="hidden" name="id" value="${giveaway.id}">
        <label>Title<input id="title-field" name="title" required maxlength="120" value="${esc(giveaway.title)}"></label>
        ${sponsorSelect(sponsors, giveaway.sponsor_slug || "")}
        <label>Prize<input name="prize" maxlength="200" value="${esc(giveaway.prize)}"></label>
        <label>Winners<input name="winners_count" type="number" min="1" max="20" value="${esc(giveaway.winners_count)}"></label>
        <button class="btn" type="submit">Save title</button>
      </form>
    </section>
    <section class="step">
      <h2>2. Open entries</h2>
      <p class="note">Opens the drawing so people can enter with the link or the QR code.</p>
      <form method="post" action="/admin/giveaways/open"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn" type="submit">Open entries</button></form>
      ${link}
    </section>
    <section class="step">
      <h2>3. Close entries</h2>
      <p class="note">Stops new entries. Everyone already entered stays in.</p>
      <form method="post" action="/admin/giveaways/close"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn" type="submit">Close entries</button></form>
    </section>
    <section class="step">
      <h2>4. Draw a winner</h2>
      <p class="note">Open the draw screen, then draw the winner when the room is ready.</p>
      ${giveawayKind(giveaway) === "normal" && String(giveaway.preset_name || "").trim() ? `<p class="banner">Preset winners only work on Practice or Scripted drawings.</p>` : ""}
      ${giveawayKind(giveaway) === "scripted" && privateLink ? `<p class="banner">Private entry link. Only people with it can enter, and it never shows on the public entry page or the stream QR: <a href="${esc(privateLink)}">${esc(privateLink)}</a></p>` : ""}
      <form method="post" action="/admin/giveaways/save">
        <input type="hidden" name="id" value="${giveaway.id}">
        <input type="hidden" name="note" value="preset">
        <label>Winner to land on, optional<input name="preset_name" maxlength="80" value="${esc(giveaway.preset_name)}"></label>
        <button class="btn" type="submit">Save winner</button>
      </form>
      ${drawScreenBox(`<form method="post" action="/admin/giveaways/show"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn" type="submit">Show this drawing</button></form>`)}
      <form method="post" action="/draw/${esc(giveaway.slug)}" target="_blank"><button class="btn" type="submit">Draw winner</button></form>
    </section>
    <section class="step">
      <h2>5. Reset</h2>
      <p class="note">Clears the winner so you can run the drawing again.</p>
      <form method="post" action="/admin/giveaways/reset"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn ghost" type="submit">Reset</button></form>
    </section>
    <details>
      <summary>Testing & extras</summary>
      <form method="post" action="/admin/giveaways/save">
        <input type="hidden" name="id" value="${giveaway.id}">
        <input type="hidden" name="title" value="${esc(giveaway.title)}">
        <input type="hidden" name="sponsor" value="${esc(giveaway.sponsor)}">
        <input type="hidden" name="prize" value="${esc(giveaway.prize)}">
        <input type="hidden" name="winners_count" value="${esc(giveaway.winners_count)}">
        <input type="hidden" name="note" value="extras">
        <label>Type<select name="kind"><option value="normal" ${giveawayKind(giveaway) === "normal" ? "selected" : ""}>Prize</option><option value="scripted" ${giveawayKind(giveaway) === "scripted" ? "selected" : ""}>Scripted</option><option value="practice" ${giveawayKind(giveaway) === "practice" ? "selected" : ""}>Practice</option></select></label>
        <label>Preset winner email, optional<input name="preset_email" maxlength="200" value="${esc(giveaway.preset_email)}"></label>
        <label>Decoy names, one per line<textarea name="decoys">${esc(giveaway.decoys)}</textarea></label>
        <button class="btn" type="submit">Save extras</button>
      </form>
      <form method="post" action="/admin/giveaways/seed-dummies" class="row">
        <input type="hidden" name="id" value="${giveaway.id}">
        <label>Dummy count<input name="count" type="number" min="1" max="200" value="50"></label>
        <button class="btn" type="submit">Seed dummy entries</button>
      </form>
      <form method="post" action="/admin/giveaways/clear-dummies"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn ghost" type="submit">Clear dummy entries</button></form>
      <p class="row"><a class="btn ghost" href="/admin/giveaways/${esc(giveaway.slug)}.csv">CSV</a> <a class="btn ghost" href="/admin/giveaways.csv">All emails CSV</a></p>
      <h3>Entries</h3>
      ${rows ? `<table><thead><tr><th>Name</th><th>Email</th><th>Entered</th><th></th><th></th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="note">No entries yet.</p>`}
    </details>
    </div>
    <script>
      async function pull(){
        try {
          const res = await fetch("/api/giveaways/${esc(giveaway.slug)}/state?t=" + Date.now(), { cache: "no-store" });
          if (!res.ok) return;
          const data = await res.json();
          const title = document.getElementById("admin-title");
          if (title && data.title) title.textContent = data.title;
          const field = document.getElementById("title-field");
          if (field && document.activeElement !== field && data.title) field.value = data.title;
          const badge = document.getElementById("status-badge");
          if (badge) {
            badge.textContent = data.status === "open" ? "Open" : data.status === "closed" ? "Closed" : data.status === "drawn" ? "Drawn" : "Draft";
            badge.className = "badge " + (data.status || "draft");
          }
          const n = Number(data.count) || 0;
          const count = document.getElementById("admin-count");
          if (count) count.textContent = n + (n === 1 ? " entry" : " entries");
          const winner = document.getElementById("admin-winner");
          if (winner) {
            const total = Number(data.winnersCount) || 1;
            const names = data.winners || [];
            const slots = total > 1 ? total + " winners" : "";
            winner.textContent = slots && names.length ? slots + " · " + names.join(" · ") : slots || (names.length ? "Winner: " + names[names.length - 1] : (data.winner ? "Winner: " + data.winner : "No winner yet"));
          }
        } catch (e) {}
      }
      setInterval(pull, 2000);
    </script>`;
  return page(giveaway.title, body);
}

export function entryUrlFor(slug) {
  return `${siteUrl}/enter/${slug}`;
}
