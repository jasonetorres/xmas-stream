(function () {
  if (document.body.classList.contains("live") || document.body.classList.contains("green")) return;
  var params = new URLSearchParams(location.search);
  try {
    if (params.get("snow") === "1") localStorage.setItem("snow", "full");
    if (params.get("snow") === "0") localStorage.removeItem("snow");
  } catch (e) {}
  var forced = false;
  try { forced = localStorage.getItem("snow") === "full" || params.get("snow") === "1"; } catch (e) {}
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches && !forced;
  var canvas = document.createElement("canvas");
  canvas.id = "falling-snow";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;";
  document.body.appendChild(canvas);
  var ctx = canvas.getContext("2d");
  var count = reduced ? 60 : 96;
  var flakes = [];
  function size() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  function seed(flake) {
    flake.x = Math.random() * canvas.width;
    flake.y = Math.random() * canvas.height;
    flake.r = reduced ? 0.7 + Math.random() * 0.7 : 0.9 + Math.random() * 1.5;
    flake.vy = reduced ? 8 + Math.random() * 8 : 36 + Math.random() * 48;
    flake.vx = (Math.random() - 0.5) * (reduced ? 4 : 14);
    flake.a = reduced ? 0.28 + Math.random() * 0.2 : 0.45 + Math.random() * 0.4;
  }
  function init() {
    size();
    flakes = [];
    for (var i = 0; i < count; i++) {
      var flake = {};
      seed(flake);
      flakes.push(flake);
    }
  }
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!document.hidden) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (var i = 0; i < flakes.length; i++) {
        var flake = flakes[i];
        flake.y += flake.vy * dt;
        flake.x += flake.vx * dt;
        if (flake.y > canvas.height + 4) {
          flake.y = -4;
          flake.x = Math.random() * canvas.width;
        }
        ctx.globalAlpha = flake.a;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    requestAnimationFrame(frame);
  }
  init();
  window.addEventListener("resize", size);
  requestAnimationFrame(frame);
  var toggle = document.getElementById("snow-toggle");
  if (toggle) {
    toggle.textContent = forced ? "Gentle snow" : "Full snow";
    toggle.addEventListener("click", function () {
      try {
        if (forced) localStorage.removeItem("snow");
        else localStorage.setItem("snow", "full");
      } catch (e) {}
      location.reload();
    });
  }
})();
