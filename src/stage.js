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
  const snowWindows = new Map();
  let latestWindowBounds = [];
  const snowfalls = [];
  const sledActivities = new Map();
  const SLED_SNOW_THRESHOLD = 26;
  const SLED_RIDE_DURATION = 5200;
  const mascotSprites = new Map();
  let stageMascotId = null;

  function setStageMascot(id, svg) {
    if (!id || !svg) return;
    stageMascotId = id;
    loadMascotSprite(id, svg);
  }

  if (listen) {
    Promise.resolve(listen('aero-mascot-changed', (event) => {
      const payload = event && event.payload ? event.payload : {};
      setStageMascot(payload.id, payload.svg);
    })).then(() => {
      try {
        const result = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.emit('aero-stage-ready', {});
        if (result && result.catch) result.catch(() => {});
      } catch {}
    }).catch(() => {});
  }
  // The main drifts are shaped once. Each window adds its own smaller ridges.
  const SNOW_CAP_PROFILE = (() => {
    const count = 181;
    const raw = Array.from({ length: count }, (_, i) => {
      const x = i / (count - 1);
      const gaussian = (center, spread, height) => height * Math.exp(-0.5 * ((x - center) / spread) ** 2);
      const edge = Math.min(1, x / 0.09, (1 - x) / 0.09);
      return Math.max(0, (0.12
        + gaussian(0.19, 0.085, 0.62)
        + gaussian(0.39, 0.13, 0.38)
        + gaussian(0.66, 0.105, 0.78)
        + gaussian(0.84, 0.075, 0.48)) * Math.max(0, edge));
    });
    const peak = Math.max(...raw);
    return raw.map((height) => height / peak);
  })();

  function snowSprite(crystal) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext("2d");
    const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, crystal ? "rgba(214,235,255,.48)" : "rgba(255,255,255,1)");
    glow.addColorStop(.38, "rgba(231,244,255,.62)");
    glow.addColorStop(1, "rgba(229,241,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 32, 32);
    if (crystal) {
      ctx.strokeStyle = "#edf7ff";
      ctx.lineWidth = 1.7;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let branch = 0; branch < 6; branch++) {
        const angle = branch * Math.PI / 3;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        const x = 16 + dx * 8, y = 16 + dy * 8;
        ctx.moveTo(16, 16);
        ctx.lineTo(16 + dx * 12, 16 + dy * 12);
        ctx.moveTo(x + dx * 3 - dy * 3, y + dy * 3 + dx * 3);
        ctx.lineTo(x, y);
        ctx.lineTo(x + dx * 3 + dy * 3, y + dy * 3 - dx * 3);
      }
      ctx.stroke();
    }
    return canvas;
  }
  const dotSprite = snowSprite(false), crystalSprite = snowSprite(true);

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    snowC.width = Math.round(W * dpr);
    snowC.height = Math.round(H * dpr);
    const fxScale = Math.min(dpr, Math.sqrt(1050000 / Math.max(1, W * H)));
    fxC.width = Math.round(W * fxScale);
    fxC.height = Math.round(H * fxScale);
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.setTransform(fxScale, 0, 0, fxScale, 0, 0);
    const n = cfg.festive && cfg.snowDesktop
      ? Math.min(260, Math.round((W * H) / (1920 * 1080) * 95 * (DENS[cfg.density] || 1)))
      : 0;
    flakes = Array.from({ length: n }, () => {
      const depth = Math.random() ** 1.6;
      const crystal = depth > .82 && Math.random() < .46;
      return {
        x: Math.random() * W, y: Math.random() * H, depth,
        sprite: crystal ? crystalSprite : dotSprite,
        size: 2 + depth * (crystal ? 10 : 6),
        speed: .38 + depth * 1.85,
        opacity: .24 + depth * .62,
        phase: Math.random() * Math.PI * 2,
      };
    });
  }


  function releaseWindowSnow(windowId) {
    for (const edge of windowEdges.values()) {
      if (edge.windowId !== windowId) continue;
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
    sledActivities.delete(windowId);
  }

  function makeSnowEdge(rect, left, right, key, snow) {
    const width = rect.right - rect.left;
    const samples = Math.max(8, Math.min(180, Math.ceil((right - left) / 7)));
    const template = Array.from({ length: samples }, (_, index) => {
      const x = left - rect.left + (right - left) * index / (samples - 1);
      const position = x / width;
      const base = SNOW_CAP_PROFILE[Math.round(position * (SNOW_CAP_PROFILE.length - 1))];
      const inset = Math.min(31, width * .08);
      const fade = Math.max(8, Math.min(24, width * .045));
      const t = Math.max(0, Math.min(1, (Math.min(x, width - x) - inset) / fade));
      const ridges = 1 + .15 * Math.sin(x / 23 + snow.seed) + .08 * Math.cos(x / 11 - snow.seed);
      return Math.min(44, base * ridges * 46) * t * t * (3 - 2 * t);
    });
    return {
      key, left, right, top: rect.top, windowId: rect.id, snow,
      windowLeft: rect.left, windowRight: rect.right,
      template, profile: new Float32Array(samples), drawnProgress: -1,
    };
  }

  function loadMascotSprite(id, svg) {
    if (mascotSprites.has(id)) return mascotSprites.get(id);
    if (!svg) return null;
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    mascotSprites.set(id, image);
    return image;
  }
  function startSledRide(edgeKey, edge) {
    if (sledActivities.has(edge.windowId)) return;
    const id = stageMascotId || window.AeroMascots?.get() || 'panda';
    const mascot = mascotSprites.get(id) || loadMascotSprite(id, window.AeroMascots?.preview(id));
    if (!mascot?.complete || !mascot.naturalWidth) return;
    sledActivities.set(edge.windowId, {
      edgeKey,
      startedAt: performance.now(),
      seed: edge.snow.seed,
      mascot
    });
    edge.snow.activityTriggered = true;
  }

  function drawSledActivities(now) {
    for (const [windowId, ride] of sledActivities) {
      const edge = windowEdges.get(ride.edgeKey);
      if (!edge || !edge.profile?.length) {
        sledActivities.delete(windowId);
        continue;
      }
      const elapsed = Math.max(0, now - ride.startedAt);
      const progress = Math.min(1, elapsed / SLED_RIDE_DURATION);
      const travel = progress * progress * (3 - 2 * progress);
      const width = edge.right - edge.left;
      const step = width / Math.max(1, edge.profile.length - 1);
      const x = edge.left + width * (0.17 + travel * 0.66);
      const index = Math.max(0, Math.min(edge.profile.length - 1, Math.round((x - edge.left) / step)));
      const heightAt = (i) => {
        const profile = edge.profile;
        const a = profile[Math.max(0, i - 2)];
        const b = profile[Math.max(0, i - 1)];
        const c = profile[i];
        const d = profile[Math.min(profile.length - 1, i + 1)];
        const e = profile[Math.min(profile.length - 1, i + 2)];
        return (a + 2 * b + 3 * c + 2 * d + e) / 9;
      };
      const surfaceY = edge.top - heightAt(index);
      const nextY = edge.top - heightAt(Math.min(edge.profile.length - 1, index + 2));
      const prevY = edge.top - heightAt(Math.max(0, index - 2));
      const slope = Math.max(-0.16, Math.min(0.16, Math.atan2(nextY - prevY, Math.max(1, step * 4)) * 0.55));
      const bob = Math.sin(elapsed * 0.012) * 1.2;

      sctx.save();
      sctx.translate(x, surfaceY - 1 + bob);
      sctx.rotate(slope);

      // A small wooden sled with curved metal runners.
      sctx.globalAlpha = Math.min(1, progress * 7, (1 - progress) * 7 + 0.15);
      sctx.fillStyle = "rgba(54,75,105,.18)";
      sctx.beginPath();
      sctx.ellipse(0, 1, 21, 3.2, 0, 0, Math.PI * 2);
      sctx.fill();
      sctx.lineCap = "round";
      sctx.lineJoin = "round";
      sctx.strokeStyle = "#8b4e36";
      sctx.lineWidth = 3.2;
      sctx.beginPath();
      sctx.moveTo(-20, -4);
      sctx.quadraticCurveTo(-15, 2, -7, 1);
      sctx.lineTo(13, 1);
      sctx.quadraticCurveTo(20, 1, 22, -5);
      sctx.stroke();
      sctx.strokeStyle = "#d5e3f3";
      sctx.lineWidth = 1.25;
      sctx.beginPath();
      sctx.moveTo(-21, -1);
      sctx.quadraticCurveTo(-15, 5, -7, 4);
      sctx.lineTo(13, 4);
      sctx.quadraticCurveTo(21, 4, 23, -2);
      sctx.stroke();
      sctx.fillStyle = "#b85d3e";
      sctx.beginPath();
      sctx.roundRect(-15, -8, 29, 5, 2);
      sctx.fill();

      sctx.drawImage(ride.mascot, -14, -38, 28, 27);
      // A few kicked-up snow crystals follow the sled.
      sctx.globalAlpha = Math.max(0, 1 - progress) * 0.75;
      sctx.fillStyle = "#fff";
      for (let i = 0; i < 4; i++) {
        const drift = ((elapsed * 0.035 + i * 13 + ride.seed) % 22);
        sctx.beginPath();
        sctx.arc(-19 - drift, -2 - (i % 2) * 5, 1.1 + (i % 2) * 0.45, 0, Math.PI * 2);
        sctx.fill();
      }
      sctx.restore();

      if (progress >= 1) sledActivities.delete(windowId);
    }
    sctx.globalAlpha = 1;
  }

  function drawWindowSnow(dt, now) {
    for (const snow of snowWindows.values()) {
      if (now >= snow.pauseUntil) snow.progress = Math.min(1, snow.progress + dt * .0025);
    }
    for (const edge of windowEdges.values()) {
      const width = edge.right - edge.left;
      if (width <= 0 || edge.top < -60 || edge.top > H + 4) continue;
      const profile = edge.profile;
      const step = width / Math.max(1, profile.length - 1);
      const progress = edge.snow.progress;
      if (edge.drawnProgress !== progress) {
        let peak = 0;
        for (let i = 0; i < profile.length; i++) {
          profile[i] = edge.template[i] * progress;
          peak = Math.max(peak, profile[i]);
        }
        edge.maxHeight = peak;
        edge.drawnProgress = progress;
      }

      const smooth = (i) => {
        const a = profile[Math.max(0, i - 2)];
        const b = profile[Math.max(0, i - 1)];
        const c = profile[i];
        const d = profile[Math.min(profile.length - 1, i + 1)];
        const e = profile[Math.min(profile.length - 1, i + 2)];
        return (a + 2 * b + 3 * c + 2 * d + e) / 9;
      };
      const heightAt = (i, scale = 1) => smooth(i) * scale;
      const maxHeight = edge.maxHeight;
      if (maxHeight < 1.5) continue;
      if (maxHeight >= SLED_SNOW_THRESHOLD && !edge.snow.activityTriggered) {
        startSledRide(edge.key, edge);
      }

      let first = 0, last = profile.length - 1;
      while (first < profile.length && heightAt(first) < 0.8) first++;
      while (last > first && heightAt(last) < 0.8) last--;
      if (last - first < 2) continue;

      // Trace only the snow-covered span. This avoids the thin white line
      // previously drawn across the entire window before the cap had formed.
      const traceSnow = (scale = 1, baseline = 1) => {
        sctx.beginPath();
        const firstX = edge.left + first * step;
        sctx.moveTo(firstX, edge.top + baseline);
        sctx.lineTo(firstX, edge.top - heightAt(first, scale));
        for (let i = first + 1; i <= last; i++) {
          const x = edge.left + i * step;
          const y = edge.top - heightAt(i, scale);
          const prevX = edge.left + (i - 1) * step;
          const prevY = edge.top - heightAt(i - 1, scale);
          sctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
        }
        const lastX = edge.left + last * step;
        sctx.lineTo(lastX, edge.top + baseline);
        sctx.closePath();
      };

      // Layer 1: soft contact shadow.
      traceSnow(0.84, 2.5);
      sctx.fillStyle = "rgba(91,119,151,.22)";
      sctx.shadowColor = "rgba(70,98,132,.16)";
      sctx.shadowBlur = 5;
      sctx.shadowOffsetY = 2;
      sctx.fill();
      sctx.shadowBlur = 0;
      sctx.shadowOffsetY = 0;

      // Layer 2: dense snow body.
      const body = sctx.createLinearGradient(0, edge.top - maxHeight, 0, edge.top + 2);
      body.addColorStop(0, "rgba(255,255,255,.99)");
      body.addColorStop(.38, "rgba(246,250,255,.98)");
      body.addColorStop(.78, "rgba(224,237,249,.96)");
      body.addColorStop(1, "rgba(188,210,233,.88)");
      traceSnow(1, 1);
      sctx.fillStyle = body;
      sctx.fill();

      // Layer 3: translucent icy underside.
      traceSnow(.48, .7);
      const underside = sctx.createLinearGradient(0, edge.top - maxHeight * .48, 0, edge.top + 2);
      underside.addColorStop(0, "rgba(255,255,255,.06)");
      underside.addColorStop(.65, "rgba(220,237,252,.2)");
      underside.addColorStop(1, "rgba(160,190,220,.28)");
      sctx.fillStyle = underside;
      sctx.fill();

      // Keep the snow silhouette soft; a continuous bright ridge stroke
      // reads as an unwanted white stripe on transparent desktop overlays.

      // Soft pillows and tiny crystals add depth without changing the silhouette.
      for (let i = first + 4; i < last - 4; i += 13) {
        const h = heightAt(i);
        if (h < 2.5) continue;
        const x = edge.left + i * step;
        const radius = Math.min(5.5, 1.8 + h * .12);
        sctx.beginPath();
        sctx.ellipse(x, edge.top - h + .5, radius * 1.45, radius * .55, 0, Math.PI, 0);
        sctx.fillStyle = "rgba(255,255,255,.72)";
        sctx.fill();
      }
      sctx.fillStyle = "rgba(255,255,255,.62)";
      for (let i = first + 3; i < last - 3; i += 7) {
        if (heightAt(i) > 3 && Math.sin(i * 12.989 + edge.snow.seed) > .15) {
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

  function updateWindowEdges(payload, dropMovedSnow = true) {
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
    const movedWindow = dropMovedSnow ? rects.find((rect) => rect.changed)?.id : undefined;
    if (movedWindow !== undefined) {
      releaseWindowSnow(movedWindow);
      const snow = snowWindows.get(movedWindow);
      if (snow) Object.assign(snow, { progress: 0, pauseUntil: now + 1800, activityTriggered: false });
    }

    // A missing HWND is treated as closed/minimized only when it is absent
    // from the fresh enumeration; this path never clears profiles of visible windows.
    for (const id of snowWindows.keys()) {
      if (!currentRects.has(id)) {
        sledActivities.delete(id);
        snowWindows.delete(id);
      }
    }

    const next = new Map();
    for (let i = 0; i < rects.length; i++) {
      const rect = rects[i];
      let snow = snowWindows.get(rect.id);
      if (!snow) {
        snow = { progress: 0, pauseUntil: rect.id === movedWindow ? now + 1800 : 0, activityTriggered: false, seed: Number(rect.id.slice(-5)) || 0 };
        snowWindows.set(rect.id, snow);
      }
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
        const unchanged = previous?.left === left && previous.right === right
          && previous.top === rect.top && previous.windowLeft === rect.left && previous.windowRight === rect.right;
        next.set(key, unchanged ? previous : makeSnowEdge(rect, left, right, key, snow));
      });
    }
    windowEdges.clear();
    for (const [id, edge] of next) windowEdges.set(id, edge);
    if (!windowEdges.size) snowfalls.length = 0;
  }

  /* ---------- Салют ---------- */
  let fxActive = false, fxUntil = 0, nextLaunch = 0;
  let rockets = [], parts = [], waves = [];
  const MAX_FIREWORK_PARTICLES = 216;
  const MAX_ROCKETS = 4;
  const HUES = [0, 28, 48, 140, 190, 215, 285, 325];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const fireworkSprites = new Map();

  function fireworkSprite(hue) {
    if (fireworkSprites.has(hue)) return fireworkSprites.get(hue);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext("2d");
    const glow = ctx.createRadialGradient(12, 12, 0, 12, 12, 12);
    glow.addColorStop(0, "white");
    glow.addColorStop(.23, `hsla(${hue},100%,78%,.98)`);
    glow.addColorStop(1, `hsla(${hue},100%,60%,0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 24, 24);
    fireworkSprites.set(hue, canvas);
    return canvas;
  }

  function launch() {
    const k = Math.max(.7, H / 1080), g = .12 * k;
    const hue = HUES[Math.floor(Math.random() * HUES.length)];
    rockets.push({
      x: rnd(.12, .88) * W, y: H + 4, vx: rnd(-.48, .48) * k,
      vy: -Math.sqrt(2 * g * H * rnd(.35, .65)), g, hue, sprite: fireworkSprite(hue),
    });
  }

  function burst({ x, y, hue, sprite }) {
    const count = Math.min(Math.round(rnd(40, 56)), MAX_FIREWORK_PARTICLES - parts.length);
    const k = Math.max(.75, H / 1080);
    if (count < 12) return;
    if (waves.length < 3) waves.push({ x, y, hue, r: 4, life: 19 });
    const ring = Math.random() < .45;
    for (let i = 0; i < count; i++) {
      const angle = i / count * Math.PI * 2 + rnd(-.06, .06);
      const speed = rnd(ring ? 3.2 : 1.2, 4.8) * k;
      const life = rnd(43, 69);
      parts.push({
        x, y, sprite, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        size: rnd(5, 9) * k, life, max: life,
      });
    }
  }

  function stopFireworks() {
    fxActive = false;
    rockets = [];
    parts = [];
    waves = [];
    fctx.globalAlpha = 1;
    fctx.globalCompositeOperation = "source-over";
    fctx.clearRect(0, 0, W, H);
    fxC.style.display = "none";
  }

  function startFireworks(seconds) {
    if (!cfg.festive || !cfg.fireworks || document.hidden) return;
    fxC.style.display = "block";
    fxActive = true;
    fxUntil = performance.now() + Math.max(1, Math.min(30, seconds)) * 1000;
    nextLaunch = 0;
    ensureLoop();
  }

  function fxStep(t, dt) {
    fctx.clearRect(0, 0, W, H);
    if (t < fxUntil && t >= nextLaunch && rockets.length < MAX_ROCKETS) {
      launch();
      nextLaunch = t + (fxUntil - t < 2800 ? rnd(380, 520) : rnd(640, 920));
    }

    fctx.globalCompositeOperation = "lighter";
    for (let i = rockets.length - 1; i >= 0; i--) {
      const rocket = rockets[i];
      rocket.x += rocket.vx * dt;
      rocket.y += rocket.vy * dt;
      rocket.vy += rocket.g * dt;
      fctx.globalAlpha = .8;
      fctx.drawImage(rocket.sprite, rocket.x - 5, rocket.y - 5, 10, 10);
      fctx.globalAlpha = .28;
      fctx.drawImage(rocket.sprite, rocket.x - 3, rocket.y - rocket.vy * 1.5, 6, 9);
      if (rocket.vy >= -.8) {
        burst(rocket);
        rockets.splice(i, 1);
      }
    }

    for (let i = waves.length - 1; i >= 0; i--) {
      const wave = waves[i];
      wave.life -= dt;
      if (wave.life <= 0) { waves.splice(i, 1); continue; }
      wave.r += 3.6 * dt;
      fctx.globalAlpha = wave.life / 19 * .28;
      fctx.strokeStyle = `hsl(${wave.hue} 100% 78%)`;
      fctx.lineWidth = 1.5;
      fctx.beginPath();
      fctx.arc(wave.x, wave.y, wave.r, 0, Math.PI * 2);
      fctx.stroke();
    }

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= .984;
      p.vy = p.vy * .984 + .055 * dt;
      fctx.globalAlpha = p.life / p.max;
      const size = p.size * (.65 + fctx.globalAlpha * .35);
      fctx.drawImage(p.sprite, p.x - size / 2, p.y - size / 2, size, size);
    }
    fctx.globalAlpha = 1;
    fctx.globalCompositeOperation = "source-over";
    if (t >= fxUntil && !rockets.length && !parts.length && !waves.length) stopFireworks();
  }

  /* ---------- Основной цикл: 30 кадров/с и полная пауза вне видимого слоя ---------- */

  /* ---------- Сезонная атмосфера ---------- */
  const seasonForDate = (date = new Date()) => {
    const month = date.getMonth();
    if (month === 2 || month === 3 || month === 4) return "spring";
    if (month === 5 || month === 6 || month === 7) return "summer";
    if (month === 8 || month === 9 || month === 10) return "autumn";
    return "winter";
  };
  let season = seasonForDate(), seasonalParticles = [];
  function seedSeasonParticles() {
    const count = Math.min(42, Math.max(18, Math.round(W * H / 90000)));
    seasonalParticles = Array.from({ length: count }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      size: season === "summer" ? rnd(1.2, 2.8) : rnd(2.2, 5),
      speed: season === "summer" ? rnd(.12, .38) : rnd(.35, .9),
      drift: rnd(.25, .9), phase: Math.random() * Math.PI * 2,
      rotation: Math.random() * Math.PI * 2, spin: rnd(-.025, .025),
      alpha: rnd(.28, .72), hue: rnd(0, 1)
    }));
  }
  function drawSeason(dt, t) {
    const current = seasonForDate();
    if (current !== season) { season = current; seedSeasonParticles(); }
    if (season === "winter") return;
    const palette = season === "spring" ? ["#ffd1e1", "#f7b8d0", "#fff0f5"]
      : season === "summer" ? ["#b8ff9b", "#e7ff9a", "#fff2a6"]
      : season === "autumn" ? ["#d87936", "#e9a34b", "#a94f2b", "#efc36a"]
      : ["#eaf5ff", "#c8e5ff", "#ffffff"];
    for (const p of seasonalParticles) {
      p.y += p.speed * dt;
      p.x += Math.sin(t * .00035 + p.phase) * p.drift * dt;
      p.rotation += p.spin * dt;
      if (p.y > H + 12) { p.y = -12; p.x = Math.random() * W; }
      if (p.x < -12) p.x = W + 12; else if (p.x > W + 12) p.x = -12;
      const color = palette[Math.floor(p.hue * palette.length)];
      const pulse = season === "summer" ? .55 + .45 * Math.sin(t * .002 + p.phase) : 1;
      fctx.globalAlpha = p.alpha * pulse;
      fctx.fillStyle = color;
      if (season === "summer") {
        fctx.shadowBlur = 10; fctx.shadowColor = color;
        fctx.beginPath(); fctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); fctx.fill();
        fctx.shadowBlur = 0;
      } else if (season === "autumn") {
        fctx.save(); fctx.translate(p.x, p.y); fctx.rotate(p.rotation);
        fctx.beginPath(); fctx.ellipse(0, 0, p.size * 1.5, p.size * .72, 0, 0, Math.PI * 2); fctx.fill();
        fctx.restore();
      } else if (season === "spring") {
        fctx.save(); fctx.translate(p.x, p.y); fctx.rotate(p.rotation);
        fctx.beginPath(); fctx.ellipse(0, 0, p.size * .72, p.size * 1.45, 0, 0, Math.PI * 2); fctx.fill();
        fctx.restore();
      } else {
        fctx.beginPath(); fctx.arc(p.x, p.y, p.size * .55, 0, Math.PI * 2); fctx.fill();
      }
    }
    fctx.globalAlpha = 1;
  }
  seedSeasonParticles();

  const snowVisible = () => cfg.snowDesktop && windowEdges.size > 0;
  const running = () => !document.hidden && cfg.festive && (snowVisible() || fxActive || season !== "winter");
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
    if (snowVisible()) {
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.x += (0.18 + Math.sin(t * .00065 + f.phase) * .46) * f.depth * dt;
        if (f.y > H + 14) { f.y = -14; f.x = Math.random() * W; }
        if (f.x > W + 14) f.x = -14; else if (f.x < -14) f.x = W + 14;
        sctx.globalAlpha = f.opacity;
        sctx.drawImage(f.sprite, f.x, f.y, f.size, f.size);
      }
      sctx.globalAlpha = 1;
    }
    if (snowVisible()) {
      drawWindowSnow(dt, t);
      drawSledActivities(t);
      drawSnowfalls(dt);
    }
    if (fxActive) fxStep(t, dt);
    drawSeason(dt, t);
    if (running()) frameTimer = window.setTimeout(() => frame(performance.now()), 33);
    else clearStage();
  }

  window.addEventListener("resize", () => { resize(); ensureLoop(); });
  function syncStageLoop() {
    if (running()) ensureLoop();
    else {
      window.clearTimeout(frameTimer);
      frameTimer = 0;
      clearStage();
    }
  }
  function applyStageSettings(settings) {
    if (!settings || typeof settings !== "object") return;
    const wasSnowing = cfg.festive && cfg.snowDesktop;
    const oldDensity = cfg.density;
    cfg = settings;
    const snowing = cfg.festive && cfg.snowDesktop;
    if (oldDensity !== cfg.density || wasSnowing !== snowing) resize();
    if (!snowing) {
      windowEdges.clear();
      snowWindows.clear();
      snowfalls.length = 0;
      sledActivities.clear();
    } else if (!wasSnowing) updateWindowEdges(latestWindowBounds, false);
    if (fxActive && (!cfg.festive || !cfg.fireworks)) stopFireworks();
    syncStageLoop();
  }
  window.addEventListener("storage", (event) => {
    if (event.key === "aero.festive" || event.key === null) applyStageSettings(read());
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (fxActive) stopFireworks();
      window.clearTimeout(frameTimer); frameTimer = 0; clearStage();
    } else ensureLoop();
  });
  if (typeof listen === "function") {
    listen("aero-festive", (e) => {
      if (e.payload?.type === "fireworks") startFireworks(Number(e.payload.seconds) || 25);
      if (e.payload?.type === "settings") applyStageSettings(e.payload.settings);
    }).catch(() => {});
    listen("aero-window-bounds", (e) => {
      latestWindowBounds = e.payload;
      if (cfg.festive && cfg.snowDesktop) updateWindowEdges(latestWindowBounds);
      syncStageLoop();
    }).catch(() => {});
    listen("aero-clear-window-snow", () => {
      for (const snow of snowWindows.values()) {
        snow.progress = 0;
        snow.activityTriggered = false;
      }
      sledActivities.clear();
      snowfalls.length = 0;
    }).catch(() => {});
  }
  resize(); ensureLoop();
})();
