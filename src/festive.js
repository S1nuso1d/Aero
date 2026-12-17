(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const island = $("island");
  const tauri = window.__TAURI__;
  const KEY = "aero.festive";
  const DEFAULTS = { festive: true, snowDesktop: true, wallpaper: true, fireworks: true, countdown: true, density: "normal" };
  const cfg = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    for (const key of ["festive", "snowDesktop", "wallpaper", "fireworks", "countdown"]) {
      if (typeof saved[key] === "boolean") cfg[key] = saved[key];
    }
    if (["low", "normal", "high"].includes(saved.density)) cfg.density = saved.density;
  } catch {}

  let fullscreen = false, fullscreenKnown = false, paused = false, systemSuspended = false, stageOn = null;
  let demoTarget = null, firedFor = null, nyTimer = 0, lastNum = null;
  let fireworksActive = false, fireworksTimer = 0, stageRequest = 0;
  let wallpaperOn = null, wallpaperRequest = 0;
  const call = (cmd, args) => (tauri?.core?.invoke ? tauri.core.invoke(cmd, args) : Promise.resolve());
  const emit = (name, payload) => { try { tauri?.event?.emit?.(name, payload)?.catch?.(() => {}); } catch {} };

  /* ---------- Гирлянда ---------- */
  const COLORS = ["#ff5a6a", "#ffd23f", "#4fe08a", "#5aa9ff", "#ff9a3d", "#c77dff"];
  function garland(count, cls) {
    const g = document.createElement("div");
    g.className = `garland ${cls}`;
    g.setAttribute("aria-hidden", "true");
    for (let i = 0; i < count; i++) {
      const b = document.createElement("i");
      b.style.cssText = `--c:${COLORS[i % COLORS.length]};--len:${2 + Math.round(2 + 2 * Math.sin(i * 1.7))}px;--d:${((i * 0.37) % 2.4).toFixed(2)}s`;
      g.appendChild(b);
    }
    return g;
  }
  island.prepend(garland(18, "g-full"));
  const compact = $("compact-island");
  compact?.prepend(garland(9, "g-compact"));

  /* ---------- Элементы отсчёта ---------- */
  const final = document.createElement("div");
  final.className = "ny-final";
  final.innerHTML = '<b class="ny-num">10</b><span class="ny-label">До Нового года</span>';
  compact?.appendChild(final);
  const chip = document.createElement("span");
  chip.className = "ny-chip";
  chip.hidden = true;
  document.querySelector(".topbar-heading")?.appendChild(chip);

  /* ---------- Отсчёт и салют ---------- */
  function nyState(now) {
    if (demoTarget) return { left: demoTarget - now, target: demoTarget, demo: true, win: 8000 };
    const y = new Date(now).getFullYear();
    const jan1 = new Date(y, 0, 1).getTime();
    const target = now - jan1 < 60000 ? jan1 : new Date(y + 1, 0, 1).getTime();
    return { left: target - now, target, demo: false, win: 60000 };
  }
  function fmtLeft(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d} д ${h} ч`;
    if (h > 0) return `${h} ч ${String(m).padStart(2, "0")} мин`;
    return `${m}:${String(s % 60).padStart(2, "0")}`;
  }
  function fireFireworks(seconds) {
    if (!cfg.festive || !cfg.fireworks || effectsPaused()) return;
    fireworksActive = true;
    syncStage();
    window.setTimeout(() => emit("aero-festive", { type: "fireworks", seconds }), 450);
    window.clearTimeout(fireworksTimer);
    fireworksTimer = window.setTimeout(() => {
      fireworksActive = false;
      syncStage();
    }, (Math.max(1, Number(seconds) || 25) + 8) * 1000);
  }
  function renderNY() {
    const s = nyState(Date.now());
    const celebrating = s.left <= 0 && s.left > -s.win;
    if (demoTarget && s.left <= -s.win) demoTarget = null;
    if (cfg.festive && celebrating && firedFor !== s.target) { firedFor = s.target; fireFireworks(s.demo ? 8 : 30); window.AeroMascots.react("dance", s.demo ? 8000 : 12000); emit("aero-new-year", { year: new Date(s.target).getFullYear(), demo: s.demo }); }

    const show = cfg.festive && cfg.countdown;
    chip.hidden = !show;
    chip.textContent = celebrating ? "С Новым годом!" : `До Нового года · ${fmtLeft(s.left)}`;

    const live = show && ((s.left > 0 && s.left <= 60000) || celebrating);
    island.classList.toggle("ny-live", live);
    island.classList.toggle("ny-celebrating", cfg.festive && celebrating);
    island.classList.toggle("ny-celebrating", show && celebrating);
    final.classList.toggle("party", celebrating);
    const num = final.querySelector(".ny-num");
    const label = final.querySelector(".ny-label");
    if (live) {
      label.textContent = celebrating ? "С Новым годом!" : "До Нового года";
      const n = Math.ceil(s.left / 1000);
      if (!celebrating && n !== lastNum) {
        lastNum = n;
        num.textContent = String(n);
        num.classList.remove("pop");
        void num.offsetWidth;
        num.classList.add("pop");
      }
    }
  }
  function nyLoop() {
    window.clearTimeout(nyTimer);
    renderNY();
    const near = Math.abs(nyState(Date.now()).left) <= 3600000;
    nyTimer = window.setTimeout(nyLoop, near ? 1000 - (Date.now() % 1000) + 8 : 60000 - (Date.now() % 60000) + 8);
  }

  /* ---------- Слой поверх рабочего стола (снег, салют) ---------- */
  function effectsPaused() {
    return fullscreen || paused || systemSuspended || document.hidden;
  }
  function publishPauseState() {
    const blocked = effectsPaused();
    document.documentElement.classList.toggle("aero-effects-paused", blocked);
    window.dispatchEvent(new CustomEvent("aero-effects-paused", { detail: blocked }));
    syncStage();
    syncWallpaper();
  }
  function syncStage() {
    const want = fullscreenKnown && cfg.festive && (cfg.snowDesktop || fireworksActive) && !effectsPaused();
    if (want === stageOn) return;
    const request = ++stageRequest;
    call("stage_visible", { visible: want }).then(() => {
      if (request === stageRequest) stageOn = want;
    }).catch((error) => {
      if (request === stageRequest) stageOn = null;
      console.warn("Не удалось изменить видимость праздничного слоя:", error);
    });
  }

  function syncWallpaper() {
    const want = fullscreenKnown && cfg.festive && cfg.wallpaper && !effectsPaused();
    if (want === wallpaperOn) return;
    const request = ++wallpaperRequest;
    call("wallpaper_visible", { visible: want }).then(() => {
      if (request === wallpaperRequest) wallpaperOn = want;
    }).catch((error) => {
      if (request === wallpaperRequest) wallpaperOn = null;
      console.warn("Не удалось переключить живые обои:", error);
    });
  }

  function apply() {
    island.classList.toggle("festive-on", cfg.festive);
    $("panda")?.classList.toggle("festive", cfg.festive);
    $("topbar-mascot")?.classList.toggle("festive", cfg.festive);
    if (!cfg.festive || !cfg.fireworks) {
      fireworksActive = false;
      window.clearTimeout(fireworksTimer);
    }
    publishPauseState();
    renderNY();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {}
    apply();
  }

  /* ---------- Настройки ---------- */
  function buildSettings() {
    const page = document.querySelector("#screen-settings .settings-page");
    if (!page) return;

    const row = (html, cls = "") => {
      const section = document.createElement("section");
      section.className = `surface setting-row ${cls}`;
      section.innerHTML = html;
      return section;
    };
    const sw = (key, title, desc) => row(
      `<div><b>${title}</b><small>${desc}</small></div><input type="checkbox" class="setting-switch" data-key="${key}" ${cfg[key] ? "checked" : ""}>`
    );
    const group = (title, description) => {
      const section = document.createElement("section");
      section.className = "settings-group";
      const heading = document.createElement("div");
      heading.className = "settings-group-heading";
      heading.innerHTML = `<strong>${title}</strong><span>${description}</span>`;
      const body = document.createElement("div");
      body.className = "settings-group-body";
      section.append(heading, body);
      return { section, body };
    };

    // Preserve the controls created in index.html: app.js has already attached
    // their native event handlers before this script builds the settings layout.
    const autoRow = page.querySelector("#auto")?.closest(".setting-row");
    const themeRow = page.querySelector("[data-screen='home']")?.closest(".setting-row");
    const quitRow = page.querySelector("#quit")?.closest(".setting-row");

    const mainColumn = document.createElement("div");
    mainColumn.className = "settings-column";
    const personal = group("Основное", "Поведение приложения");
    if (autoRow) personal.body.appendChild(autoRow);
    if (themeRow) personal.body.appendChild(themeRow);
    mainColumn.appendChild(personal.section);

    const exit = group("Завершение", "Управление приложением");
    if (quitRow) exit.body.appendChild(quitRow);
    mainColumn.appendChild(exit.section);

    const festiveColumn = document.createElement("div");
    festiveColumn.className = "settings-column";
    const atmosphere = group("Атмосфера Aero", "Персонаж и праздничное оформление");
    const mascot = row(
      '<div><b>Маскот</b><small>Выбери персонажа для острова</small></div><div class="mascot-picker" role="radiogroup" aria-label="Маскот"></div>',
      "mascot-row"
    );
    atmosphere.body.append(
      mascot,
      sw("festive", "Новогоднее оформление", "Гирлянда и шапочка на маскоте"),
      sw("wallpaper", "Живые зимние обои", "Горы, луна, домики и северное сияние за значками рабочего стола")
    );
    festiveColumn.appendChild(atmosphere.section);

    const effects = group("Снег и эффекты", "Настрой праздничные эффекты");
    effects.body.append(
      sw("snowDesktop", "Снег на рабочем столе и окнах", "Снегопад и нарастающие сугробы, которые осыпаются при перемещении окон"),
      sw("countdown", "Обратный отсчёт", "До Нового года; в последнюю минуту — секунды"),
      sw("fireworks", "Салют", "Фейерверк в полночь и при проверке"),
      row('<div><b>Плотность снега</b><small>Влияет на количество частиц</small></div><select class="festive-select" data-key="density" aria-label="Плотность снега"><option value="low">Мало</option><option value="normal">Обычно</option><option value="high">Много</option></select>', "density-row"),
      row('<div><b>Предпросмотр</b><small>Проверь эффекты Aero</small></div><div class="btn-row"><button type="button" class="secondary-button" data-test="count">Отсчёт 10 с</button><button type="button" class="secondary-button" data-test="fw">Салют</button><button type="button" class="secondary-button" data-test="clear-snow">Очистить снег</button></div>', "settings-preview-row")
    );
    festiveColumn.appendChild(effects.section);

    page.replaceChildren(mainColumn, festiveColumn);
    page.querySelector('[data-key="density"]').value = cfg.density;

    page.addEventListener("change", (event) => {
      const key = event.target?.dataset?.key;
      if (!key) return;
      cfg[key] = event.target.type === "checkbox" ? event.target.checked : event.target.value;
      save();
    });
    page.addEventListener("click", (event) => {
      const test = event.target.closest("[data-test]")?.dataset.test;
      if (test === "count") { demoTarget = Date.now() + 10500; firedFor = null; lastNum = null; nyLoop(); }
      if (test === "fw") fireFireworks(10);
      if (test === "clear-snow") emit("aero-clear-window-snow", {});
      const chip = event.target.closest(".mascot-chip");
      if (chip) { window.AeroMascots.set(chip.dataset.id); paintPicker(); }
    });
    paintPicker();
  }

  function paintPicker() {
    const el = document.querySelector(".mascot-picker");
    const M = window.AeroMascots;
    if (!el || !M) return;
    el.innerHTML = M.list().map((m) =>
      `<button type="button" class="mascot-chip${m.id === M.get() ? " on" : ""}" data-id="${m.id}" role="radio" aria-checked="${m.id === M.get()}" title="${m.name}" aria-label="${m.name}">${M.preview(m.id)}</button>`).join("");
  }

  /* ---------- События приложения ---------- */
  const listen = tauri?.event?.listen;
  if (typeof listen === "function") {
    listen("aero-fullscreen-changed", (e) => { fullscreen = Boolean(e.payload); fullscreenKnown = true; publishPauseState(); }).catch(() => {});
    listen("aero-pause-changed", (e) => { paused = Boolean(e.payload); publishPauseState(); }).catch(() => {});
    listen("aero-open-settings", () => { paused = false; publishPauseState(); }).catch(() => {});
    listen("aero-system-power", (e) => {
      systemSuspended = e.payload === "suspend";
      publishPauseState();
    }).catch(() => {});
  }
  document.addEventListener("visibilitychange", publishPauseState);
  call("get_fullscreen_state")
    .then((v) => { fullscreen = Boolean(v); fullscreenKnown = true; publishPauseState(); })
    .catch((error) => console.warn("Не удалось определить полноэкранный режим для эффектов:", error));

  buildSettings();
  apply();
  nyLoop();
})();
