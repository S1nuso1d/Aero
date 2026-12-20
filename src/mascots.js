(() => {
  "use strict";
  const KEY = "aero.mascot";
  const D = "#20222c";
  const eyes = (c, rx, ry, fill, y = 17.5, dx = 6.5) =>
    `<g class="m-eyes" fill="${fill}"><ellipse class="eye" cx="${20 - dx}" cy="${y}" rx="${rx}" ry="${ry}"/><ellipse class="eye" cx="${20 + dx}" cy="${y}" rx="${rx}" ry="${ry}"/></g>`;
  const mouth = `<path d="M20 22.8V24.4M20 24.4Q18.4 26 16.8 25M20 24.4Q21.6 26 23.2 25" fill="none" stroke="${D}" stroke-width="1" stroke-linecap="round"/>`;
  const cheeks = `<ellipse cx="8.4" cy="23" rx="2.3" ry="1.1" fill="#f4a8b7" opacity=".55"/><ellipse cx="31.6" cy="23" rx="2.3" ry="1.1" fill="#f4a8b7" opacity=".55"/>`;
  const ears = (r, fill, inner) =>
    [9, 31].map((x, i) => `<g class="m-ear${i ? " r" : ""}"><circle cx="${x}" cy="9" r="${r}" fill="${fill}"/>${inner ? `<circle cx="${x}" cy="9.4" r="${r * 0.5}" fill="${inner}"/>` : ""}</g>`).join("");

  const MASCOTS = {
    panda: {
      name: "Панда",
      svg: ears(7, "#171923") +
        `<ellipse cx="20" cy="19" rx="15" ry="13.5" fill="#f5f5f7"/>` +
        `<ellipse cx="13.8" cy="17.5" rx="4.3" ry="5.6" fill="#20222c" transform="rotate(22 13.8 17.5)"/>` +
        `<ellipse cx="26.2" cy="17.5" rx="4.3" ry="5.6" fill="#20222c" transform="rotate(-22 26.2 17.5)"/>` +
        `<g class="m-eyes" fill="#fff"><ellipse class="eye" cx="14.8" cy="17.5" rx="1.45" ry="2.15"/><ellipse class="eye" cx="25.2" cy="17.5" rx="1.45" ry="2.15"/></g>` +
        `<path d="M18 22.2Q20 20.8 22 22.2Q20 25 18 22.2Z" fill="#242630"/>` + mouth.replace("M20 22.8V24.4", "M20 24.2V24.4") + cheeks,
    },
    polar: {
      name: "Белый медведь",
      svg: ears(6, "#eef3f9", "#f2b6c3") +
        `<ellipse cx="20" cy="19" rx="15" ry="13.5" fill="#f3f7fb" stroke="#d3deea" stroke-width=".6"/>` +
        `<ellipse cx="20" cy="23.4" rx="6.8" ry="4.7" fill="#e1eaf4"/>` + eyes(0, 1.5, 1.8, "#1e2230", 17, 7.2) +
        `<ellipse cx="20" cy="21.3" rx="2.4" ry="1.6" fill="#1e2230"/>` + mouth + cheeks,
    },
    brown: {
      name: "Бурый медведь",
      svg: ears(6, "#8b5a3b", "#c69a74") +
        `<ellipse cx="20" cy="19" rx="15" ry="13.5" fill="#8b5a3b"/>` +
        `<ellipse cx="20" cy="23.4" rx="6.8" ry="4.7" fill="#d9b48f"/>` + eyes(0, 1.5, 1.8, "#1c1410", 17, 7.2) +
        `<ellipse cx="20" cy="21.3" rx="2.4" ry="1.6" fill="#2b1c16"/>` + mouth.replace(new RegExp(D, "g"), "#2b1c16"),
    },
    snowman: {
      name: "Снеговик",
      svg: `<g class="m-ear"><ellipse cx="20" cy="5" rx="11" ry="2.3" fill="#1c1e26"/><rect x="12.5" y="-3.5" width="15" height="9" rx="2" fill="#23252e"/><rect x="12.5" y="1.2" width="15" height="2.4" fill="#d8344a"/></g>` +
        `<circle cx="20" cy="18.5" r="13.5" fill="#fbfdff" stroke="#cfdcec" stroke-width=".7"/>` + eyes(0, 1.5, 1.7, "#20232c", 16, 5.8) +
        `<path d="M20 19.4L29.5 21.4L20 23.4Z" fill="#ff8a2a"/>` +
        [[14, 25.6], [16.7, 27], [20, 27.6], [23.3, 27], [26, 25.6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".75" fill="#20232c"/>`).join("") +
        `<path d="M7.6 28.6Q20 33.4 32.4 28.6L32 31.6Q20 36 8 31.6Z" fill="#d8344a"/>`,
    },
    reindeer: {
      name: "Олень",
      svg: `<g class="m-ear" stroke="#7a5232" stroke-width="2" stroke-linecap="round" fill="none"><path d="M13 8Q9 3 8 -2M10.4 4.6Q6.8 4.4 5 1.8"/></g>` +
        `<g class="m-ear r" stroke="#7a5232" stroke-width="2" stroke-linecap="round" fill="none"><path d="M27 8Q31 3 32 -2M29.6 4.6Q33.2 4.4 35 1.8"/></g>` +
        `<g class="m-ear"><ellipse cx="7.5" cy="13" rx="5" ry="3" transform="rotate(-30 7.5 13)" fill="#a9744a"/><ellipse cx="8" cy="13" rx="2.8" ry="1.5" transform="rotate(-30 8 13)" fill="#e9b9a0"/></g>` +
        `<g class="m-ear r"><ellipse cx="32.5" cy="13" rx="5" ry="3" transform="rotate(30 32.5 13)" fill="#a9744a"/><ellipse cx="32" cy="13" rx="2.8" ry="1.5" transform="rotate(30 32 13)" fill="#e9b9a0"/></g>` +
        `<ellipse cx="20" cy="19" rx="14.5" ry="13.5" fill="#b27c50"/><ellipse cx="20" cy="24" rx="7.4" ry="4.8" fill="#dfc3a0"/>` +
        eyes(0, 1.5, 1.8, "#1c1410", 16.5, 6.8) +
        `<circle cx="20" cy="23" r="3" fill="#e8303f"/><circle cx="19" cy="22" r=".9" fill="#ff9aa2"/>` + cheeks,
    },
  };
  const NO_HAT = new Set(["snowman", "reindeer"]);
  const HAT = `<g class="m-hat"><path d="M9.5 10.5C10 3 20 -1 28 3C31 4.5 33 6.5 33.5 9.5C26 6.5 17 7 9.5 10.5Z" fill="#e23b4a"/><path d="M6.5 10.6Q20 6 33.5 10.6Q34.4 14 31 14Q20 10.8 9 14Q5.6 14 6.5 10.6Z" fill="#f7f7fa"/><circle cx="34" cy="7.2" r="3" fill="#f7f7fa"/></g>`;
  const ZZZ = `<g class="m-zzz"><text x="30" y="8" font-size="7" font-weight="700" fill="#9ec5ff">z</text><text x="34" y="3" font-size="5" font-weight="700" fill="#9ec5ff">z</text></g>`;
  const wrap = (id, hat) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 34" overflow="visible" role="img" aria-label="${MASCOTS[id].name}" focusable="false"><g class="m-body">${MASCOTS[id].svg}${hat && !NO_HAT.has(id) ? HAT : ""}</g>${ZZZ}</svg>`;

  let current = "panda";
  try { current = localStorage.getItem(KEY) || "panda"; } catch {}
  if (!Object.hasOwn(MASCOTS, current)) current = "panda";
  const el = () => document.getElementById("panda");

  function render() {
    const node = el();
    const headerMascot = document.getElementById("topbar-mascot");
    if (node) {
      node.dataset.ready = "true";
      node.dataset.mascot = current;
      node.innerHTML = wrap(current, true);
    }
    if (headerMascot) {
      headerMascot.dataset.mascot = current;
      headerMascot.setAttribute("aria-label", MASCOTS[current].name);
      headerMascot.innerHTML = wrap(current, true);
      headerMascot.classList.toggle("festive", Boolean(node?.classList.contains("festive")));
    }
  }
  function set(id) {
    if (!Object.hasOwn(MASCOTS, id)) return;
    current = id;
    try { localStorage.setItem(KEY, id); } catch {}
    render();
    publishStageMascot();
    react("hello", 900);
  }
  function react(name, ms) {
    const nodes = [el(), document.getElementById("topbar-mascot")].filter(Boolean);
    for (const node of nodes) {
      node.classList.remove("act-" + name);
      void node.offsetWidth;
      node.classList.add("act-" + name);
      window.setTimeout(() => node.classList.remove("act-" + name), ms);
    }
  }

  /* ---------- Живой маскот: активность, сон и реакции ---------- */
  function life() {
    const node = el();
    const island = document.getElementById("island");
    if (!node || !island) return;
    const header = document.getElementById("topbar-mascot");
    const syncHeaderState = () => {
      for (const name of ["blink", "festive", "sleeping", "dancing"]) {
        header?.classList.toggle(name, node.classList.contains(name));
      }
    };

    const idleMoves = ["wiggle", "look-l", "look-r", "tilt", "hop"];
    const IDLE_MOVE_MIN = 24000;
    const IDLE_MOVE_MAX = 42000;
    const SLEEP_AFTER = 180000;
    const NIGHT_SLEEP_AFTER = 90000;
    let idleTimer = 0, sleepTimer = 0, wakeTimer = 0;
    let externallyPaused = false, mediaPlaying = false;
    let lastActivity = Date.now(), lastPointerMove = 0;
    let sleeping = false, lastTrack = "";

    const isPaused = () => externallyPaused || document.hidden;
    const clearTimers = () => {
      window.clearTimeout(idleTimer);
      window.clearTimeout(sleepTimer);
      window.clearTimeout(wakeTimer);
      idleTimer = sleepTimer = wakeTimer = 0;
    };
    const setSleeping = (value) => {
      if (sleeping === value) return;
      sleeping = value;
      node.classList.toggle("sleeping", value);
      if (value) {
        node.classList.remove("dancing");
      } else {
        react("hello", 1100);
      }
      syncHeaderState();
    };
    const nightHours = () => {
      const hour = new Date().getHours();
      return hour >= 23 || hour < 6;
    };
    const planIdle = () => {
      window.clearTimeout(idleTimer);
      if (isPaused() || sleeping || mediaPlaying) return;
      const wait = IDLE_MOVE_MIN + Math.random() * (IDLE_MOVE_MAX - IDLE_MOVE_MIN);
      idleTimer = window.setTimeout(() => {
        if (isPaused() || sleeping || mediaPlaying) return;
        const quietFor = Date.now() - lastActivity;
        if (quietFor < SLEEP_AFTER) react(idleMoves[Math.floor(Math.random() * idleMoves.length)], 1350);
        planIdle();
      }, wait);
    };
    const planSleep = () => {
      window.clearTimeout(sleepTimer);
      if (isPaused() || mediaPlaying || sleeping) return;
      const threshold = nightHours() ? NIGHT_SLEEP_AFTER : SLEEP_AFTER;
      const remaining = Math.max(1000, threshold - (Date.now() - lastActivity));
      sleepTimer = window.setTimeout(() => {
        if (!isPaused() && !mediaPlaying && Date.now() - lastActivity >= threshold) setSleeping(true);
        else planSleep();
      }, remaining);
    };
    const schedule = () => {
      if (isPaused()) { clearTimers(); return; }
      planIdle();
      planSleep();
    };
    const wake = (kind = "activity") => {
      lastActivity = Date.now();
      if (sleeping) setSleeping(false);
      if (kind === "click") react("poke", 650);
      else if (kind === "hover") react("hello", 850);
      schedule();
    };
    const syncPause = () => {
      if (isPaused()) {
        clearTimers();
        node.classList.remove("blink");
      } else {
        if (sleeping && mediaPlaying) setSleeping(false);
        schedule();
      }
      syncHeaderState();
    };
    const onActivity = () => wake("activity");
    document.addEventListener("pointerdown", onActivity, { passive: true });
    document.addEventListener("keydown", onActivity);
    document.addEventListener("wheel", onActivity, { passive: true });
    document.addEventListener("touchstart", onActivity, { passive: true });
    document.addEventListener("pointermove", () => {
      const now = Date.now();
      if (now - lastPointerMove < 1200) return;
      lastPointerMove = now;
      wake("activity");
    }, { passive: true });

    window.addEventListener("aero-effects-paused", (event) => {
      externallyPaused = Boolean(event.detail);
      syncPause();
    });
    document.addEventListener("visibilitychange", syncPause);
    window.addEventListener("aero-media-state", (event) => {
      const detail = event.detail || {};
      const wasPlaying = mediaPlaying;
      mediaPlaying = Boolean(detail.available && detail.playing);
      const track = String(detail.track || "");
      if (mediaPlaying) {
        lastActivity = Date.now();
        setSleeping(false);
        node.classList.add("dancing");
        if (!wasPlaying || (track && track !== lastTrack)) react("hop", 1000);
        window.clearTimeout(wakeTimer);
        wakeTimer = window.setTimeout(() => node.classList.remove("dancing"), 4200);
      } else {
        node.classList.remove("dancing");
        window.clearTimeout(wakeTimer);
      }
      lastTrack = track;
      syncHeaderState();
      schedule();
    });
    window.addEventListener("aero-notification", (event) => {
      if (isPaused()) return;
      const detail = event.detail || {};
      wake("activity");
      react(detail.important ? "hop" : "hello", detail.important ? 1400 : 1000);
    });

    const stateObserver = new MutationObserver(syncHeaderState);
    stateObserver.observe(node, { attributes: true, attributeFilter: ["class"] });
    syncHeaderState();
    schedule();

    island.addEventListener("pointerenter", () => {
      if (!isPaused()) wake("hover");
    });
    node.addEventListener("click", () => {
      if (!isPaused()) wake("click");
    });
  }

  window.AeroMascots = {
    list: () => Object.entries(MASCOTS).map(([id, m]) => ({ id, name: m.name })),
    get: () => current,
    set,
    react,
    preview: (id) => wrap(id, false),
  };
  // The desktop stage is a separate Tauri webview with its own storage context.
  // Send the selected mascot artwork explicitly instead of relying on localStorage sharing.
  const tauriEvents = window.__TAURI__?.event;
  const publishStageMascot = () => {
    try {
      const result = tauriEvents?.emit?.("aero-mascot-changed", { id: current, svg: wrap(current, false) });
      result?.catch?.(() => {});
    } catch {}
  };
  if (document.getElementById("island") && tauriEvents?.listen) {
    tauriEvents.listen("aero-stage-ready", publishStageMascot)
      .then(publishStageMascot, publishStageMascot);
  }
  render();
  life();
})();
