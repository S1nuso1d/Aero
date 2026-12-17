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
  const sledActivities = new Map();
  const SLED_SNOW_THRESHOLD = 26;
  const SLED_RIDE_DURATION = 5200;
  const mascotSprites = new Map();
  let stageMascotId = null;

  function setStageMascot(id, svg) {
    if (!id || !svg) return;
    const image = new Image();
    image.onload = () => mascotSprites.set(id, image);
    image.onerror = () => mascotSprites.delete(id);
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    mascotSprites.set(id, image);
    stageMascotId = id;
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
  // One normalized snow-cap silhouette shared by every window, regardless of size.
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
    sledActivities.delete(windowId);
  }

  function mascotSprite() {
    const id = stageMascotId || (window.AeroMascots && window.AeroMascots.get && window.AeroMascots.get()) || 'panda';
    if (mascotSprites.has(id)) return mascotSprites.get(id);
    const svg = window.AeroMascots && window.AeroMascots.preview && window.AeroMascots.preview(id);
    if (!svg) return null;
    const image = new Image();
    image.onload = () => mascotSprites.set(id, image);
    image.onerror = () => mascotSprites.delete(id);
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    mascotSprites.set(id, image);
    return image;
  }
  function startSledRide(edgeKey, edge) {
    if (sledActivities.has(edge.windowId)) return;
    sledActivities.set(edge.windowId, {
      edgeKey,
      startedAt: performance.now(),
      seed: edge.seed || 0
    });
  }

  function drawSledActivities(now) {
    for (const [windowId, ride] of sledActivities) {
      const edge = windowEdges.get(ride.edgeKey);
      if (!edge || !edge.profile?.length) {
        sledActivities.delete(windowId);
        continue;
      }
      const elapsed = now - ride.startedAt;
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
      const mascot = mascotSprite();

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

      if (mascot?.complete && mascot.naturalWidth) {
        sctx.drawImage(mascot, -14, -38, 28, 27);
      }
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

  function drawWindowSnow(dt) {
    for (const edge of windowEdges.values()) {
      const width = edge.right - edge.left;
      if (width <= 0 || edge.top < -60 || edge.top > H + 4) continue;
      const profile = edge.profile;
      const pauseUntil = windowPauseUntil.get(edge.windowId) || 0;
      if (performance.now() >= pauseUntil) edge.progress = Math.min(1, (edge.progress || 0) + dt * 0.0025);

      const cornerClearance = Math.min(48, Math.max(30, width * 0.075));
      const edgeFade = Math.min(28, Math.max(18, width * 0.045));
      const smoothStep = (value) => {
        const t = Math.max(0, Math.min(1, value));
        return t * t * (3 - 2 * t);
      };
      const edgeWeight = (x) => smoothStep((Math.min(x, width - x) - cornerClearance) / edgeFade);
      const step = width / Math.max(1, profile.length - 1);

      // Reveal the same authored contour gradually instead of growing a random strip.
      for (let i = 0; i < profile.length; i++) {
        const templateIndex = Math.round(i / Math.max(1, profile.length - 1) * (SNOW_CAP_PROFILE.length - 1));
        const x = i * step;
        profile[i] = SNOW_CAP_PROFILE[templateIndex] * 44 * (edge.progress || 0) * edgeWeight(x);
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
      const maxHeight = Math.max(0, ...profile);
      if (maxHeight < 0.35) continue;
      if (maxHeight >= SLED_SNOW_THRESHOLD && !edge.activityTriggered) {
        edge.activityTriggered = true;
        startSledRide(edge.key, edge);
      }

      let first = 0, last = profile.length - 1;
      while (first < profile.length && heightAt(first) < 0.35) first++;
      while (last > first && heightAt(last) < 0.35) last--;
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
      sctx.shadowColor = "rgba(216,235,255,.34)";
      sctx.shadowBlur = 8;
      sctx.fill();
      sctx.shadowBlur = 0;

      // Layer 3: translucent icy underside.
      traceSnow(.48, .7);
      const underside = sctx.createLinearGradient(0, edge.top - maxHeight * .48, 0, edge.top + 2);
      underside.addColorStop(0, "rgba(255,255,255,.06)");
      underside.addColorStop(.65, "rgba(220,237,252,.2)");
      underside.addColorStop(1, "rgba(160,190,220,.28)");
      sctx.fillStyle = underside;
      sctx.fill();

      // Layer 4: ridge highlight, restricted to the actual snow contour.
      sctx.beginPath();
      for (let i = first; i <= last; i++) {
        const x = edge.left + i * step;
        const y = edge.top - heightAt(i);
        if (i === first) sctx.moveTo(x, y);
        else sctx.lineTo(x, y);
      }
      sctx.strokeStyle = "rgba(255,255,255,.96)";
      sctx.lineWidth = 1.25;
      sctx.lineCap = "round";
      sctx.lineJoin = "round";
      sctx.stroke();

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
          key,
          windowId: rect.id,
          left, right, top: rect.top,
          profile,
          progress: previous?.progress || 0,
          activityTriggered: previous?.activityTriggered || false,
          seed: Number(rect.id.slice(-4)) + index * 17 || 0
        });
      });
    }
    windowEdges.clear();
    for (const [id, edge] of next) windowEdges.set(id, edge);
  }

  /* ---------- Салют ---------- */
  let fxActive = false, fxUntil = 0, nextLaunch = 0, rockets = [], parts = [], waves = [];
  const HUES = [0, 28, 48, 140, 190, 215, 285, 325];
  const rnd = (a, b) => a + Math.random() * (b - a);
  function launch() {
    const k = Math.max(0.7, H / 1080), g = 0.105 * k, rise = H * rnd(0.38, 0.72);
    rockets.push({
      x: rnd(0.1, 0.9) * W, y: H + 4, vx: rnd(-0.55, 0.55) * k,
      vy: -Math.sqrt(2 * g * rise), g, hue: HUES[Math.floor(Math.random() * HUES.length)],
      trail: [], sparkle: 0
    });
  }
  function burst(x, y, hue) {
    const k = Math.max(0.7, H / 1080);
    const kind = Math.floor(Math.random() * 5);
    const n = Math.round(rnd(105, 165));
    const base = rnd(3.5, 5.9) * k;
    const lifeBase = rnd(68, 105);
    waves.push({ x, y, r: 3, life: 22, max: 22, hue });
    for (let i = 0; i < n && parts.length < 1050; i++) {
      const angle = (i / n) * Math.PI * 2 + rnd(-0.035, 0.035);
      let speed = base * (kind === 0 || kind === 3 ? 0.92 + Math.random() * 0.12 : Math.sqrt(Math.random()));
      if (kind === 1 && i % 2) speed *= 0.52;
      if (kind === 2) speed *= 0.68 + Math.random() * 0.42;
      const life = lifeBase * (kind === 4 ? rnd(0.8, 1.35) : rnd(0.72, 1.12));
      const gravity = kind === 4 ? 0.105 * k : 0.045 * k;
      parts.push({
        x, y, px: x, py: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity, drag: kind === 4 ? 0.991 : 0.982,
        life, max: life, hue: hue + rnd(-18, 18),
        size: rnd(1.25, 2.45) * Math.max(k, 0.8),
        twinkle: Math.random() < 0.38,
        kind
      });
    }
    // A compact secondary sparkle layer gives each burst a bright, crisp center.
    for (let i = 0; i < 24 && parts.length < 1100; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = rnd(0.8, 2.1) * k;
      const life = rnd(22, 42);
      parts.push({
        x, y, px: x, py: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        gravity: 0.06 * k, drag: 0.96, life, max: life,
        hue: hue + rnd(-8, 8), size: rnd(1.8, 3.1) * Math.max(k, 0.8),
        twinkle: true, kind: 5
      });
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
    fctx.fillStyle = "rgba(0,0,0,.2)";
    fctx.fillRect(0, 0, W, H);
    fctx.globalCompositeOperation = "lighter";
    if (t < fxUntil && t >= nextLaunch) {
      const left = fxUntil - t;
      if (left < 2600 && !fxStep.finale) {
        fxStep.finale = true;
        for (let i = 0; i < 9; i++) setTimeout(() => launch(), i * 105);
      }
      launch();
      nextLaunch = t + (left < 4200 ? rnd(125, 245) : rnd(300, 720));
    }

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      const oldX = r.x, oldY = r.y;
      r.x += r.vx * dt; r.y += r.vy * dt; r.vy += r.g * dt;
      r.trail.push({ x: oldX, y: oldY });
      if (r.trail.length > 9) r.trail.shift();
      if (r.trail.length > 1) {
        fctx.beginPath();
        fctx.moveTo(r.trail[0].x, r.trail[0].y);
        for (const point of r.trail) fctx.lineTo(point.x, point.y);
        fctx.strokeStyle = `hsla(${r.hue},100%,78%,.62)`;
        fctx.lineWidth = 2.2; fctx.stroke();
      }
      fctx.fillStyle = `hsla(${r.hue},100%,88%,.95)`;
      fctx.shadowBlur = 12; fctx.shadowColor = `hsl(${r.hue} 100% 65%)`;
      fctx.beginPath(); fctx.arc(r.x, r.y, 2.1, 0, 6.283); fctx.fill();
      fctx.shadowBlur = 0;
      r.sparkle++;
      if (r.sparkle % 4 === 0 && parts.length < 1100) {
        const life = rnd(12, 22);
        parts.push({ x:r.x, y:r.y, px:r.x, py:r.y, vx:rnd(-.7,.7), vy:rnd(.1,1.1), gravity:.035, drag:.94, life, max:life, hue:r.hue, size:1.2, twinkle:true, kind:5 });
      }
      if (r.vy >= -0.65) { burst(r.x, r.y, r.hue); rockets.splice(i, 1); }
    }

    for (let i = waves.length - 1; i >= 0; i--) {
      const wave = waves[i];
      wave.r += 3.8 * dt;
      wave.life -= dt;
      fctx.beginPath(); fctx.arc(wave.x, wave.y, wave.r, 0, Math.PI * 2);
      fctx.strokeStyle = `hsla(${wave.hue},100%,78%,${Math.max(0,wave.life/wave.max)*.45})`;
      fctx.lineWidth = 2.2; fctx.stroke();
      if (wave.life <= 0) waves.splice(i, 1);
    }

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.px = p.x; p.py = p.y;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.gravity * dt;
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      const alpha = Math.max(0, p.life / p.max);
      const light = 58 + 30 * alpha;
      if (!p.twinkle || Math.random() > .24) {
        fctx.beginPath(); fctx.moveTo(p.px, p.py); fctx.lineTo(p.x, p.y);
        fctx.strokeStyle = `hsla(${p.hue},100%,${light}%,${alpha*.82})`;
        fctx.lineWidth = p.size; fctx.lineCap = "round"; fctx.stroke();
      }
      fctx.fillStyle = `hsla(${p.hue},100%,${Math.min(96,light+8)}%,${alpha})`;
      fctx.shadowBlur = p.kind === 5 ? 7 : 4;
      fctx.shadowColor = `hsl(${p.hue} 100% 65%)`;
      fctx.beginPath(); fctx.arc(p.x, p.y, p.size, 0, 6.283); fctx.fill();
      fctx.shadowBlur = 0;
    }
    if (t >= fxUntil && !rockets.length && !parts.length && !waves.length) {
      fxActive = false; fxStep.finale = false;
      fctx.globalCompositeOperation = "source-over"; fctx.clearRect(0, 0, W, H); fxC.style.display = "none";
    }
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

  const running = () => !document.hidden && cfg.festive && (cfg.snowDesktop || fxActive || true);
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
      drawSledActivities(t);
      drawSnowfalls(dt);
    }
    drawSeason(dt, t);
    drawSeason(dt, t);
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
      sledActivities.clear();
    }
    if (!cfg.festive || !cfg.fireworks) {
      fxActive = false; rockets = []; parts = []; waves = []; fxC.style.display = "none";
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
    listen("aero-clear-window-snow", () => {
      for (const edge of windowEdges.values()) {
        edge.profile.fill(0);
        edge.progress = 0;
        edge.activityTriggered = false;
      }
      sledActivities.clear();
      snowfalls.length = 0;
    }).catch(() => {});
  }
  resize(); ensureLoop();
})();
