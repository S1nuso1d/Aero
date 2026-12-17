(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const island = $("island");
  const tauri = window.__TAURI__;
  const KEY = "aero.festive";
  const DEFAULTS = { festive: true, snowDesktop: true, fireworks: true, countdown: true, density: "normal" };
  const cfg = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    for (const key of ["festive", "snowDesktop", "fireworks", "countdown"]) {
      if (typeof saved[key] === "boolean") cfg[key] = saved[key];
    }
    if (["low", "normal", "high"].includes(saved.density)) cfg.density = saved.density;
  } catch {}

  let fullscreen = false, fullscreenKnown = false, paused = false, systemSuspended = false, stageOn = null;
  let demoTarget = null, firedFor = null, nyTimer = 0, lastNum = null;
  let fireworksActive = false, fireworksTimer = 0, stageRequest = 0;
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

  /* ---------- Настройки: единый список и отдельные редакторы ---------- */
  function buildSettings() {
    const page = document.querySelector("#screen-settings .settings-page");
    if (!page) return;

    const autoRow = page.querySelector("#auto")?.closest(".setting-row");
    const quitRow = page.querySelector("#quit")?.closest(".setting-row");
    const accentPicker = document.querySelector(".bottom-colors");
    const list = document.createElement("div");
    list.className = "settings-list";
    const editor = document.createElement("section");
    editor.className = "settings-editor";
    editor.hidden = true;

    const values = {};
    const labelColor = (value) => ({
      "#ffc83d": "Жёлтый", "#6aa8ff": "Синий", "#b784ff": "Фиолетовый",
      "#47d18c": "Зелёный", "#ff6b8b": "Розовый", "#ff8a3d": "Оранжевый"
    }[String(value || "").toLowerCase()] || "Свой цвет");

    const entry = (section, title, description, value, editorContent, key) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "settings-entry";
      button.dataset.setting = key;
      button.innerHTML = `<span class="settings-entry-copy"><strong>${title}</strong><small>${description}</small></span><span class="settings-entry-value">${value}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`;
      section.body.appendChild(button);
      button.addEventListener("click", () => openEditor(title, description, editorContent, button));
      return button;
    };

    const section = (title) => {
      const node = document.createElement("section");
      node.className = "settings-section";
      const heading = document.createElement("h3");
      heading.className = "settings-section-title";
      heading.textContent = title;
      const body = document.createElement("div");
      body.className = "settings-section-items";
      node.append(heading, body);
      list.appendChild(node);
      return { node, body };
    };

    const editorBody = (title, description, content) => {
      const wrap = document.createElement("div");
      wrap.className = "settings-editor-content";
      const copy = document.createElement("div");
      copy.className = "settings-editor-description";
      copy.textContent = description;
      wrap.append(copy, content);
      return wrap;
    };

    function openEditor(title, description, content, trigger) {
      const heading = document.createElement("div");
      heading.className = "settings-editor-heading";
      const back = document.createElement("button");
      back.type = "button";
      back.className = "settings-back";
      back.setAttribute("aria-label", "Назад к настройкам");
      back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6M9 12h11"/></svg>';
      back.addEventListener("click", closeEditor);
      const titleNode = document.createElement("strong");
      titleNode.textContent = title;
      heading.append(back, titleNode);
      editor.replaceChildren(heading, content);
      list.hidden = true;
      editor.hidden = false;
      editor.classList.remove("editor-enter");
      void editor.offsetWidth;
      editor.classList.add("editor-enter");
      editor.dataset.returnFocus = trigger?.dataset?.setting || "";
      back.focus();
    }

    function closeEditor() {
      editor.hidden = true;
      list.hidden = false;
      const key = editor.dataset.returnFocus;
      list.querySelector(`[data-setting="${key}"]`)?.focus();
    }

    const makeSwitch = (key, title, description) => {
      const item = document.createElement("section");
      item.className = "surface setting-row setting-editor-row";
      item.innerHTML = `<div><b>${title}</b><small>${description}</small></div><input type="checkbox" class="setting-switch" data-key="${key}" ${cfg[key] ? "checked" : ""}>`;
      return item;
    };
    const makeSelect = (key, title, description, options, value) => {
      const item = document.createElement("section");
      item.className = "surface setting-row setting-editor-row";
      const select = document.createElement("select");
      select.className = "settings-select";
      select.dataset.key = key;
      select.setAttribute("aria-label", title);
      select.innerHTML = options.map(([v, label]) => `<option value="${v}">${label}</option>`).join("");
      select.value = value;
      const copy = document.createElement("div");
      copy.innerHTML = `<b>${title}</b><small>${description}</small>`;
      item.append(copy, select);
      return item;
    };

    const main = section("Основное");
    if (autoRow) {
      autoRow.classList.add("setting-editor-row");
      const autoContent = editorBody("Запускать Aero при входе в Windows", "Управляет автоматическим запуском приложения после входа в систему.", autoRow);
      entry(main, "Автозапуск", "Запускать Aero при входе в Windows", "—", autoContent, "autostart");
    }

    const appearance = section("Внешний вид");
    if (accentPicker) {
      accentPicker.classList.add("settings-accent-picker", "accent-picker");
      const accentContent = editorBody("Цвет акцента", "Выбери один из готовых цветов или задай собственный.", accentPicker);
      entry(appearance, "Цвет акцента", "Цвет выделения элементов интерфейса", labelColor(localStorage.getItem("accent") || "#ffc83d"), accentContent, "accent");
    }
    const mascotSelect = document.createElement("select");
    mascotSelect.className = "settings-select";
    mascotSelect.dataset.key = "mascot";
    mascotSelect.setAttribute("aria-label", "Выбор маскота");
    mascotSelect.innerHTML = (window.AeroMascots?.list?.() || []).map((mascot) => `<option value="${mascot.id}">${mascot.name}</option>`).join("");
    if (window.AeroMascots) mascotSelect.value = window.AeroMascots.get();
    const mascotRow = document.createElement("section");
    mascotRow.className = "surface setting-row setting-editor-row";
    const mascotCopy = document.createElement("div");
    mascotCopy.innerHTML = "<b>Маскот</b><small>Персонаж, который отображается на острове</small>";
    mascotRow.append(mascotCopy, mascotSelect);
    entry(appearance, "Маскот", "Персонаж, который отображается на острове", mascotSelect.selectedOptions[0]?.textContent || "Панда", editorBody("Выбор маскота", "Выбери персонажа для острова Aero.", mascotRow), "mascot");

    const atmosphere = section("Атмосфера Aero");
    const festiveContent = editorBody("Новогоднее оформление", "Включает праздничные детали интерфейса, гирлянду и шапочку на маскоте.", makeSwitch("festive", "Новогоднее оформление", "Гирлянда и шапочка на маскоте"));
    entry(atmosphere, "Новогоднее оформление", "Гирлянда и шапочка на маскоте", cfg.festive ? "Включено" : "Выключено", festiveContent, "festive");

    const effects = section("Снег и эффекты");
    entry(effects, "Снег на рабочем столе", "Снегопад и сугробы на окнах", cfg.snowDesktop ? "Включено" : "Выключено", editorBody("Снег на рабочем столе и окнах", "Снегопад и сугробы, которые осыпаются при перемещении окон.", makeSwitch("snowDesktop", "Снег на рабочем столе и окнах", "Показывать снег и накопление на окнах")), "snowDesktop");
    entry(effects, "Обратный отсчёт", "До наступления Нового года", cfg.countdown ? "Включено" : "Выключено", editorBody("Обратный отсчёт", "Показывать время до Нового года на острове Aero.", makeSwitch("countdown", "Обратный отсчёт", "В последнюю минуту отображаются секунды")), "countdown");
    entry(effects, "Салют", "Фейерверк в праздничный момент", cfg.fireworks ? "Включён" : "Выключен", editorBody("Салют", "Показывать праздничный фейерверк в полночь.", makeSwitch("fireworks", "Салют", "Фейерверк в полночь и при проверке")), "fireworks");

    const densityContent = editorBody("Плотность снега", "Выбери, сколько снежинок будет появляться на экране.", makeSelect("density", "Плотность снега", "Влияет на количество частиц", [["low", "Мало"], ["normal", "Обычно"], ["high", "Много"]], cfg.density));
    entry(effects, "Плотность снега", "Количество снежинок и интенсивность снегопада", ({ low: "Мало", normal: "Обычно", high: "Много" })[cfg.density], densityContent, "density");

    const preview = document.createElement("div");
    preview.className = "settings-preview-actions";
    preview.innerHTML = '<button type="button" class="secondary-button" data-test="count">Отсчёт 10 с</button><button type="button" class="secondary-button" data-test="fw">Салют</button><button type="button" class="secondary-button" data-test="clear-snow">Очистить снег</button>';
    entry(effects, "Предпросмотр эффектов", "Проверить и очистить праздничные эффекты", "Открыть", editorBody("Предпросмотр эффектов", "Запусти демонстрацию или очисти накопившийся снег.", preview), "preview");

    const app = section("Приложение");
    if (quitRow) {
      const quitButton = quitRow.querySelector("#quit");
      const quitContent = editorBody("Завершение работы", "Aero будет полностью закрыто.", quitRow);
      entry(app, "Завершение работы", "Закрыть приложение Aero", "Выход", quitContent, "quit");
      const trigger = app.body.querySelector('[data-setting="quit"]');
      trigger?.addEventListener("click", () => quitButton?.click());
    }

    page.replaceChildren(list, editor);
    page.addEventListener("change", (event) => {
      const control = event.target;
      const key = control?.dataset?.key;
      if (!key) return;
      if (key === "mascot") {
        window.AeroMascots?.set(control.value);
        const item = list.querySelector('[data-setting="mascot"] .settings-entry-value');
        if (item) item.textContent = control.selectedOptions[0]?.textContent || "Панда";
        return;
      }
      cfg[key] = control.type === "checkbox" ? control.checked : control.value;
      save();
      const item = list.querySelector(`[data-setting="${key}"] .settings-entry-value`);
      if (item) item.textContent = key === "density"
        ? ({ low: "Мало", normal: "Обычно", high: "Много" })[cfg[key]]
        : (cfg[key] ? (key === "fireworks" ? "Включён" : "Включено") : (key === "fireworks" ? "Выключен" : "Выключено"));
    });
    page.addEventListener("change", (event) => {
      if (event.target?.id === "auto") {
        const value = event.target.checked ? "Включено" : "Выключено";
        const item = list.querySelector('[data-setting="autostart"] .settings-entry-value');
        if (item) item.textContent = value;
      }
    });
    page.addEventListener("click", (event) => {
      const test = event.target.closest("[data-test]")?.dataset.test;
      if (test === "count") { demoTarget = Date.now() + 10500; firedFor = null; lastNum = null; nyLoop(); }
      if (test === "fw") fireFireworks(10);
      if (test === "clear-snow") emit("aero-clear-window-snow", {});
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !editor.hidden) closeEditor();
    });
    document.querySelectorAll("#swatches button").forEach((button) => {
      button.addEventListener("click", () => {
        const item = list.querySelector('[data-setting="accent"] .settings-entry-value');
        if (item) item.textContent = labelColor(button.dataset.c);
      });
    });
    $("custom-color-apply")?.addEventListener("click", () => {
      const item = list.querySelector('[data-setting="accent"] .settings-entry-value');
      if (item) item.textContent = labelColor($("custom-color")?.value);
    });
    const autoValue = autoRow?.querySelector("#auto")?.checked;
    if (autoValue !== undefined) list.querySelector('[data-setting="autostart"] .settings-entry-value').textContent = autoValue ? "Включено" : "Выключено";
    window.addEventListener("aero-autostart-state", (event) => {
      const item = list.querySelector('[data-setting="autostart"] .settings-entry-value');
      if (item) item.textContent = event.detail ? "Включено" : "Выключено";
    });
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
