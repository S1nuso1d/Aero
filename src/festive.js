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
    if (celebrating && firedFor !== s.target) { firedFor = s.target; fireFireworks(s.demo ? 8 : 30); }

    const show = cfg.festive && cfg.countdown;
    chip.hidden = !show;
    chip.textContent = celebrating ? "С Новым годом!" : `До Нового года · ${fmtLeft(s.left)}`;

    const live = show && ((s.left > 0 && s.left <= 60000) || celebrating);
    island.classList.toggle("ny-live", live);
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
    nyTimer = window.setTimeout(nyLoop, near ? 1005 - (Date.now() % 1000) : 60005 - (Date.now() % 60000));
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

  /* ---------- Настройки ---------- */
  function buildSettings() {
    const page = document.querySelector("#screen-settings .settings-page");
    if (!page) return;
    const row = (html, cls = "") => {
      const s = document.createElement("section");
      s.className = `surface setting-row ${cls}`;
      s.innerHTML = html;
      return s;
    };
    const sw = (key, title, desc) => row(`<div><b>${title}</b><small>${desc}</small></div><input type="checkbox" class="setting-switch" data-key="${key}" ${cfg[key] ? "checked" : ""}>`);
    const frag = document.createDocumentFragment();

    const m = row('<div><b>Маскот</b><small>Кто живёт на острове</small></div><div class="mascot-picker" role="radiogroup" aria-label="Маскот"></div>', "mascot-row");
    frag.appendChild(m);
    frag.appendChild(sw("festive", "Новогоднее оформление", "Гирлянда на острове и шапка на маскоте"));
    frag.appendChild(sw("snowDesktop", "Снегопад на рабочем столе", "Лёгкий слой поверх рабочего стола, клики проходят насквозь"));
    frag.appendChild(sw("countdown", "Обратный отсчёт", "До Нового года; в последнюю минуту остров показывает секунды"));
    frag.appendChild(sw("fireworks", "Салют", "В полночь и при проверке"));
    frag.appendChild(row(`<div><b>Плотность снега</b><small>Меньше снега, меньше нагрузка</small></div><select class="festive-select" data-key="density" aria-label="Плотность снега"><option value="low">Мало</option><option value="normal">Обычно</option><option value="high">Много</option></select>`));
    frag.appendChild(row('<div><b>Проверка эффектов</b><small>После нажатия уведите курсор с острова</small></div><div class="btn-row"><button type="button" class="secondary-button" data-test="count">Отсчёт 10 с</button><button type="button" class="secondary-button" data-test="fw">Салют</button></div>'));
    page.insertBefore(frag, page.lastElementChild);

    page.querySelector('[data-key="density"]').value = cfg.density;
    page.addEventListener("change", (e) => {
      const k = e.target?.dataset?.key;
      if (!k) return;
      cfg[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
      save();
    });
    page.addEventListener("click", (e) => {
      const t = e.target.closest("[data-test]")?.dataset.test;
      if (t === "count") { demoTarget = Date.now() + 10500; firedFor = null; lastNum = null; nyLoop(); }
      if (t === "fw") fireFireworks(10);
      const chipBtn = e.target.closest(".mascot-chip");
      if (chipBtn) { window.AeroMascots.set(chipBtn.dataset.id); paintPicker(); }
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
