(() => {
  "use strict";
  const canvas = document.getElementById("winter-scene");
  const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
  let W = 0, H = 0, timer = 0, last = 0, running = false;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const stars = Array.from({ length: 115 }, () => ({
    x: Math.random(), y: Math.random() * 0.62,
    r: rand(0.45, 1.45), phase: rand(0, 6.28), speed: rand(0.3, 1.2)
  }));
  const flakes = Array.from({ length: 145 }, () => ({
    x: Math.random(), y: Math.random(), z: rand(0.35, 1),
    r: rand(0.55, 2.2), drift: rand(-0.12, 0.12), phase: rand(0, 6.28)
  }));

  function resize() {
    W = Math.max(1, innerWidth);
    H = Math.max(1, innerHeight);
    // Keep the wallpaper deliberately lightweight; the WebView scales the canvas to the monitor.
    canvas.width = Math.round(W);
    canvas.height = Math.round(H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawSky(t) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#071426");
    sky.addColorStop(0.48, "#122b43");
    sky.addColorStop(1, "#263e53");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.78, H * 0.2, 0, W * 0.78, H * 0.2, H * 0.7);
    glow.addColorStop(0, "rgba(91,145,174,.22)");
    glow.addColorStop(1, "rgba(30,65,91,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H * 0.8);

    for (const s of stars) {
      const alpha = 0.25 + (Math.sin(t * 0.0007 * s.speed + s.phase) + 1) * 0.28;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#eaf5ff";
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const mx = W * 0.79, my = H * 0.2, mr = Math.min(W, H) * 0.047;
    const halo = ctx.createRadialGradient(mx, my, mr * 0.3, mx, my, mr * 3.8);
    halo.addColorStop(0, "rgba(231,244,255,.2)");
    halo.addColorStop(1, "rgba(180,218,244,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    ctx.fillStyle = "#edf5fb";
    ctx.shadowColor = "rgba(225,241,255,.6)";
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(160,190,211,.2)";
    ctx.beginPath();
    ctx.arc(mx - mr * 0.25, my - mr * 0.18, mr * 0.18, 0, Math.PI * 2);
    ctx.arc(mx + mr * 0.28, my + mr * 0.24, mr * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawAurora(t) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let band = 0; band < 3; band++) {
      const phase = t * (0.00012 + band * 0.000025) + band * 1.8;
      const base = H * (0.24 + band * 0.075);
      const gradient = ctx.createLinearGradient(0, 0, W, 0);
      gradient.addColorStop(0, "rgba(53,210,164,0)");
      gradient.addColorStop(0.22, "rgba(54,218,171,.13)");
      gradient.addColorStop(0.52, "rgba(94,235,191,.24)");
      gradient.addColorStop(0.78, "rgba(90,174,226,.13)");
      gradient.addColorStop(1, "rgba(68,190,171,0)");
      ctx.beginPath();
      for (let x = -20; x <= W + 20; x += Math.max(12, W / 100)) {
        const wave = Math.sin(x / W * 7.2 + phase) * H * 0.035
          + Math.sin(x / W * 13.5 - phase * 0.7) * H * 0.018;
        const y = base + wave;
        if (x < 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = gradient;
      ctx.lineWidth = H * (0.055 - band * 0.008);
      ctx.lineCap = "round";
      ctx.shadowColor = band === 1 ? "rgba(74,236,184,.32)" : "rgba(78,180,220,.24)";
      ctx.shadowBlur = 34;
      ctx.stroke();
    }
    ctx.restore();
  }

  function mountain(points, color, capColor) {
    ctx.beginPath();
    ctx.moveTo(points[0][0] * W, H);
    for (const [x, y] of points) ctx.lineTo(x * W, y * H);
    ctx.lineTo(points[points.length - 1][0] * W, H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();

    if (capColor) {
      const [px, py] = points[Math.floor(points.length / 2)];
      ctx.beginPath();
      ctx.moveTo(px * W, py * H);
      ctx.lineTo((px - 0.055) * W, (py + 0.075) * H);
      ctx.lineTo((px - 0.018) * W, (py + 0.061) * H);
      ctx.lineTo((px + 0.012) * W, (py + 0.095) * H);
      ctx.lineTo((px + 0.058) * W, (py + 0.075) * H);
      ctx.closePath();
      ctx.fillStyle = capColor;
      ctx.fill();
    }
  }

  function drawMountains() {
    mountain([[0,.53],[.09,.39],[.17,.49],[.27,.31],[.38,.52],[.5,.35],[.62,.52],[.73,.34],[.84,.5],[.93,.38],[1,.52]], "#20384e", "#dce9f2");
    mountain([[0,.67],[.13,.53],[.25,.62],[.39,.46],[.51,.64],[.66,.48],[.8,.65],[.92,.5],[1,.62]], "#172f45", "#cbdce8");
    mountain([[0,.78],[.16,.65],[.29,.74],[.45,.59],[.6,.76],[.77,.61],[.9,.75],[1,.66]], "#10283d", "#d5e4ee");
  }

  function drawTree(x, base, scale, tone = 0) {
    const h = H * scale, w = h * 0.56;
    ctx.fillStyle = "#0b2630";
    ctx.fillRect(x * W - w * 0.045, base * H - h * 0.1, w * 0.09, h * 0.12);
    const colors = ["#0b3940", "#10434a", "#123a45"];
    ctx.fillStyle = colors[tone % colors.length];
    for (let i = 0; i < 3; i++) {
      const y = base * H - h * (0.42 + i * 0.22);
      const half = w * (0.5 - i * 0.1);
      ctx.beginPath();
      ctx.moveTo(x * W, y - h * 0.36);
      ctx.lineTo(x * W - half, y + h * 0.14);
      ctx.lineTo(x * W + half, y + h * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(228,241,249,.78)";
      ctx.beginPath();
      ctx.moveTo(x * W, y - h * 0.36);
      ctx.lineTo(x * W - half * 0.46, y - h * 0.02);
      ctx.lineTo(x * W - half * 0.08, y - h * 0.08);
      ctx.lineTo(x * W + half * 0.34, y + h * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = colors[tone % colors.length];
    }
  }

  function drawCabin(x, base, scale, warm = true) {
    const w = W * scale, h = H * scale * 0.74, left = x * W - w / 2, top = base * H - h;
    ctx.fillStyle = "#302e38";
    ctx.fillRect(left, top + h * 0.27, w, h * 0.73);
    ctx.beginPath();
    ctx.moveTo(left - w * 0.12, top + h * 0.32);
    ctx.lineTo(left + w * 0.5, top);
    ctx.lineTo(left + w * 1.12, top + h * 0.32);
    ctx.closePath();
    ctx.fillStyle = "#172b3b";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(left - w * 0.12, top + h * 0.32);
    ctx.lineTo(left + w * 0.5, top);
    ctx.lineTo(left + w * 1.12, top + h * 0.32);
    ctx.lineTo(left + w * 0.95, top + h * 0.28);
    ctx.lineTo(left + w * 0.5, top + h * 0.07);
    ctx.lineTo(left + w * 0.04, top + h * 0.29);
    ctx.closePath();
    ctx.fillStyle = "#e4edf4";
    ctx.fill();
    ctx.fillStyle = warm ? "#f5c978" : "#b6d6ee";
    const win = w * 0.17;
    ctx.shadowColor = warm ? "rgba(255,195,103,.65)" : "rgba(150,205,255,.5)";
    ctx.shadowBlur = 12;
    ctx.fillRect(left + w * 0.17, top + h * 0.45, win, win);
    ctx.fillRect(left + w * 0.65, top + h * 0.45, win, win);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#182331";
    ctx.fillRect(left + w * 0.42, top + h * 0.52, w * 0.17, h * 0.48);
    ctx.fillStyle = "#dfeaf1";
    ctx.fillRect(left + w * 0.08, top + h * 0.28, w * 0.84, Math.max(1, h * 0.035));
  }

  function drawVillage() {
    drawCabin(0.16, 0.89, 0.105, true);
    drawCabin(0.29, 0.92, 0.075, false);
    drawCabin(0.77, 0.91, 0.09, true);
    drawCabin(0.9, 0.94, 0.065, true);
    const treePositions = [
      [0.03,.94,.24,0],[.09,.91,.32,1],[.36,.94,.23,2],[.43,.93,.3,0],
      [.56,.94,.26,1],[.66,.92,.34,2],[.72,.95,.22,0],[.96,.94,.3,1]
    ];
    for (const [x, base, scale, tone] of treePositions) drawTree(x, base, scale, tone);
  }

  function drawForeground() {
    const ground = ctx.createLinearGradient(0, H * 0.82, 0, H);
    ground.addColorStop(0, "#dce9f1");
    ground.addColorStop(0.45, "#f0f5f8");
    ground.addColorStop(1, "#b8cbd8");
    ctx.fillStyle = ground;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.9);
    ctx.bezierCurveTo(W * 0.22, H * 0.82, W * 0.35, H * 0.94, W * 0.55, H * 0.88);
    ctx.bezierCurveTo(W * 0.75, H * 0.82, W * 0.86, H * 0.94, W, H * 0.86);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawSnow(t, dt) {
    ctx.fillStyle = "rgba(245,250,255,.82)";
    for (const f of flakes) {
      f.y += (0.000045 + f.z * 0.00011) * H * dt;
      f.x += (f.drift + Math.sin(t * 0.00035 + f.phase) * 0.025) * dt * 0.001;
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      if (f.x < -0.02) f.x = 1.02;
      if (f.x > 1.02) f.x = -0.02;
      ctx.globalAlpha = 0.2 + f.z * 0.65;
      ctx.beginPath();
      ctx.arc(f.x * W, f.y * H, f.r * (0.55 + f.z * 0.65), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function draw(t, dt) {
    drawSky(t);
    drawAurora(t);
    drawMountains();
    drawVillage();
    drawForeground();
    drawSnow(t, dt);
  }

  function frame() {
    if (!running || document.hidden) return;
    const now = performance.now();
    const dt = last ? clamp((now - last) / 41.7, 0.5, 2.5) : 1;
    last = now;
    draw(now, dt);
    timer = window.setTimeout(frame, 42);
  }
  function start() {
    if (running || document.hidden) return;
    running = true;
    last = 0;
    frame();
  }
  function stop() {
    running = false;
    window.clearTimeout(timer);
    timer = 0;
  }
  window.addEventListener("resize", () => { resize(); if (running) { last = 0; } });
  document.addEventListener("visibilitychange", () => document.hidden ? stop() : start());
  resize();
  start();
})();
