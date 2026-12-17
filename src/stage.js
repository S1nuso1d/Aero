(() => {
  "use strict";
  const listen = window.__TAURI__?.event?.listen;
  const snowC = document.getElementById("snow"), fxC = document.getElementById("fx");
  const sctx = snowC.getContext("2d"), fctx = fxC.getContext("2d");
  const DENS = { low: 0.5, normal: 1, high: 1.8 };
  const read = () => {
    const d = { festive: true, snowDesktop: true, fireworks: true, density: "normal" };
    try { Object.assign(d, JSON.parse(localStorage.getItem("aero.festive") || "{}")); } catch {}
    return d;
  };
  let cfg = read(), W = 0, H = 0, flakes = [], frameTimer = 0, last = 0;
  const windowEdges = new Map();

  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 32;
  { const g = sprite.getContext("2d"), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,.8)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 32, 32); }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    for (const c of [snowC, fxC]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = cfg.festive && cfg.snowDesktop
      ? Math.min(260, Math.round((W * H) / (1920 * 1080) * 95 * (DENS[cfg.density] || 1)))
      : 0;
    flakes = Array.from({ length: n }, () => {
      const z = 0.35 + Math.random() * 0.65;
      return { x: Math.random() * W, y: Math.random() * H, z, s: 3 + z * 7, vy: 0.8 + z * 1.9, a: 0.3 + z * 0.65, ph: Math.random() * 6.28 };
    });
  }


  function drawWindowSnow(dt) {
    for (const edge of windowEdges.values()) {
      edge.depth = Math.min(13, edge.depth + 0.012 * dt);
      const left = edge.left, right = edge.right, y = edge.top;
      if (right <= left || y < -16 || y > H + 4) continue;
      const depth = edge.depth;
      sctx.beginPath();
      sctx.moveTo(left, y);
      sctx.lineTo(right, y);
      sctx.lineTo(right, y + depth * 0.48);
      for (let x = right; x >= left; x -= 9) {
        const bump = 1.2 + Math.sin((x + edge.seed) * 0.075) * 1.1;
        sctx.lineTo(x, y + depth * 0.48 + bump);
      }
      sctx.lineTo(left, y);
      sctx.closePath();
      sctx.fillStyle = "rgba(238,246,255,.88)";
      sctx.shadowColor = "rgba(220,237,255,.34)";
      sctx.shadowBlur = 5;
      sctx.fill();
      sctx.shadowBlur = 0;
      sctx.fillStyle = "rgba(255,255,255,.62)";
      sctx.fillRect(left, y, Math.max(0, right - left), 1);
    }
  }

  function updateWindowEdges(payload) {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const originX = (window.screenX || 0);
    const originY = (window.screenY || 0);
    const rects = (Array.isArray(payload) ? payload : []).map((rect) => ({
      id: String(rect.id),
      left: rect.left / dpr - originX,
      right: rect.right / dpr - originX,
      top: rect.top / dpr - originY,
      bottom: rect.bottom / dpr - originY
    }));
    const next = new Map();
    for (let i = 0; i < rects.length; i++) {
      const rect = rects[i];
      let segments = [[rect.left, rect.right]];
      // EnumWindows returns topmost windows first. Remove portions hidden by
      // any window above this one so snow never appears over an occluding window.
      for (let j = 0; j < i && segments.length; j++) {
        const above = rects[j];
        if (above.top > rect.top || above.bottom <= rect.top) continue;
        const remaining = [];
        for (const [left, right] of segments) {
          if (above.right <= left || above.left >= right) remaining.push([left, right]);
          else {
            if (above.left > left) remaining.push([left, Math.min(right, above.left)]);
            if (above.right < right) remaining.push([Math.max(left, above.right), right]);
          }
        }
        segments = remaining;
      }
      segments.forEach(([left, right], index) => {
        if (right - left < 14 || rect.top < -16 || rect.top > H + 4) return;
        const key = rect.id + ":" + index;
        const previous = windowEdges.get(key);
        next.set(key, {
          left, right, top: rect.top,
          depth: previous?.depth || 0,
          seed: Number(rect.id.slice(-4)) + index * 17 || 0
        });
      });
    }
    windowEdges.clear();
    for (const [id, edge] of next) windowEdges.set(id, edge);
  }

  /* ---------- Салют ---------- */
  let fxActive = false, fxUntil = 0, nextLaunch = 0, rockets = [], parts = [];
  const HUES = [0, 28, 48, 140, 190, 215, 285, 325];
  const rnd = (a, b) => a + Math.random() * (b - a);
  function launch(t) {
    const k = H / 1080, g = 0.12 * k, rise = H * rnd(0.35, 0.7);
    rockets.push({ x: rnd(0.12, 0.88) * W, y: H, vx: rnd(-0.5, 0.5) * k, vy: -Math.sqrt(2 * g * rise), g, hue: HUES[Math.floor(Math.random() * HUES.length)] });
  }
  function burst(x, y, hue) {
    const k = H / 1080, n = Math.round(rnd(60, 110)), ring = Math.random() < 0.35, sp = rnd(3.2, 5.6) * k;
    for (let i = 0; i < n && parts.length < 800; i++) {
      const a = (i / n) * 6.283 + rnd(-0.05, 0.05), v = ring ? sp : sp * Math.sqrt(Math.random());
      const life = rnd(55, 95);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, hue: hue + rnd(-12, 12), s: rnd(1.4, 2.6) * Math.max(k, 0.8) });
    }
  }
  function startFireworks(sec) {
    if (!cfg.festive || !cfg.fireworks) return;
    fxC.style.display = "block";
    fxStep.finale = false;
    fxActive = true; fxUntil = performance.now() + sec * 1000; nextLaunch = 0;
    ensureLoop();
  }
  function fxStep(t, dt) {
    fctx.globalCompositeOperation = "destination-out";
    fctx.fillStyle = "rgba(0,0,0,.24)";
    fctx.fillRect(0, 0, W, H);
    fctx.globalCompositeOperation = "lighter";
    if (t < fxUntil && t >= nextLaunch) {
      const left = fxUntil - t;
      if (left < 1800 && !fxStep.finale) { fxStep.finale = true; for (let i = 0; i < 5; i++) setTimeout(() => launch(), i * 120); }
      launch(); nextLaunch = t + (left < 3000 ? rnd(160, 320) : rnd(350, 900));
    }
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx * dt; r.y += r.vy * dt; r.vy += r.g * dt;
      fctx.fillStyle = `hsl(${r.hue} 100% 75%)`;
      fctx.beginPath(); fctx.arc(r.x, r.y, 2, 0, 6.283); fctx.fill();
      if (r.vy >= -1) { burst(r.x, r.y, r.hue); rockets.splice(i, 1); }
    }
    const g = 0.05 * (H / 1080);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.985; p.vy = p.vy * 0.985 + g * dt;
      if (--p.life <= 0) { parts.splice(i, 1); continue; }
      fctx.fillStyle = `hsla(${p.hue},100%,${60 + 25 * (p.life / p.max)}%,${p.life / p.max})`;
      fctx.beginPath(); fctx.arc(p.x, p.y, p.s, 0, 6.283); fctx.fill();
    }
    if (t >= fxUntil && !rockets.length && !parts.length) {
      fxActive = false; fxStep.finale = false;
      fctx.globalCompositeOperation = "source-over"; fctx.clearRect(0, 0, W, H); fxC.style.display = "none";
    }
  }

  /* ---------- Основной цикл: 30 кадров/с и полная пауза вне видимого слоя ---------- */
  const running = () => !document.hidden && cfg.festive && (cfg.snowDesktop || fxActive);
  function clearStage() {
    sctx.clearRect(0, 0, W, H);
    fctx.clearRect(0, 0, W, H);
  }
  function ensureLoop() {
    if (!frameTimer && running()) {
      last = 0;
      frameTimer = window.setTimeout(() => frame(performance.now()), 33);
    }
  }
  function frame(t) {
    frameTimer = 0;
    if (!running()) { clearStage(); return; }
    const dt = Math.min(3, (last ? (t - last) / 33.3 : 1)) || 1;
    last = t;
    sctx.clearRect(0, 0, W, H);
    if (cfg.snowDesktop) {
      for (const f of flakes) {
        f.y += f.vy * dt; f.x += Math.sin(t * 0.0007 + f.ph) * 0.45 * f.z * dt;
        if (f.y > H + 10) { f.y = -10; f.x = Math.random() * W; }
        if (f.x > W + 10) f.x = -10; else if (f.x < -10) f.x = W + 10;
        sctx.globalAlpha = f.a; sctx.drawImage(sprite, f.x, f.y, f.s, f.s);
      }
      sctx.globalAlpha = 1;
    }
    if (cfg.snowDesktop) drawWindowSnow(dt);
    if (fxActive) fxStep(t, dt);
    if (running()) frameTimer = window.setTimeout(() => frame(performance.now()), 33);
    else clearStage();
  }

  window.addEventListener("resize", () => { resize(); ensureLoop(); });
  window.addEventListener("storage", () => {
    const oldDensity = cfg.density;
    const oldSnow = cfg.snowDesktop;
    cfg = read();
    if (oldDensity !== cfg.density || oldSnow !== cfg.snowDesktop) resize();
    if (!cfg.festive || !cfg.fireworks) {
      fxActive = false; rockets = []; parts = []; fxC.style.display = "none";
    }
    ensureLoop();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      window.clearTimeout(frameTimer); frameTimer = 0; clearStage();
    } else ensureLoop();
  });
  if (typeof listen === "function") {
    listen("aero-festive", (e) => { if (e.payload?.type === "fireworks") startFireworks(Number(e.payload.seconds) || 25); }).catch(() => {});
    listen("aero-window-bounds", (e) => updateWindowEdges(e.payload)).catch(() => {});
    listen("aero-clear-window-snow", () => { for (const edge of windowEdges.values()) edge.depth = 0; }).catch(() => {});
  }
  resize(); ensureLoop();
})();
