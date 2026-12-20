(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const island = $("island");
  const tauri = window.__TAURI__;
  const KEY = "aero.festive";
  const DEFAULTS = { festive: true, snowDesktop: true, fireworks: true, countdown: true, musicLights: true, density: "normal" };
  const cfg = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    for (const key of ["festive", "snowDesktop", "fireworks", "countdown", "musicLights"]) {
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
  let musicPlaying = false;
  function syncMusicLights() {
    island.classList.toggle("garland-playing", musicPlaying && cfg.musicLights);
  }
  window.addEventListener("aero-media-state", (event) => {
    const playing = Boolean(event.detail?.available && event.detail?.playing);
    if (playing === musicPlaying) return;
    musicPlaying = playing;
    syncMusicLights();
  });

  function garland(compact) {
    const width = compact ? 360 : 720;
    const g = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    g.setAttribute("class", `garland ${compact ? "g-compact" : "g-full"}`);
    g.setAttribute("viewBox", `0 0 ${width} ${compact ? 58 : 16}`);
    g.setAttribute("preserveAspectRatio", "none");
    g.setAttribute("aria-hidden", "true");
    const glowId = compact ? "garland-glow-compact" : "garland-glow-full";
    const wire = [];
    const bulbs = [];
    const rows = compact ? [{ y: 5, count: 15 }, { y: 48, count: 17 }] : [{ y: 2, count: 29 }];
    for (const { y, count } of rows) {
      const step = (width - 48) / (count - 1);
      let path = `M24 ${y}`;
      for (let n = 0; n < count; n++) {
        const x = 24 + n * step;
        const bulbY = y + (n % 2 === 0 ? 2 : 5);
        if (n > 0) path += ` Q${x - step / 2} ${y + 6} ${x} ${y}`;
        bulbs.push(`<g class="garland-light" style="--bulb-delay:${(-n * .13).toFixed(2)}s">
          <path d="M${x.toFixed(1)} ${y}v${bulbY - y}" class="garland-wire"/>
          <circle cx="${x.toFixed(1)}" cy="${bulbY}" r="6" fill="url(#${glowId})"/>
          <circle cx="${x.toFixed(1)}" cy="${bulbY}" r="1.8" class="garland-bulb"/>
        </g>`);
      }
      wire.push(`<path class="garland-wire" d="${path}"/>`);
    }
    const snow = compact ? '<path class="garland-snow" d="M34 4C51 4 57 1 74 2S102 4 115 2 145 1 155 2 181 4 198 2 216 0 235 2 265 4 278 2 303 3 326 4C325 6 318 7 311 7Q300 5 293 7T274 7 253 7 232 7 211 7 190 7 168 7 146 7 123 7 103 7 82 7 61 7 42 7Q35 7 34 4Z"/>' : "";
    g.innerHTML = `<defs><radialGradient id="${glowId}">
      <stop stop-color="#ffce73" stop-opacity=".85"/><stop offset="1" stop-color="#ffad40" stop-opacity="0"/>
      </radialGradient></defs>${snow}${wire.join("")}${bulbs.join("")}`;
    return g;
  }
  island.prepend(garland(false));
  const compact = $("compact-island");
  compact?.prepend(garland(true));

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
    const want = fullscreenKnown && cfg.festive && !effectsPaused();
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
    island.classList.toggle("festive-snow", cfg.festive && cfg.snowDesktop);
    syncMusicLights();
    $("panda")?.classList.toggle("festive", cfg.festive);
    $("topbar-mascot")?.classList.toggle("festive", cfg.festive);
    if (!cfg.festive || !cfg.fireworks) {
      fireworksActive = false;
      window.clearTimeout(fireworksTimer);
    }
    publishPauseState();
    renderNY();
    publishStageSettings();
  }
  function publishStageSettings() {
    emit("aero-festive", { type: "settings", settings: {
      festive: cfg.festive, snowDesktop: cfg.snowDesktop, density: cfg.density, fireworks: cfg.fireworks,
    } });
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {}
    apply();
  }

  /* ---------- Настройки: единый список с выдвижными панелями ---------- */
  function buildSettings() {
    const page = document.querySelector("#screen-settings .settings-page");
    if (!page) return;

    const autoInput = page.querySelector("#auto");
    const quitButton = page.querySelector("#quit");
    const list = document.createElement("div");
    list.className = "settings-list";

    const labelColor = (value) => ({
      "#ffc83d": "Жёлтый", "#6aa8ff": "Синий", "#b784ff": "Фиолетовый",
      "#47d18c": "Зелёный", "#ff6b8b": "Розовый", "#ff8a3d": "Оранжевый"
    }[String(value || "").toLowerCase()] || "Свой цвет");
    const densityLabels = { low: "Мало", normal: "Обычно", high: "Много" };
    const colors = ["#ffc83d", "#6aa8ff", "#b784ff", "#47d18c", "#ff6b8b", "#ff8a3d"];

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
      return body;
    };

    const addRow = (parent, title, description, key, options = {}) => {
      const card = document.createElement("section");
      card.className = "settings-item";
      card.id = `setting-${key}`;
      card.dataset.setting = key;
      const row = document.createElement("div");
      row.className = "settings-item-row";
      const copy = document.createElement("div");
      copy.className = "settings-item-copy";
      const name = document.createElement("strong");
      name.textContent = title;
      const detail = document.createElement("small");
      detail.textContent = description;
      copy.append(name, detail);
      row.appendChild(copy);

      let valueNode = null;
      let panel = null;
      if (options.switchInput) {
        const toggle = document.createElement("label");
        toggle.className = "settings-toggle";
        toggle.setAttribute("aria-label", title);
        const input = options.switchInput;
        input.classList.add("settings-switch-input");
        input.setAttribute("aria-label", title);
        toggle.append(input, document.createElement("span"));
        toggle.lastElementChild.className = "settings-switch-track";
        row.appendChild(toggle);
      } else if (options.switchValue !== undefined) {
        const toggle = document.createElement("label");
        toggle.className = "settings-toggle";
        toggle.setAttribute("aria-label", title);
        const input = document.createElement("input");
        input.type = "checkbox";
        input.className = "settings-switch-input";
        input.setAttribute("aria-label", title);
        input.dataset.key = key;
        input.checked = Boolean(options.switchValue);
        const track = document.createElement("span");
        track.className = "settings-switch-track";
        toggle.append(input, track);
        row.appendChild(toggle);
      } else if (options.action) {
        const action = document.createElement("button");
        action.type = "button";
        action.className = "settings-inline-action";
        action.textContent = options.actionLabel || "Открыть";
        action.addEventListener("click", options.action);
        row.appendChild(action);
      } else {
        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "settings-item-row settings-item-trigger";
        trigger.setAttribute("aria-expanded", "false");
        trigger.setAttribute("aria-controls", `setting-panel-${key}`);
        valueNode = document.createElement("span");
        valueNode.className = "settings-item-value";
        valueNode.textContent = options.value || "";
        const chevron = document.createElement("span");
        chevron.className = "settings-item-chevron";
        chevron.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
        const trailing = document.createElement("span");
        trailing.className = "settings-item-trailing";
        trailing.append(valueNode, chevron);
        trigger.append(copy, trailing);
        panel = document.createElement("div");
        panel.className = "settings-inline-panel";
        panel.id = `setting-panel-${key}`;
        panel.hidden = true;
        trigger.addEventListener("click", () => {
          const opening = panel.hidden;
          page.querySelectorAll(".settings-inline-panel").forEach((item) => { item.hidden = true; item.closest(".settings-item")?.classList.remove("is-open"); });
          page.querySelectorAll(".settings-item-trigger").forEach((item) => item.setAttribute("aria-expanded", "false"));
          if (opening) {
            panel.hidden = false;
            card.classList.add("is-open");
            trigger.setAttribute("aria-expanded", "true");
          }
        });
        card.append(trigger, panel);
      }
      if (!panel) card.appendChild(row);
      parent.appendChild(card);
      return { card, row, panel, valueNode };
    };

    const addSwitch = (parent, title, description, key, checked, input = null) =>
      addRow(parent, title, description, key, { switchValue: checked, switchInput: input });

    const main = section("Основное");
    if (autoInput) addSwitch(main, "Автозапуск", "Запускать Aero при входе в Windows", "autostart", autoInput.checked, autoInput);

    const deviceControls = document.getElementById("reference-device-controls");
    if (deviceControls) {
      const { panel } = addRow(main, "Устройства Windows", "Ввод звука, яркость, ночной свет и монитор", "devices", { value: "Открыть" });
      deviceControls.hidden = false;
      panel.appendChild(deviceControls);
    }

    const appearance = section("Оформление");
    const accent = addRow(appearance, "Цвет акцента", "Цвет выделения элементов интерфейса", "accent", { value: labelColor(localStorage.getItem("accent") || "#ffc83d") });
    if (accent.panel) {
      const palette = document.createElement("div");
      palette.className = "settings-color-palette";
      for (const color of colors) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "settings-color-chip";
        button.dataset.color = color;
        button.style.setProperty("--chip-color", color);
        button.setAttribute("aria-label", "Выбрать цвет " + labelColor(color));
        button.setAttribute("aria-pressed", String((localStorage.getItem("accent") || "#ffc83d").toLowerCase() === color));
        button.addEventListener("click", () => window.dispatchEvent(new CustomEvent("aero-accent-select", { detail: color })));
        palette.appendChild(button);
      }
      const custom = document.createElement("div");
      custom.className = "settings-custom-color";
      const picker = document.createElement("input");
      picker.type = "color";
      picker.value = localStorage.getItem("accent") || "#ffc83d";
      picker.setAttribute("aria-label", "Свой цвет акцента");
      const applyColor = document.createElement("button");
      applyColor.type = "button";
      applyColor.className = "settings-inline-action";
      applyColor.textContent = "Применить свой цвет";
      applyColor.addEventListener("click", () => {
        window.dispatchEvent(new CustomEvent("aero-accent-select", { detail: picker.value }));
      });
      window.addEventListener("aero-accent-changed", (event) => {
        const color = event.detail;
        accent.valueNode.textContent = labelColor(color);
        picker.value = color;
        palette.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", String(item.dataset.color === color)));
      });
      custom.append(picker, applyColor);
      accent.panel.append(palette, custom);
    }

    const mascot = addRow(appearance, "Маскот", "Персонаж, который отображается на острове", "mascot", { value: window.AeroMascots?.list?.().find((item) => item.id === window.AeroMascots.get())?.name || "Панда" });
    if (mascot.panel) {
      const picker = document.createElement("div");
      picker.className = "settings-mascot-grid";
      for (const item of window.AeroMascots?.list?.() || []) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "settings-mascot-option";
        button.dataset.mascot = item.id;
        button.setAttribute("aria-pressed", String(item.id === window.AeroMascots.get()));
        const preview = document.createElement("span");
        preview.className = "settings-mascot-preview";
        preview.innerHTML = window.AeroMascots.preview(item.id);
        const name = document.createElement("span");
        name.textContent = item.name;
        button.append(preview, name);
        button.addEventListener("click", () => {
          window.AeroMascots.set(item.id);
          mascot.valueNode.textContent = item.name;
          picker.querySelectorAll("button").forEach((node) => node.setAttribute("aria-pressed", String(node === button)));
        });
        picker.appendChild(button);
      }
      mascot.panel.appendChild(picker);
    }

    const atmosphere = section("Атмосфера Aero");
    addSwitch(atmosphere, "Новогоднее оформление", "Гирлянда и шапочка на маскоте", "festive", cfg.festive);
    addSwitch(atmosphere, "Гирлянда при музыке", "Мягкая пульсация во время воспроизведения", "musicLights", cfg.musicLights);

    const effects = section("Снег и эффекты");
    addSwitch(effects, "Снег на рабочем столе", "Снегопад и сугробы на окнах", "snowDesktop", cfg.snowDesktop);
    addSwitch(effects, "Обратный отсчёт", "До наступления Нового года", "countdown", cfg.countdown);
    addSwitch(effects, "Салют", "Фейерверк в праздничный момент", "fireworks", cfg.fireworks);

    const density = addRow(effects, "Плотность снега", "Количество снежинок и интенсивность снегопада", "density", { value: densityLabels[cfg.density] || "Обычно" });
    if (density.panel) {
      const choices = document.createElement("div");
      choices.className = "settings-choice-list";
      for (const [value, label] of [["low", "Мало"], ["normal", "Обычно"], ["high", "Много"]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "settings-choice";
        button.textContent = label;
        button.setAttribute("aria-pressed", String(cfg.density === value));
        button.addEventListener("click", () => {
          cfg.density = value;
          save();
          density.valueNode.textContent = label;
          choices.querySelectorAll("button").forEach((node) => node.setAttribute("aria-pressed", String(node === button)));
        });
        choices.appendChild(button);
      }
      density.panel.appendChild(choices);
    }

    const preview = addRow(effects, "Предпросмотр эффектов", "Проверить и очистить праздничные эффекты", "preview", { value: "Показать" });
    if (preview.panel) {
      const actions = document.createElement("div");
      actions.className = "settings-preview-actions";
      actions.innerHTML = '<button type="button" class="secondary-button" data-test="count">Отсчёт 10 с</button><button type="button" class="secondary-button" data-test="fw">Салют</button><button type="button" class="secondary-button" data-test="clear-snow">Очистить снег</button>';
      preview.panel.appendChild(actions);
    }

    const app = section("Приложение");
    if (quitButton) {
      const quit = addRow(app, "Завершение работы", "Полностью закрыть Aero", "quit", { action: () => quitButton.click(), actionLabel: "Выход" });
      quit.card.classList.add("settings-quit-item");
    }

    page.replaceChildren(list);
    page.addEventListener("change", (event) => {
      const control = event.target;
      const key = control?.dataset?.key;
      if (!key || key === "autostart" || key === "mascot") return;
      cfg[key] = Boolean(control.checked);
      save();
    });
    page.addEventListener("click", (event) => {
      const test = event.target.closest("[data-test]")?.dataset.test;
      if (test === "count") { demoTarget = Date.now() + 10500; firedFor = null; lastNum = null; nyLoop(); }
      if (test === "fw") fireFireworks(14);
      if (test === "clear-snow") emit("aero-clear-window-snow", {});
    });
    const autoValue = autoInput?.checked;
    if (autoInput && autoValue !== undefined) {
      autoInput.addEventListener("change", () => {
        autoInput.closest(".settings-item")?.classList.toggle("is-enabled", autoInput.checked);
      });
      window.addEventListener("aero-autostart-state", (event) => { autoInput.checked = Boolean(event.detail); });
    }
  }
  /* ---------- События приложения ---------- */
  const listen = tauri?.event?.listen;
  if (typeof listen === "function") {
    listen("aero-stage-ready", publishStageSettings)
      .then(publishStageSettings)
      .catch((error) => console.warn("Не удалось подключить настройки праздничного слоя:", error));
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
