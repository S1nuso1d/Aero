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
  const previousWindowRects = new Map();
  const windowPauseUntil = new Map();
  const snowfalls = [];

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


  function releaseWindowSnow(windowId) {
    const edges = [...windowEdges.values()].filter((edge) => edge.windowId === windowId);
    for (const edge of edges) {
      const samples = edge.profile || [];
      const stride = Math.max(1, Math.floor(samples.length / 90));
      for (let i = 0; i < samples.length; i += stride) {
        const height = samples[i] || 0;
        if (height < 0.8) continue;
        const x = edge.left + (i / Math.max(1, samples.length - 1)) * (edge.right - edge.left);
        const count = Math.min(5, Math.max(1, Math.ceil(height / 9)));
        for (let n = 0; n < count && snowfalls.length < 1800; n++) {
          snowfalls.push({
            x: x + rnd(-3, 3),
            y: edge.top - height * rnd(0.65, 1),
            vx: rnd(-1.8, 1.8),
            vy: rnd(-0.4, 1.2),
            gravity: rnd(0.08, 0.16),
            size: rnd(1.3, 3.8),
            life: rnd(34, 76),
            max: 76,
            spin: rnd(-0.08, 0.08)
          });
        }
      }
    }
    for (const [key, edge] of windowEdges) {
      if (edge.windowId === windowId) windowEdges.delete(key);
    }
  }

  function drawWindowSnow(dt) {
    for (const edge of windowEdges.values()) {
      const width = edge.right - edge.left;
      if (width <= 0 || edge.top < -60 || edge.top > H + 4) continue;
      const profile = edge.profile;
      const pauseUntil = windowPauseUntil.get(edge.windowId) || 0;
      // Keep the rounded window corners completely clear: snow begins only
      // after a generous inset, then fades in gradually rather than forming a cap
      // right at the vertical edge.
      const cornerClearance = Math.min(48, Math.max(30, width * 0.075));
      const edgeFade = Math.min(28, Math.max(18, width * 0.045));
      const smoothStep = (value) => {
        const t = Math.max(0, Math.min(1, value));
        return t * t * (3 - 2 * t);
      };
      const edgeWeight = (x) => smoothStep((Math.min(x, width - x) - cornerClearance) / edgeFade);
      const step = width / Math.max(1, profile.length - 1);

      if (performance.now() >= pauseUntil) {
        for (let i = 0; i < profile.length; i++) {
          const x = i * step;
          const weight = edgeWeight(x);
          if (weight <= 0) {
            profile[i] = 0;
            continue;
          }
          // Broad, overlapping growth pockets create drifts of different heights.
          // Their width is large enough to avoid sharp isolated spikes.
          const phase = edge.seed * 0.013 + x * 0.021;
          const broad = 0.58 + 0.22 * Math.sin(phase) + 0.13 * Math.sin(phase * 0.47 + 1.7);
          const fine = 0.88 + 0.12 * Math.sin(phase * 2.3 + 0.9);
          const growth = (0.008 + Math.random() * 0.006) * broad * fine;
          profile[i] = Math.min(46, profile[i] + growth * dt * weight);
        }

        // A snow bank cannot keep a vertical face or hang unsupported over a cliff.
        // Limit the height change between neighboring samples in both directions.
        const maxSlope = Math.max(0.9, step * 0.62);
        for (let i = 1; i < profile.length; i++) {
          profile[i] = Math.min(profile[i], profile[i - 1] + maxSlope);
        }
        for (let i = profile.length - 2; i >= 0; i--) {
          profile[i] = Math.min(profile[i], profile[i + 1] + maxSlope);
        }
        // Keep the clear corner zone mathematically empty after slope correction.
        for (let i = 0; i < profile.length; i++) {
          if (edgeWeight(i * step) <= 0) profile[i] = 0;
        }
      }

      const smooth = (i) => {
        const a = profile[Math.max(0, i - 2)];
        const b = profile[Math.max(0, i - 1)];
        const c = profile[i];
        const d = profile[Math.min(profile.length - 1, i + 1)];
        const e = profile[Math.min(profile.length - 1, i + 2)];
        return (a + 2 * b + 3 * c + 2 * d + e) / 9;
      };
      const heightAt = (i, scale = 1) => smooth(i) * edgeWeight(i * step) * scale;
      const maxHeight = Math.max(0, ...profile);
      if (maxHeight < 0.35) continue;

      // Build a soft, continuous contour; quadratic joins remove the old jagged rectangle edge.
      const traceSnow = (scale = 1, baseline = 1) => {
        sctx.beginPath();
        sctx.moveTo(edge.left, edge.top + baseline);
        const firstY = edge.top - heightAt(0, scale);
        sctx.lineTo(edge.left, firstY);
        for (let i = 1; i < profile.length; i++) {
          const x = edge.left + i * step;
          const y = edge.top - heightAt(i, scale);
          const prevX = edge.left + (i - 1) * step;
          const prevY = edge.top - heightAt(i - 1, scale);
          const midX = (prevX + x) / 2;
          const midY = (prevY + y) / 2;
          sctx.quadraticCurveTo(prevX, prevY, midX, midY);
        }
        sctx.lineTo(edge.right, edge.top - heightAt(profile.length - 1, scale));
        sctx.lineTo(edge.right, edge.top + baseline);
        sctx.closePath();
      };

      // Layer 1: a faint contact shadow makes the snow sit on the window frame.
      traceSnow(0.82, 2.5);
      sctx.fillStyle = "rgba(91,119,151,.22)";
      sctx.shadowColor = "rgba(70,98,132,.16)";
      sctx.shadowBlur = 5;
      sctx.shadowOffsetY = 2;
      sctx.fill();
      sctx.shadowBlur = 0;
      sctx.shadowOffsetY = 0;

      // Layer 2: the dense, slightly blue shaded body of the drift.
      const body = sctx.createLinearGradient(0, edge.top - maxHeight, 0, edge.top + 2);
      body.addColorStop(0, "rgba(255,255,255,.99)");
      body.addColorStop(.38, "rgba(246,250,255,.98)");
      body.addColorStop(.78, "rgba(224,237,249,.96)");
      body.addColorStop(1, "rgba(188,210,233,.88)");
      traceSnow(1, 1);
      sctx.fillStyle = body;
      sctx.shadowColor = "rgba(216,235,255,.34)";
      sctx.shadowBlur = 8;
      sctx.fill();
      sctx.shadowBlur = 0;

      // Layer 3: a thin translucent icy underside gives the buildup visible depth.
      traceSnow(.48, .7);
      const underside = sctx.createLinearGradient(0, edge.top - maxHeight * .48, 0, edge.top + 2);
      underside.addColorStop(0, "rgba(255,255,255,.06)");
      underside.addColorStop(.65, "rgba(220,237,252,.2)");
      underside.addColorStop(1, "rgba(160,190,220,.28)");
      sctx.fillStyle = underside;
      sctx.fill();

      // Layer 4: a clean, bright ridge catches the light along the uneven top contour.
      sctx.beginPath();
      for (let i = 0; i < profile.length; i++) {
        const x = edge.left + i * step;
        const y = edge.top - heightAt(i);
        if (i === 0) sctx.moveTo(x, y);
        else sctx.lineTo(x, y);
      }
      sctx.strokeStyle = "rgba(255,255,255,.96)";
      sctx.lineWidth = 1.25;
      sctx.lineCap = "round";
      sctx.lineJoin = "round";
      sctx.stroke();

      // Small rounded snow pillows break up the silhouette without creating a hard strip.
      for (let i = 5; i < profile.length - 5; i += 13) {
        const h = heightAt(i);
        if (h < 2.5 || Math.sin(i * 8.31 + edge.seed) < .05) continue;
        const x = edge.left + i * step;
        const radius = Math.min(5.5, 1.8 + h * .12);
        sctx.beginPath();
        sctx.ellipse(x, edge.top - h + .5, radius * 1.45, radius * .55, 0, Math.PI, 0);
        sctx.fillStyle = "rgba(255,255,255,.72)";
        sctx.fill();
      }

      // Sparse ice crystals / highlights on the upper surface.
      sctx.fillStyle = "rgba(255,255,255,.62)";
      for (let i = 3; i < profile.length - 3; i += 7) {
        if (heightAt(i) > 3 && Math.sin(i * 12.989 + edge.seed) > .15) {
          sctx.beginPath();
          sctx.arc(edge.left + i * step, edge.top - heightAt(i) + 2, 1.05, 0, 6.283);
          sctx.fill();
        }
      }
    }
  }

  function drawSnowfalls(dt) {
    for (let i = snowfalls.length - 1; i >= 0; i--) {
      const p = snowfalls[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx += p.spin * dt;
      p.vx *= 0.992;
      p.vy += p.gravity * dt;
      p.life -= dt;
      if (p.life <= 0 || p.y > H + 24 || p.x < -24 || p.x > W + 24) {
        snowfalls.splice(i, 1);
        continue;
      }
      const alpha = Math.min(1, p.life / p.max);
      sctx.globalAlpha = alpha;
      sctx.fillStyle = "#f7fbff";
      sctx.beginPath();
      sctx.arc(p.x, p.y, p.size, 0, 6.283);
      sctx.fill();
    }
    sctx.globalAlpha = 1;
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
      bottom: rect.bottom / dpr - originY,
      changed: rect.changed === true
    }));
    const currentRects = new Map(rects.map((rect) => [rect.id, rect]));
    const now = performance.now();

    // The native WinEvent hook identifies the exact HWND that moved.
    // Never infer movement from every changed rectangle in a z-order snapshot:
    // Windows may update several bounds at once even though only one window is dragged.
    const movedWindow = rects.find((rect) => rect.changed)?.id ?? null;
    if (movedWindow !== null) {
      releaseWindowSnow(movedWindow);
      windowPauseUntil.set(movedWindow, now + 1800);
    }

    // A missing HWND is treated as closed/minimized only when it is absent
    // from the fresh enumeration; this path never clears profiles of visible windows.
    for (const [id] of previousWindowRects) {
      if (!currentRects.has(id)) {
        releaseWindowSnow(id);
        windowPauseUntil.delete(id);
      }
    }
    previousWindowRects.clear();
    for (const [id, rect] of currentRects) previousWindowRects.set(id, rect);

    const next = new Map();
    for (let i = 0; i < rects.length; i++) {
      const rect = rects[i];
      let segments = [[rect.left, rect.right]];
      // EnumWindows returns topmost windows first. Clip edges hidden by windows above.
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
        if (right - left < 14 || rect.top < -60 || rect.top > H + 4) return;
        const key = rect.id + ":" + index;
        const previous = windowEdges.get(key);
        const samples = Math.max(8, Math.min(180, Math.ceil((right - left) / 7)));
        const profile = previous?.profile?.length === samples
          ? previous.profile
          : Array.from({ length: samples }, () => 0);
        next.set(key, {
          windowId: rect.id,
          left, right, top: rect.top,
          profile,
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
    if (cfg.snowDesktop) {
      drawWindowSnow(dt);
      drawSnowfalls(dt);
    }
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
    if (!cfg.snowDesktop) {
      windowEdges.clear();
      snowfalls.length = 0;
    }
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
    listen("aero-clear-window-snow", () => { for (const edge of windowEdges.values()) edge.profile.fill(0); snowfalls.length = 0; }).catch(() => {});
  }
  resize(); ensureLoop();
})();
