import { formToken, giveawayKind } from "./picker.js";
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
table { width:100%; border-collapse:collapse; margin-top:8px; }
td, th { text-align:left; padding:8px 6px; border-bottom:1px solid var(--line); vertical-align:top; font-size:0.92rem; }
.stage { min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:48px 32px 64px; }
.stage h1 { font-size:clamp(3rem,6vw,5.4rem); line-height:1.05; max-width:16ch; }
.stage .count { font-size:clamp(1.4rem,3vw,2.2rem); color:var(--gold); font-weight:700; }
.stage img.qr { width:min(320px,40vw); height:auto; background:#fff; border-radius:24px; padding:12px; border:2px solid var(--line); }
.snow { pointer-events:none; position:fixed; inset:0; background-image:radial-gradient(circle, #fff 1.2px, transparent 1.4px); background-size:90px 120px; opacity:.55; }
#spin { font-size:clamp(2.4rem,6vw,4.6rem); font-weight:700; min-height:1.2em; }
#confetti { position:fixed; inset:auto 0 0 0; width:100%; height:240px; pointer-events:none; }
#test-hotspot { position:fixed; top:0; right:0; width:28px; height:28px; padding:0; border:0; background:transparent; opacity:0; cursor:pointer; }
#test-spin { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; background:#254f55cc; z-index:5; }
#test-spin[hidden] { display:none; }
#test-panel { width:min(420px, 92vw); padding:16px; border-radius:18px; background:#fffbed; border:2px solid var(--line); text-align:left; }
#test-picks { display:flex; flex-wrap:wrap; gap:6px; max-height:180px; overflow:auto; }
#test-picks button { min-height:36px; margin:0; padding:0 10px; font-size:.82rem; }
@media (prefers-reduced-motion: reduce) { .snow { display:none; } }
`;

function page(title, body, { stage = false } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&display=swap"><style>${css}</style></head><body>${stage ? `<div class="snow" aria-hidden="true"></div>` : ""}${body}</body></html>`;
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

export function renderPickerEnter({ giveaways, selected, message, error, secret }) {
  const openedAt = Date.now();
  const flash = error ? `<p class="banner">${esc(error)}</p>` : message ? `<p class="banner">${esc(message)}</p>` : "";
  const rules = `<p class="note">No purchase necessary. Open to US residents only. One win per person across the whole stream. You must be 18 or older.</p>`;
  const cards = (giveaways || []).map((giveaway) => {
    const token = formToken(secret, giveaway.id, openedAt);
    return `<article class="card" id="${esc(giveaway.slug)}">
      <h2>${esc(giveaway.title)}</h2>
      ${giveawayKind(giveaway) === "practice" ? `<p class="banner">Practice round, no prize</p>` : ""}
      ${giveaway.prize ? `<p>${esc(giveaway.prize)}${giveaway.sponsor ? ` · ${esc(giveaway.sponsor)}` : ""}</p>` : ""}
      <form method="post" action="/enter/${esc(giveaway.slug)}">
        <input type="hidden" name="giveaway" value="${esc(giveaway.slug)}">
        <input type="hidden" name="form_token" value="${esc(token)}">
        <label>Name<input name="name" required maxlength="60" autocomplete="name"></label>
        <label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label>
        <label class="prize"><input type="checkbox" name="us" value="yes" required><span>I live in the United States</span></label>
        <label class="prize"><input type="checkbox" name="adult" value="yes" required><span>I am 18 or older</span></label>
        <label class="hp">Company<input name="company_site" tabindex="-1" autocomplete="off"></label>
        <button class="btn" type="submit">Enter</button>
      </form>
    </article>`;
  }).join("");
  const body = `<div class="wrap"><p class="note">Friday, December 18, 2026 · 2:00–8:00 PM ET</p><h1>Enter the drawing</h1>
    <p class="banner">Open to US residents only.</p>
    ${rules}
    ${flash}
    ${cards || `<p class="card"><b>No drawing open right now, stay tuned.</b></p>`}
    <p class="note"><a href="/rules">Official rules</a></p></div>`;
  return page("Enter the drawing", body);
}

export function renderDrawScreen({ giveaway, count, qr, reveal, error, entryUrl, testSpin }) {
  const shortUrl = entryUrl.replace(/^https?:\/\//, "");
  const names = reveal ? [...(reveal.decoys || []), reveal.winner] : [];
  const rehearsal = testSpin || { allowed: false, dummies: [], reel: [], record: false };
  const testPanel = rehearsal.allowed
    ? `<label>Name<input id="test-name" maxlength="80" autocomplete="off"></label><div id="test-picks">${rehearsal.dummies.map((name) => `<button class="btn ghost" type="button" data-test-name="${esc(name)}">${esc(name)}</button>`).join("")}</div><button class="btn" type="button" id="test-go">Spin</button>`
    : `<p id="test-block">Not available: this drawing has real entries</p>`;
  const kind = giveawayKind(giveaway);
  const qrBlock = kind === "scripted" ? "" : `<img class="qr" alt="QR code for the entry page" src="${esc(qr)}"><p>${esc(shortUrl)}</p>`;
  const body = `<div class="stage">
      <p class="note">Drawing</p>
      <h1>${esc(giveaway.title)}</h1>
      ${kind === "practice" ? `<p class="banner">Practice round, no prize</p>` : ""}
      <p class="count" id="count">${count} ${count === 1 ? "entry" : "entries"}</p>
      ${error ? `<p class="banner">${esc(error)}</p>` : ""}
      ${qrBlock}
      <form method="post" action="/draw/${esc(giveaway.slug)}"><button class="btn" type="submit">Draw</button> <button class="btn ghost" name="redraw" value="yes" type="submit">Redraw</button> <button class="btn ghost" name="reset" value="yes" type="submit">Reset draw</button></form>
    </div>
    <button id="test-hotspot" type="button"></button>
    <div id="test-spin" hidden><div id="test-panel">${testPanel}</div></div>
    <script>
      window.runDrawSpin = function (winner, names) {
        const stage = document.querySelector(".stage");
        let spin = document.getElementById("spin");
        if (!spin) { spin = document.createElement("div"); spin.id = "spin"; stage.insertBefore(spin, stage.querySelector("form")); }
        let canvas = document.getElementById("confetti");
        if (!canvas) { canvas = document.createElement("canvas"); canvas.id = "confetti"; canvas.width = 1200; canvas.height = 240; stage.appendChild(canvas); }
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        function burst(){
          const x = canvas.getContext("2d");
          const bits = Array.from({length:90}, () => ({x:Math.random()*canvas.width,y:0,v:2+Math.random()*4,color:Math.random()>.5?"#f2b33d":"#fff"}));
          function frame(){ x.clearRect(0,0,canvas.width,canvas.height); bits.forEach(b => { b.y += b.v; x.fillStyle = b.color; x.fillRect(b.x,b.y,6,8); }); if (bits.some(b => b.y < canvas.height)) requestAnimationFrame(frame); }
          frame();
        }
        const reel = (names || []).concat([winner]);
        if (reduced) { spin.textContent = winner; burst(); return; }
        let i = 0, delay = 40;
        function tick(){ spin.textContent = reel[i % reel.length] || winner; i++; delay = Math.min(420, delay + 18); if (delay < 420) setTimeout(tick, delay); else { spin.textContent = winner; burst(); } }
        tick();
      };
      const testSpin = ${JSON.stringify({ allowed: rehearsal.allowed, record: Boolean(rehearsal.record), reel: rehearsal.reel })};
      const overlay = document.getElementById("test-spin");
      function openTest(){ overlay.hidden = false; const field = document.getElementById("test-name"); if (field) field.focus(); }
      function closeTest(){ overlay.hidden = true; }
      document.getElementById("test-hotspot").onclick = openTest;
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") { closeTest(); return; }
        const typing = event.target && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA");
        if (!typing && event.shiftKey && (event.key === "T" || event.key === "t")) { event.preventDefault(); openTest(); }
      });
      overlay.addEventListener("click", function (event) { if (event.target === overlay) closeTest(); });
      document.querySelectorAll("[data-test-name]").forEach(function (button) {
        button.onclick = function () { document.getElementById("test-name").value = button.getAttribute("data-test-name"); };
      });
      const go = document.getElementById("test-go");
      if (go) go.onclick = async function () {
        const name = (document.getElementById("test-name").value || "").trim();
        if (!name || !testSpin.allowed) return;
        if (testSpin.record) {
          const res = await fetch("/draw/${esc(giveaway.slug)}/practice-spin", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "name=" + encodeURIComponent(name) });
          if (!res.ok) return;
        }
        closeTest();
        window.runDrawSpin(name, testSpin.reel.filter(function (item) { return item !== name; }));
      };
      async function pull(){ try { const res=await fetch("/api/giveaways/${esc(giveaway.slug)}/count",{cache:"no-store"}); const data=await res.json(); const n=Number(data.count)||0; document.getElementById("count").textContent=n+" "+(n===1?"entry":"entries"); } catch(e){} }
      setInterval(pull, 5000);
      ${reveal ? `window.runDrawSpin(${JSON.stringify(reveal.winner)}, ${JSON.stringify(names)});` : ""}
    </script>`;
  return page(giveaway.title, body, { stage: true });
}

export function renderGiveawayAdmin({ giveaways, entriesById, winnersById, flash }) {
  const banner = flash?.error ? `<p class="banner">${esc(flash.error)}</p>` : flash?.saved ? `<p class="banner">${esc(flash.saved)}</p>` : "";
  const cards = giveaways.map((giveaway) => {
    const entries = entriesById.get(Number(giveaway.id)) || [];
    const winners = winnersById.get(Number(giveaway.id)) || [];
    const rows = entries.map((entry) => `<tr><td>${esc(entry.name)}</td><td>${esc(entry.email)}</td><td>${esc(when(entry.created_at))}</td><td>${Number(entry.is_practice) ? `<span class="flag">Practice</span>` : ""}${Number(entry.is_dummy) ? `<span class="flag">Dummy</span>` : ""}${Number(entry.flagged) ? `<span class="flag">Flagged</span>` : ""}</td><td><form method="post" action="/admin/giveaways/remove-entry"><input type="hidden" name="id" value="${entry.id}"><button class="btn ghost" type="submit">Remove</button></form></td></tr>`).join("");
    const won = winners.map((winner) => `<li>${esc(winner.name)}${winner.email ? ` · ${esc(winner.email)}` : ""} · ${esc(winner.status)} · ${esc(when(winner.drawn_at))}</li>`).join("");
    return `<article class="card" id="giveaway-${esc(giveaway.slug)}">
      <p class="note">${esc(giveaway.status)}${giveawayKind(giveaway) === "scripted" ? " · Scripted" : ""}${giveawayKind(giveaway) === "practice" ? " · Practice" : ""} · ${esc(giveaway.slug)}</p>
      <h2>${esc(giveaway.title)}</h2>
      <div class="row">
        <form method="post" action="/admin/giveaways/open"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn" type="submit">Open entries</button></form>
        <form method="post" action="/admin/giveaways/close"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn ghost" type="submit">Close entries</button></form>
        <a class="btn ghost" href="/draw/${esc(giveaway.slug)}">Open draw screen</a>
        <a class="btn ghost" href="/admin/giveaways/${esc(giveaway.slug)}.csv">CSV</a>
        <form method="post" action="/admin/giveaways/reset"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn ghost" type="submit">Reset draw</button></form>
      </div>
      <form method="post" action="/admin/giveaways/seed-dummies" class="row">
        <input type="hidden" name="id" value="${giveaway.id}">
        <label>Dummy count<input name="count" type="number" min="1" max="200" value="50"></label>
        <button class="btn" type="submit">Seed dummy entries</button>
      </form>
      <form method="post" action="/admin/giveaways/clear-dummies"><input type="hidden" name="id" value="${giveaway.id}"><button class="btn ghost" type="submit">Clear dummy entries</button></form>
      <form method="post" action="/admin/giveaways/save">
        <input type="hidden" name="id" value="${giveaway.id}">
        <label>Title<input name="title" required maxlength="120" value="${esc(giveaway.title)}"></label>
        <label>Sponsor<input name="sponsor" maxlength="80" value="${esc(giveaway.sponsor)}"></label>
        <label>Prize<input name="prize" maxlength="200" value="${esc(giveaway.prize)}"></label>
        <label>Winners<input name="winners_count" type="number" min="1" max="20" value="${esc(giveaway.winners_count)}"></label>
        <label>Type<select name="kind"><option value="normal" ${giveawayKind(giveaway) === "normal" ? "selected" : ""}>Normal prize</option><option value="scripted" ${giveawayKind(giveaway) === "scripted" ? "selected" : ""}>Scripted</option><option value="practice" ${giveawayKind(giveaway) === "practice" ? "selected" : ""}>Practice</option></select></label>
        <label>Preset winner display name<input name="preset_name" maxlength="80" value="${esc(giveaway.preset_name)}"></label>
        <label>Preset winner email, optional<input name="preset_email" maxlength="200" value="${esc(giveaway.preset_email)}"></label>
        <label>Decoy names, one per line<textarea name="decoys">${esc(giveaway.decoys)}</textarea></label>
        <button class="btn" type="submit">Save</button>
      </form>
      <h3>Winners</h3>
      ${won ? `<ul>${won}</ul>` : `<p class="note">No winner yet.</p>`}
      <h3>Entries · ${entries.length}</h3>
      ${rows ? `<table><thead><tr><th>Name</th><th>Email</th><th>Entered</th><th></th><th></th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="note">No entries yet.</p>`}
      <form method="post" action="/admin/giveaways/delete"><input type="hidden" name="id" value="${giveaway.id}"><input type="hidden" name="confirm" value="yes"><button class="btn ghost" type="submit">Delete giveaway</button></form>
    </article>`;
  }).join("");
  const body = `<div class="wrap"><p><a href="/admin">Back to the desk</a></p><h1>Giveaways</h1>
    ${banner}
    <p class="row"><a class="btn ghost" href="/admin/giveaways.csv">All emails CSV</a></p>
    <article class="card"><h2>New giveaway</h2>
      <form method="post" action="/admin/giveaways">
        <label>Title<input name="title" required maxlength="120"></label>
        <label>Sponsor<input name="sponsor" maxlength="80"></label>
        <label>Prize<input name="prize" maxlength="200"></label>
        <label>Winners<input name="winners_count" type="number" min="1" max="20" value="1"></label>
        <label>Type<select name="kind"><option value="normal">Normal prize</option><option value="scripted">Scripted</option><option value="practice">Practice</option></select></label>
        <button class="btn" type="submit">Create draft</button>
      </form>
    </article>
    ${cards}</div>`;
  return page("Giveaways", body);
}

export function entryUrlFor(slug) {
  return `${siteUrl}/enter/${slug}`;
}
