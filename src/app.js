const invoke = window.__TAURI__?.core?.invoke;
const $ = (id) => document.getElementById(id);
const island = $("island");
const SIZE = { closed: [360, 58], home: [760, 552], open: [760, 520], music: [760, 322] };
const runtime = new window.AeroRuntime();

/* ---------- Векторная панда и мягкое моргание ---------- */
function drawPanda(blink = false) {
  const panda = $("panda");
  if (!panda) return;
  panda.classList.toggle("blink", blink);
  if (panda.dataset.ready === "true") return;
  panda.innerHTML = `
    <svg viewBox="0 0 40 34" role="img" aria-label="Панда" focusable="false">
      <circle cx="9" cy="9" r="7" fill="#171923"/>
      <circle cx="31" cy="9" r="7" fill="#171923"/>
      <ellipse cx="20" cy="19" rx="15" ry="13.5" fill="#f5f5f7"/>
      <ellipse cx="13.8" cy="17.5" rx="4.3" ry="5.6" fill="#20222c" transform="rotate(22 13.8 17.5)"/>
      <ellipse cx="26.2" cy="17.5" rx="4.3" ry="5.6" fill="#20222c" transform="rotate(-22 26.2 17.5)"/>
      <g class="panda-eyes" fill="#fff">
        <ellipse class="eye" cx="14.8" cy="17.5" rx="1.45" ry="2.15"/>
        <ellipse class="eye" cx="25.2" cy="17.5" rx="1.45" ry="2.15"/>
      </g>
      <path d="M18 22.2Q20 20.8 22 22.2Q20 25 18 22.2Z" fill="#242630"/>
      <path d="M20 24.5Q18.4 27 16.8 25.5M20 24.5Q21.6 27 23.2 25.5" fill="none" stroke="#242630" stroke-width="1" stroke-linecap="round"/>
      <ellipse cx="8.2" cy="23" rx="2.3" ry="1.1" fill="#f4a8b7" opacity=".55"/>
      <ellipse cx="31.8" cy="23" rx="2.3" ry="1.1" fill="#f4a8b7" opacity=".55"/>
    </svg>`;
  panda.dataset.ready = "true";
}

let blinkTimer = 0;
let blinkEndTimer = 0;
let blinkPaused = false;

function blinkLoop() {
  if (blinkPaused || document.hidden || blinkTimer || blinkEndTimer) return;
  blinkTimer = window.setTimeout(() => {
    blinkTimer = 0;
    if (blinkPaused || document.hidden) return;
    drawPanda(true);
    blinkEndTimer = window.setTimeout(() => {
      blinkEndTimer = 0;
      drawPanda(false);
      blinkLoop();
    }, 170);
  }, 3200 + Math.random() * 4200);
}

function syncBlinkPause(paused) {
  blinkPaused = Boolean(paused);
  if (blinkPaused || document.hidden) {
    window.clearTimeout(blinkTimer);
    window.clearTimeout(blinkEndTimer);
    blinkTimer = 0;
    blinkEndTimer = 0;
    drawPanda(false);
  } else {
    blinkLoop();
  }
}

window.addEventListener("aero-effects-paused", (event) => syncBlinkPause(event.detail));
document.addEventListener("visibilitychange", () => syncBlinkPause(blinkPaused));

/* ---------- Время ---------- */
function tick() {
  const date = new Date();
  const hour = date.getHours();
  const daypart = hour >= 5 && hour < 11 ? "morning" : hour >= 11 && hour < 17 ? "day" : hour >= 17 && hour < 22 ? "evening" : "night";
  const month = date.getMonth();
  const season = month >= 2 && month <= 4 ? "spring" : month >= 5 && month <= 7 ? "summer" : month >= 8 && month <= 10 ? "autumn" : "winter";
  island.dataset.daypart = daypart;
  island.dataset.season = season;
  $("time").textContent = date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  if ($("compact-time")) $("compact-time").textContent = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const dateLabel = date.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  if ($("bigdate")) $("bigdate").textContent = dateLabel;

  const greeting = { morning: "Доброе утро", day: "Добрый день", evening: "Добрый вечер", night: "Доброй ночи" };
  $("home-date").textContent = `${greeting[daypart]} · ${dateLabel}`;
  window.setTimeout(tick, (60 - date.getSeconds()) * 1000 - date.getMilliseconds() + 50);
}

/* ---------- Погода Open-Meteo ---------- */
const ICONS = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="#ffc83d" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="#ffc83d"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 9.5a4.25 4.25 0 0 1 0 8.5Z" fill="#c9cad6"/></svg>',
  rain: '<svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 6.5a4.25 4.25 0 0 1 0 8.5Z" fill="#c9cad6"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" stroke="#6aa8ff" stroke-width="2" stroke-linecap="round"/></svg>',
  snow: '<svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 6.5a4.25 4.25 0 0 1 0 8.5Z" fill="#c9cad6"/><g fill="#fff"><circle cx="8" cy="19" r="1.4"/><circle cx="12" cy="21" r="1.4"/><circle cx="16" cy="19" r="1.4"/></g></svg>',
};

function describe(code) {
  if (code === 0) return ["sun", "Ясно"];
  if (code <= 2) return ["sun", "Малооблачно"];
  if (code === 3) return ["cloud", "Пасмурно"];
  if (code === 45 || code === 48) return ["cloud", "Туман"];
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return ["rain", "Дождь"];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ["snow", "Снег"];
  if (code >= 95) return ["rain", "Гроза"];
  return ["cloud", "Облачно"];
}

async function getLocation() {
  try {
    const cached = JSON.parse(localStorage.getItem("loc"));
    if (cached && Number.isFinite(cached.lat) && Number.isFinite(cached.lon)) return cached;
  } catch {}

  let result = { lat: 51.66, lon: 39.2, city: "Воронеж" };
  try {
    const response = await fetch("https://ipwho.is/?lang=ru");
    if (!response.ok) throw new Error(`Геолокация: HTTP ${response.status}`);
    const data = await response.json();
    if (data.success && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
      result = { lat: data.latitude, lon: data.longitude, city: data.city || "Ваш город" };
    }
  } catch (error) {
    console.warn("Не удалось определить местоположение:", error);
  }

  try { localStorage.setItem("loc", JSON.stringify(result)); } catch {}
  return result;
}

async function weather() {
  try {
    const { lat, lon, city } = await getLocation();
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=2&timezone=auto`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Погода: HTTP ${response.status}`);
    const payload = await response.json();
    const current = payload.current;
    if (!current) throw new Error("Сервис не вернул текущую погоду");

    const [icon, description] = describe(current.weather_code);
    $("wicon").innerHTML = ICONS[icon];
    $("temp").textContent = `${Math.round(current.temperature_2m)}°`;
    if ($("compact-weather-icon")) $("compact-weather-icon").innerHTML = ICONS[icon];
    if ($("compact-temp")) $("compact-temp").textContent = `${Math.round(current.temperature_2m)}°`;
    $("wdesc").textContent = description;
    $("feels-like").textContent = `Ощущается как ${Math.round(current.apparent_temperature)}°`;
    $("city").textContent = city;
    $("weather-wind").textContent = `${Math.round(current.wind_speed_10m)} км/ч`;

    const daily = payload.daily;
    if (daily?.time?.length) {
      const dayIndex = 1;
      if (daily.time.length > dayIndex) {
        const [dayIcon] = describe(daily.weather_code[dayIndex]);
        const [year, month, day] = daily.time[dayIndex].split("-").map(Number);
        const forecastDate = new Date(year, month - 1, day);
        const weekday = new Intl.DateTimeFormat("ru-RU", { weekday: "short" })
          .format(forecastDate)
          .replace(/\.$/, "")
          .toLocaleUpperCase("ru-RU");
        const shortDate = String(day).padStart(2, "0") + "." + String(month).padStart(2, "0");
        $("forecast-date").textContent = "Завтра · " + weekday + ", " + shortDate;
        $("weather-forecast").innerHTML = `<div class="weather-v3-forecast-row"><span class="weather-v3-forecast-icon">${ICONS[dayIcon]}</span><span class="weather-v3-temperatures"><em>${Math.round(daily.temperature_2m_min[dayIndex])}°</em><b>${Math.round(daily.temperature_2m_max[dayIndex])}°</b></span></div>`;
      }
    }
  } catch (error) {
    $("wdesc").textContent = "Нет связи с погодой";
    console.warn("Не удалось обновить погоду:", error);
  }
}

/* ---------- Hover Dynamic Island ---------- */
let expanded = false;
runtime.subscribe((state) => {
  expanded = state.expanded;
  island.dataset.mode = state.mode;
});
let closeTimer = null;
let expansionRequest = 0;
let activeView = "home";

function callTauri(command, args) {
  if (typeof invoke !== "function") {
    return Promise.reject(new Error("Tauri API недоступен"));
  }
  return invoke(command, args);
}

async function resizeWindow(size) {
  try {
    await callTauri("resize_island", { w: size[0], h: size[1] });
  } catch (error) {
    console.error("Не удалось изменить размер острова:", error);
  }
}

function currentExpandedSize() {
  return SIZE[activeView] || SIZE.open;
}

async function expandIsland() {
  window.clearTimeout(closeTimer);
  if (expanded || runtime.snapshot().suspended || runtime.snapshot().fullscreen) return;
  runtime.dispatch("EXPAND");
  if (!runtime.snapshot().expanded) return;
  const request = ++expansionRequest;

  // Сначала расширяем нативное окно, затем запускаем визуальную анимацию панели.
  const size = currentExpandedSize();
  island.style.setProperty("--expanded-height", `${size[1]}px`);
  await resizeWindow(size);
  if (!expanded || request !== expansionRequest) return;
  island.classList.remove("is-collapsed");
  island.classList.add("is-expanded");
  if (compactIsland) compactIsland.setAttribute("aria-expanded", "true");
  startMediaUpdates();
  if (activeView === "music") requestAnimationFrame(updateLyricsHighlight);
}

function scheduleCollapseIfOutside() {
  window.clearTimeout(closeTimer);
  if (!expanded) return;
  closeTimer = window.setTimeout(() => {
    if (!expanded || document.hidden) return;
    collapseIsland();
  }, 360);
}

window.addEventListener("pointerenter", () => {
  window.clearTimeout(closeTimer);
});
window.addEventListener("pointerleave", (event) => {
  // Do not collapse while the user is dragging a slider or another control.
  if (event.buttons !== 0) return;
  scheduleCollapseIfOutside();
});
window.addEventListener("pointerup", (event) => {
  if (event.clientX < 0 || event.clientY < 0 ||
      event.clientX > window.innerWidth || event.clientY > window.innerHeight) {
    scheduleCollapseIfOutside();
  }
});

function collapseIsland() {
  window.clearTimeout(closeTimer);
  if (!expanded) return;

  runtime.dispatch("COLLAPSE");
  island.classList.remove("is-expanded");
  island.classList.add("is-collapsed");
  if (compactIsland) compactIsland.setAttribute("aria-expanded", "false");
  stopMediaAnimations();

  // Сначала завершается CSS-анимация овала, затем уменьшается само окно Windows.
  window.setTimeout(() => {
    if (!expanded) void resizeWindow(SIZE.closed);
  }, 560);
}

function showScreen(name) {
  const valid = ["home", "music", "settings"].includes(name) ? name : "home";
  activeView = valid;
  const size = currentExpandedSize();
  island.style.setProperty("--expanded-height", `${size[1]}px`);
  runtime.dispatch("SCREEN_CHANGED", { screen: valid });
  document.querySelectorAll(".screen").forEach((screen) => {
    const isActive = screen.dataset.view === valid;
    screen.classList.toggle("active", isActive);
    if (isActive) {
      screen.classList.remove("screen-enter");
      void screen.offsetWidth;
      screen.classList.add("screen-enter");
    } else {
      screen.classList.remove("screen-enter");
    }
  });
  document.querySelectorAll(".nav-button").forEach((button) =>
    button.classList.toggle("active", button.dataset.screen === valid && !button.dataset.settingTarget));
  const titles = { home: "Главная", music: "Музыка", settings: "Настройки" };
  $("screen-title").textContent = titles[valid];

  if (!expanded) void expandIsland();
  else void resizeWindow(size);

  if (expanded) {
    startMediaUpdates();
  } else {
    stopMediaAnimations();
  }
}

document.querySelectorAll("[data-screen]").forEach((button) => {
  button.addEventListener("click", () => {
    showScreen(button.dataset.screen);
    if (button.dataset.settingTarget) {
      const trigger = $(`setting-${button.dataset.settingTarget}`)?.querySelector(".settings-item-trigger");
      if (trigger?.getAttribute("aria-expanded") === "false") trigger.click();
      trigger?.focus();
    }
  });
});

$("home-sound-settings").addEventListener("click", async () => {
  const error = $("home-sound-error");
  error.hidden = true;
  try {
    await callTauri("open_sound_settings");
  } catch (reason) {
    error.textContent = "Не удалось открыть настройки звука";
    error.hidden = false;
    console.warn("Не удалось открыть настройки звука:", reason);
  }
});

const musicWidget = $("music-widget");
musicWidget?.addEventListener("click", (event) => {
  // Нажатия на кнопки управления музыкой не открывают другой экран.
  if (event.target.closest("button, input, select, textarea, a, label")) return;
  showScreen("music");
});
musicWidget?.addEventListener("keydown", (event) => {
  if (event.target !== musicWidget || (event.key !== "Enter" && event.key !== " ")) return;
  event.preventDefault();
  showScreen("music");
});

// Большая панель открывается только явным нажатием на компактный овал.
const compactIsland = $("compact-island");
compactIsland?.setAttribute("role", "button");
compactIsland?.setAttribute("tabindex", "0");
compactIsland?.setAttribute("aria-expanded", "false");
compactIsland?.setAttribute("aria-label", "Открыть Aero");
function openCompactIsland() {
  if (expanded) return;
  if (compactIsland.classList.contains("has-media")) showScreen("music");
  else void expandIsland();
}
compactIsland?.addEventListener("click", openCompactIsland);
compactIsland?.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  openCompactIsland();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && expanded) collapseIsland();
});
$("collapse-island").addEventListener("click", collapseIsland);

// При первом запуске окно сразу принимает компактный размер.
requestAnimationFrame(() => {
  island.classList.add("is-collapsed");
  void resizeWindow(SIZE.closed);
});

/* ---------- Цвет акцента, автозапуск и выход ---------- */
const SWATCHES = ["#ffc83d", "#6aa8ff", "#b784ff", "#47d18c", "#ff6b8b", "#ff8a3d"];

function setAccent(color) {
  if (!/^#[0-9a-f]{6}$/i.test(String(color))) return;
  const normalized = color.toLowerCase();
  document.documentElement.style.setProperty("--accent", normalized);
  try { localStorage.setItem("accent", normalized); } catch {}
  document.querySelectorAll("#swatches button").forEach((button) => {
    const selected = button.dataset.c === normalized;
    button.classList.toggle("on", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  const customButton = $("custom-color-toggle");
  customButton.classList.toggle("on", !SWATCHES.includes(normalized));
  customButton.style.setProperty("--custom-accent", normalized);
  $("custom-color-value").textContent = normalized.toUpperCase();
  $("custom-color").value = normalized;
  window.dispatchEvent(new CustomEvent("aero-accent-changed", { detail: normalized }));
}

window.addEventListener("aero-accent-select", (event) => {
  setAccent(event.detail);
});

["#6aa8ff", "#ff8a3d", "#b784ff", "#47d18c", "#ff6b8b"].forEach((color) => {
  const button = document.createElement("button");
  button.type = "button";
  button.type = "button";
  button.dataset.c = color;
  button.style.setProperty("--c", color);
  button.setAttribute("aria-label", `Цвет акцента ${color.toUpperCase()}`);
  button.addEventListener("click", () => setAccent(color));
  $("swatches").appendChild(button);
});

const customColorPanel = $("custom-color-panel");
try { setAccent(localStorage.getItem("accent") || SWATCHES[0]); } catch { setAccent(SWATCHES[0]); }
$("custom-color-toggle").addEventListener("click", () => {
  const opening = customColorPanel.hidden;
  customColorPanel.hidden = !opening;
  $("custom-color-toggle").setAttribute("aria-expanded", String(opening));
});
$("custom-color").addEventListener("input", (event) => {
  const color = event.currentTarget.value.toLowerCase();
  $("custom-color-value").textContent = color.toUpperCase();
});
$("custom-color-apply").addEventListener("click", () => {
  setAccent($("custom-color").value);
  customColorPanel.hidden = true;
  $("custom-color-toggle").setAttribute("aria-expanded", "false");
});
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest(".accent-picker")) {
    customColorPanel.hidden = true;
    $("custom-color-toggle").setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !customColorPanel.hidden) {
    customColorPanel.hidden = true;
    $("custom-color-toggle").setAttribute("aria-expanded", "false");
    $("custom-color-toggle").focus();
  }
});

let savedAccent = SWATCHES[0];
try { savedAccent = localStorage.getItem("accent") || SWATCHES[0]; } catch {}
setAccent(/^#[0-9a-f]{6}$/i.test(savedAccent) ? savedAccent : SWATCHES[0]);

callTauri("get_autostart")
  .then((enabled) => { $("auto").checked = Boolean(enabled); window.dispatchEvent(new CustomEvent("aero-autostart-state", { detail: Boolean(enabled) })); })
  .catch((error) => console.warn("Не удалось проверить автозапуск:", error));

$("auto").addEventListener("change", async (event) => {
  const checkbox = event.currentTarget;
  checkbox.disabled = true;
  try {
    await callTauri("set_autostart", { enabled: checkbox.checked });
  } catch (error) {
    checkbox.checked = !checkbox.checked;
    console.error("Не удалось изменить автозапуск:", error);
  } finally {
    checkbox.disabled = false;
  }
});

$("quit").addEventListener("click", () => {
  callTauri("quit_app").catch((error) => console.error("Не удалось закрыть приложение:", error));
});


/* ---------- Музыкальный модуль Aero ---------- */
let mediaBusy = false;
let currentMedia = null;
let lyricsTrackKey = "";
let lyricsEntries = [];
let lyricsCache = {};
let seekPending = false;
let lastLyricsIndex = -1;
let lyricsFrame = null;
let playbackProgressTimer = null;

const lyricsToggle = $("media-lyrics-toggle");
const musicLayout = document.querySelector(".music-layout");
let lyricsVisible = true;

function setLyricsVisible(visible) {
  lyricsVisible = Boolean(visible);
  musicLayout?.classList.toggle("lyrics-hidden", !lyricsVisible);
  if (!lyricsToggle) return;
  lyricsToggle.classList.toggle("is-active", lyricsVisible);
  lyricsToggle.setAttribute("aria-pressed", String(lyricsVisible));
  const label = lyricsVisible ? "Скрыть текст песни" : "Показать текст песни";
  lyricsToggle.setAttribute("aria-label", label);
  lyricsToggle.title = label;
}

lyricsToggle?.addEventListener("click", () => {
  setLyricsVisible(!lyricsVisible);
});

const volumeGroup = $("media-volume-group");
const volumeToggle = $("media-volume-toggle");
function setMediaVolumeVisible(visible) {
  volumeGroup?.classList.toggle("is-open", Boolean(visible));
  volumeToggle?.setAttribute("aria-expanded", String(Boolean(visible)));
  volumeToggle?.setAttribute("aria-label", visible ? "Скрыть громкость" : "Показать громкость");
}
volumeToggle?.addEventListener("click", () => {
  setMediaVolumeVisible(!volumeGroup?.classList.contains("is-open"));
});
setMediaVolumeVisible(true);

setLyricsVisible(true);
let seekDragging = false;
let homeSeekDragging = false;
let positionAnchorMs = 0;
let positionAnchorAt = 0;
let positionAnchorPlaying = false;
let positionTrackKey = "";
let lastServerPositionMs = null;
let volumeDragging = false;
let volumePendingValue = null;
let volumePumpRunning = false;
let volumeLastSentAt = 0;

function formatMediaSource(source) {
  const id = String(source || "").toLowerCase();
  if (id.includes("yandex") && id.includes("music")) return "Яндекс Музыка";
  if (id.includes("spotify")) return "Spotify";
  if (id.includes("youtube")) return "YouTube Music";
  if (id.includes("msedge") || id.includes("microsoftedge") || id.includes("microsoft-edge")) return "Microsoft Edge";
  if (id.includes("chrome")) return "Google Chrome";
  if (id.includes("firefox")) return "Mozilla Firefox";
  if (id.includes("yandex")) return "Яндекс Браузер";
  if (id.includes("brave")) return "Brave";
  if (id.includes("opera")) return "Opera";
  if (id.includes("vlc")) return "VLC media player";
  if (id.includes("aimp")) return "AIMP";
  if (id.includes("foobar")) return "foobar2000";
  if (id.includes("musicbee")) return "MusicBee";
  return source || "Windows media session";
}

function setMediaControlsEnabled(enabled) {
  ["media-prev", "media-toggle-large", "media-next", "home-prev", "home-toggle", "home-next"].forEach((id) => {
    $(id).disabled = !enabled;
  });
  const seekDisabled = !enabled || !(currentMedia?.duration_ms > 0) || currentMedia.can_seek === false;
  $("media-seek").disabled = seekDisabled;
  $("home-seek").disabled = seekDisabled;
}

function estimatedPositionMs() {
  if (!positionAnchorAt || !positionAnchorPlaying) return positionAnchorMs;
  const estimate = positionAnchorMs + performance.now() - positionAnchorAt;
  const duration = Math.max(0, Number(currentMedia?.duration_ms) || 0);
  return duration > 0 ? Math.min(duration, Math.max(0, estimate)) : Math.max(0, estimate);
}

function mediaTrackIdentity(state) {
  return [state?.title,state?.artist,state?.album,state?.app]
    .map((value) => String(value || "").trim().toLowerCase())
    .join("|");
}

function syncPlaybackClock(state) {
  const trackKey = mediaTrackIdentity(state);
  const incoming = Math.max(0, Number(state?.position_ms) || 0);
  const playing = Boolean(state?.playing);
  const now = performance.now();

  const predicted = positionAnchorAt && positionAnchorPlaying
    ? positionAnchorMs + (now - positionAnchorAt)
    : positionAnchorMs;
  const drift = incoming - predicted;
  const trackChanged = trackKey !== positionTrackKey;
  const playbackChanged = playing !== positionAnchorPlaying;

  // A new SMTC track starts a fresh local clock. Do not let stale duration/timeline
  // metadata create a second identity or repeatedly reset the elapsed-time display.
  if (trackChanged || !positionAnchorAt || playbackChanged || Math.abs(drift) > 2500) {
    positionTrackKey = trackKey;
    positionAnchorMs = incoming;
    positionAnchorAt = now;
  } else if (Math.abs(drift) > 350 && Math.abs(drift) <= 2500) {
    // Apply only moderate drift gradually, avoiding visible jumps.
    positionAnchorMs = predicted + Math.max(-120, Math.min(120, drift * 0.12));
    positionAnchorAt = now;
  }
  positionAnchorPlaying = playing;
  lastServerPositionMs = incoming;
}

function formatTime(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2,"0")}`;
}

function setHomeSeekPosition(position, duration) {
  const slider = $("home-seek");
  if (!slider) return;
  const progress = duration > 0
    ? Math.max(0, Math.min(100, Number(position) / Number(duration) * 100))
    : 0;
  slider.value = String(Math.round(progress * 10));
  slider.style.setProperty("--seek-progress", `${progress}%`);
}

function renderMedia(state) {
  currentMedia = state;
  window.dispatchEvent(new CustomEvent("aero-media-state", { detail: {
    available: Boolean(state?.available),
    playing: Boolean(state?.playing),
    track: [state?.title, state?.artist].filter(Boolean).join(" — "),
  }}));
  runtime.dispatch("MEDIA_CHANGED", {
    available: Boolean(state?.available),
    playing: Boolean(state?.playing),
  });
  const available = Boolean(state?.available);
  $("media-title").textContent = available && state.title ? state.title : "Нет активного воспроизведения";
  $("media-artist").textContent = available ? (state.artist || "Неизвестный исполнитель") : "Запусти музыку в приложении";
  $("media-app").textContent = available ? formatMediaSource(state.app) : "Ожидание медиасессии Windows";

  const playing = Boolean(state?.playing);
  const compact = $("compact-island");
  compact?.classList.toggle("has-media", available && playing);
  compact?.classList.toggle("has-media-paused", available && !playing);
  compact?.setAttribute("aria-label", available && playing
    ? (state.title ? `Открыть плеер: ${state.title}` : "Открыть плеер Aero")
    : "Открыть Aero");
  $("compact-title").textContent = available && state.title ? state.title : "Нет активного трека";
  $("compact-artist").textContent = available ? (state.artist || "Неизвестный исполнитель") : "Запусти музыку";
  const compactCover = $("compact-cover");
  const compactFallback = $("compact-cover-fallback");
  if (state?.artwork_data_url) {
    compactCover.src = state.artwork_data_url;
    compactCover.classList.add("visible");
    compactFallback.hidden = true;
  } else {
    compactCover.removeAttribute("src");
    compactCover.classList.remove("visible");
    compactFallback.hidden = false;
  }
  $("media-toggle-large").innerHTML = playing
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM15 5v14h3V5z" fill="currentColor"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
  $("media-toggle-large").setAttribute("aria-label", playing ? "Поставить на паузу" : "Продолжить воспроизведение");
  $("media-equalizer").classList.toggle("active", available && playing);
  const hasArtwork = Boolean(state?.artwork_data_url);
  if (hasArtwork) {
    $("media-cover").src = state.artwork_data_url;
    $("media-cover").classList.add("visible");
    $("home-cover").src = state.artwork_data_url;
    $("home-cover").hidden = false;
  } else {
    $("media-cover").removeAttribute("src");
    $("media-cover").classList.remove("visible");
    $("home-cover").removeAttribute("src");
    $("home-cover").hidden = true;
  }
  $("media-cover-fallback").hidden = hasArtwork;
  $("home-cover-fallback").hidden = hasArtwork;
  $("home-title").textContent = available && state.title ? state.title : "Нет активного трека";
  $("home-artist").textContent = available ? `${state.artist || "Неизвестный исполнитель"} · ${formatMediaSource(state.app)}` : "Запусти музыку";
  $("home-toggle").innerHTML = playing
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM15 5h3v14h-3z" fill="currentColor" stroke="none"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>';
  $("home-toggle").setAttribute("aria-label", playing ? "Поставить музыку на паузу" : "Продолжить воспроизведение");

  syncPlaybackClock(state);
  const duration = Math.max(0, Number(state?.duration_ms) || 0);
  const position = estimatedPositionMs();
  $("media-duration").textContent = formatTime(duration);
  $("media-current-time").textContent = formatTime(position);
  $("home-duration").textContent = formatTime(duration);
  if (!seekPending && !seekDragging) {
    $("media-seek").value = duration > 0 ? Math.round(position / duration * 1000) : 0;
  }
  if (!seekPending && !homeSeekDragging) {
    setHomeSeekPosition(position, duration);
  }
  const volumeAvailable = available && typeof state?.volume === "number" && Number.isFinite(state.volume);
  $("media-volume").disabled = !volumeAvailable;
  if (volumeAvailable && !volumeDragging && !volumePumpRunning && volumePendingValue === null) {
    $("media-volume").value = Math.round(Number(state.volume) * 100);
    $("media-volume-value").textContent = `${Math.round(Number(state.volume) * 100)}%`;
  } else if (!volumeAvailable) {
    $("media-volume-value").textContent = "—";
  }
  setMediaControlsEnabled(available);

  const key = mediaTrackIdentity(state);
  if (available && key && key !== lyricsTrackKey) {
    lyricsTrackKey = key;
    lyricsEntries = [];
    lastLyricsIndex = -1;
    $("lyrics-content").innerHTML = '<div class="lyrics-placeholder">Ищем текст новой композиции…</div>';
    $("lyrics-status").textContent = "Поиск текста…";
    void loadLyrics(state);
  } else if (!available) {
    lyricsTrackKey = "";
    lyricsEntries = [];
    $("lyrics-status").textContent = "Нет трека";
    $("lyrics-content").innerHTML = '<div class="lyrics-placeholder">Запусти музыку, чтобы Aero нашёл строки композиции</div>';
  }

  if (expanded && playing) startPlaybackProgress();
  else stopPlaybackProgress();
}

function parseLrc(value) {
  const result = [];
  for (const raw of String(value || "").split(/\r?\n/)) {
    const match = raw.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (!match) continue;
    const fraction = (match[3] || "0").padEnd(3,"0").slice(0,3);
    const time = (Number(match[1]) * 60 + Number(match[2])) * 1000 + Number(fraction);
    result.push({ time, text: match[4] || "♪" });
  }
  return result.sort((a,b) => a.time - b.time);
}

function lyricsCacheRead() {
  try { return JSON.parse(localStorage.getItem("aero.lyrics.v1") || "{}"); } catch { return {}; }
}
function lyricsCacheWrite(cache) {
  try { localStorage.setItem("aero.lyrics.v1", JSON.stringify(cache)); } catch (error) { console.warn("Не удалось сохранить кэш текстов:", error); }
}

async function loadLyrics(track) {
  const title = String(track?.title || "").trim();
  const artist = String(track?.artist || "").trim();
  const album = String(track?.album || "").trim();
  const duration = Math.round((Number(track?.duration_ms) || 0) / 1000);

  if (!title) {
    $("lyrics-status").textContent = "Нет названия трека";
    $("lyrics-content").innerHTML = '<div class="lyrics-placeholder">Windows не передала название композиции</div>';
    return;
  }

  const cacheKey = [title, artist, album, duration].join("::").toLowerCase();
  $("lyrics-status").textContent = "Поиск текста…";
  $("lyrics-content").innerHTML = '<div class="lyrics-placeholder">Ищем синхронизированный текст…</div>';

  const cache = lyricsCacheRead();
  const cached = cache[cacheKey];
  if (cached?.syncedLyrics || cached?.plainLyrics) {
    applyLyrics(cached);
    $("lyrics-status").textContent = "Локальный кэш";
    return;
  }
  // Older versions could cache an empty LRCLIB response. Do not treat it as a hit.
  if (cached) {
    delete cache[cacheKey];
    lyricsCacheWrite(cache);
  }

  const isCurrentTrack = () => lyricsTrackKey === mediaTrackIdentity(track);
  const hasLyrics = (item) => Boolean(
    String(item?.syncedLyrics || "").trim() || String(item?.plainLyrics || "").trim()
  );

  try {
    const blockedUntil = Number(localStorage.getItem("aero.lrclib.blockedUntil") || 0);
    if (Date.now() < blockedUntil) {
      throw new Error("Сервис текстов временно ограничил запросы. Попробуй позже.");
    }

    const headers = {"Lrclib-Client":"Aero/0.1.0 (https://github.com/S1nuso1d/Aero)"};
    const requestJson = async (url) => {
      const response = await fetch(url, {headers});
      if (response.status === 429 || response.status === 503) {
        const retryHeader = Number.parseInt(response.headers.get("Retry-After") || "60", 10);
        const retryAfter = Number.isFinite(retryHeader) ? Math.max(30, retryHeader) : 60;
        localStorage.setItem("aero.lrclib.blockedUntil", String(Date.now() + retryAfter * 1000));
        throw new Error(`Сервис текстов просит подождать ${retryAfter} сек.`);
      }
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`LRCLIB: HTTP ${response.status}`);
      return response.json();
    };

    let data = null;
    // Prefer the exact album/duration match, but only if it actually contains lyrics.
    if (album && duration > 0 && artist) {
      const exactParams = new URLSearchParams({
        track_name:title, artist_name:artist, album_name:album, duration:String(duration)
      });
      const exact = await requestJson(`https://lrclib.net/api/get?${exactParams.toString()}`);
      if (hasLyrics(exact)) data = exact;
    }

    // Search by title even when Windows omitted the artist. Search results can
    // contain several versions, so prefer the closest metadata match that has lyrics.
    if (!data) {
      const searchParams = new URLSearchParams({track_name:title});
      if (artist) searchParams.set("artist_name", artist);
      const results = await requestJson(`https://lrclib.net/api/search?${searchParams.toString()}`);
      const normalize = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
      const candidates = Array.isArray(results) ? results.filter(hasLyrics) : (hasLyrics(results) ? [results] : []);
      candidates.sort((a,b) => {
        const score = (item) => {
          let value = 0;
          if (normalize(item.trackName) === normalize(title)) value += 100;
          if (artist && normalize(item.artistName) === normalize(artist)) value += 80;
          if (album && normalize(item.albumName) === normalize(album)) value += 40;
          if (duration > 0 && Number(item.duration) > 0) {
            value -= Math.min(60, Math.abs(Number(item.duration) - duration));
          }
          return value;
        };
        return score(b) - score(a);
      });
      data = candidates[0] || null;
    }

    if (!isCurrentTrack()) return;
    if (!data || !hasLyrics(data)) throw new Error("Текст не найден");
    const payload = {
      syncedLyrics: String(data.syncedLyrics || ""),
      plainLyrics: String(data.plainLyrics || "")
    };
    cache[cacheKey] = payload;
    const cacheKeys = Object.keys(cache);
    if (cacheKeys.length > 100) {
      cacheKeys.slice(0, cacheKeys.length - 100).forEach((key) => delete cache[key]);
    }
    lyricsCacheWrite(cache);
    applyLyrics(payload);
    $("lyrics-status").textContent = payload.syncedLyrics ? "Синхронный текст" : "Обычный текст";
  } catch (error) {
    if (!isCurrentTrack()) return;
    $("lyrics-status").textContent = "Недоступно";
    const placeholder = document.createElement("div");
    placeholder.className = "lyrics-placeholder";
    placeholder.textContent = error?.message || "Не удалось получить текст песни.";
    $("lyrics-content").replaceChildren(placeholder);
  }
}

function applyLyrics(payload) {
  lyricsEntries = parseLrc(payload?.syncedLyrics);
  lastLyricsIndex = -1;
  if (lyricsEntries.length) {
    $("lyrics-content").innerHTML = lyricsEntries.map((line,index) =>
      `<div class="lyrics-line" data-index="${index}">${escapeHtml(line.text)}</div>`
    ).join("");
  } else if (payload?.plainLyrics) {
    $("lyrics-content").innerHTML = String(payload.plainLyrics).split(/\r?\n/)
      .map((line) => `<div class="lyrics-line">${escapeHtml(line)}</div>`).join("");
  } else {
    $("lyrics-content").innerHTML = '<div class="lyrics-placeholder">Инструментальная композиция или текст не найден</div>';
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[char]);
}

function updatePlaybackProgress() {
  if (!currentMedia?.playing || seekPending) return;
  const position = estimatedPositionMs();
  $("media-current-time").textContent = formatTime(position);
  $("home-current-time").textContent = formatTime(position);
  if (currentMedia.duration_ms > 0 && !seekDragging) {
    $("media-seek").value = Math.min(1000, Math.round(position / currentMedia.duration_ms * 1000));
  }
  if (currentMedia.duration_ms > 0 && !homeSeekDragging) {
    setHomeSeekPosition(position, currentMedia.duration_ms);
  }
}

function stopPlaybackProgress() {
  if (playbackProgressTimer !== null) window.clearTimeout(playbackProgressTimer);
  playbackProgressTimer = null;
}

function playbackProgressTick() {
  playbackProgressTimer = null;
  if (!expanded || !currentMedia?.playing) return;
  updatePlaybackProgress();
  playbackProgressTimer = window.setTimeout(playbackProgressTick, 80);
}

function startPlaybackProgress() {
  if (!expanded || !currentMedia?.playing || playbackProgressTimer !== null) return;
  updatePlaybackProgress();
  playbackProgressTimer = window.setTimeout(playbackProgressTick, 80);
}

function updateLyricsHighlight() {
  if (!currentMedia || !lyricsEntries.length) return;
  const position = estimatedPositionMs();
  let index = -1;
  for (let i = 0; i < lyricsEntries.length; i++) {
    if (lyricsEntries[i].time <= position) index = i;
    else break;
  }
  if (index === lastLyricsIndex) return;
  lastLyricsIndex = index;

  const container = $("lyrics-content");
  const previous = container.querySelector(".lyrics-line.active");
  const active = index >= 0 ? container.querySelector(`.lyrics-line[data-index="${index}"]`) : null;
  if (previous === active) return;

  previous?.classList.remove("active");
  if (!active) return;

  active.classList.add("active");
  const activeRect = active.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  const offset = activeRect.top - (containerRect.top + container.clientHeight / 2);
  if (Math.abs(offset) > 28) {
    container.scrollTo({ top: container.scrollTop + offset, behavior: "smooth" });
  }
}

async function refreshMedia() {
  if (mediaBusy) return;
  mediaBusy = true;
  try {
    const state = await callTauri("get_media_state");
    renderMedia(state);
  } catch (error) {
    $("media-title").textContent = "Медиасессия недоступна";
    $("media-artist").textContent = "Не удалось получить состояние плеера";
    $("media-app").textContent = "";
    $("home-title").textContent = "Медиасессия недоступна";
    $("home-artist").textContent = "Проверь системный медиаплеер";
    ["home-prev","home-toggle","home-next"].forEach((id) => { $(id).disabled = true; });
    setMediaControlsEnabled(false);
    console.warn("Не удалось получить состояние плеера:", error);
  } finally { mediaBusy = false; }
}

async function runMediaCommand(command, args) {
  try { await callTauri(command,args); }
  catch (error) { console.warn("Команда плеера не выполнена:",error); }
  window.setTimeout(refreshMedia,250);
}

let mediaEventsReady = false;

function lyricsAnimationFrame() {
  if (!expanded || activeView !== "music") {
    lyricsFrame = null;
    return;
  }
  updateLyricsHighlight();
  lyricsFrame = window.requestAnimationFrame(lyricsAnimationFrame);
}

function startMediaUpdates() {
  // Metadata is delivered by native Windows events. The lightweight local clock
  // keeps both seek bars moving while either expanded screen is visible.
  if (!mediaEventsReady) void refreshMedia();
  startPlaybackProgress();
  if (expanded && activeView === "music" && lyricsFrame === null) {
    lyricsFrame = window.requestAnimationFrame(lyricsAnimationFrame);
  }
}

function stopMediaAnimations() {
  if (lyricsFrame !== null) window.cancelAnimationFrame(lyricsFrame);
  lyricsFrame = null;
  stopPlaybackProgress();
}

async function connectTrayEvents() {
  const listen = window.__TAURI__?.event?.listen;
  if (typeof listen !== "function") return;
  try {
    await listen("aero-pause-changed", async (event) => {
      const paused = Boolean(event?.payload);
      window.clearTimeout(closeTimer);
      runtime.dispatch(paused ? "SUSPEND" : "RESUME");
      island.classList.remove("is-expanded");
      island.classList.add("is-collapsed");
      stopMediaAnimations();

      const fullscreen = runtime.snapshot().fullscreen;
      await callTauri("set_island_visible", { visible: !paused && !fullscreen });
      if (!paused && !fullscreen) await resizeWindow(SIZE.closed);
    });
    await listen("aero-open-settings", async () => {
      runtime.dispatch("RESUME");
      const fullscreen = runtime.snapshot().fullscreen;
      await callTauri("set_island_visible", { visible: !fullscreen });
      if (!fullscreen) showScreen("settings");
    });
  } catch (error) {
    console.warn("Не удалось подключить события системного трея:", error);
  }
}

async function connectPowerEvents() {
  const listen = window.__TAURI__?.event?.listen;
  if (typeof listen !== "function") return;

  try {
    await listen("aero-system-power", async (event) => {
      const action = event?.payload;
      if (action === "suspend") {
        runtime.dispatch("SYSTEM_SUSPEND");
        window.clearTimeout(closeTimer);
        island.classList.remove("is-expanded");
        island.classList.add("is-collapsed");
        stopMediaAnimations();
        await callTauri("set_island_visible", { visible: false });
        return;
      }

      if (action === "resume") {
        runtime.dispatch("SYSTEM_RESUME");
        const fullscreen = Boolean(await callTauri("get_fullscreen_state"));
        runtime.dispatch("FULLSCREEN", { active: fullscreen });
        const state = runtime.snapshot();
        const visible = !state.suspended && !state.fullscreen;
        await callTauri("set_island_visible", { visible });
        if (visible) await resizeWindow(SIZE.closed);
      }
    });
  } catch (error) {
    console.warn("Не удалось подключить обработку сна Windows:", error);
  }
}

async function connectFullscreenEvents() {
  const listen = window.__TAURI__?.event?.listen;
  if (typeof listen !== "function") return;

  const applyFullscreenState = async (active) => {
    runtime.dispatch("FULLSCREEN", { active });
    window.clearTimeout(closeTimer);
    island.classList.remove("is-expanded");
    island.classList.add("is-collapsed");
    stopMediaAnimations();

    const suspended = runtime.snapshot().suspended;
    await callTauri("set_island_visible", { visible: !active && !suspended });
    if (!active && !suspended) await resizeWindow(SIZE.closed);
  };

  try {
    await listen("aero-fullscreen-changed", (event) => {
      void applyFullscreenState(Boolean(event?.payload));
    });

    // Read a snapshot after subscribing so an already-running fullscreen app is not missed.
    const active = await callTauri("get_fullscreen_state");
    await applyFullscreenState(Boolean(active));
  } catch (error) {
    console.warn("Не удалось подключить обнаружение полноэкранных приложений:", error);
  }
}

async function connectMediaEvents() {
  const listen = window.__TAURI__?.event?.listen;
  if (typeof listen === "function") {
    try {
      await listen("media-state-changed", (event) => {
        if (event?.payload) renderMedia(event.payload);
      });
      mediaEventsReady = true;
    } catch (error) {
      console.warn("Не удалось подключить события Windows Media Session:", error);
    }
  } else {
    console.warn("События Tauri недоступны; медиаданные будут обновляться только по запросу.");
  }
  // Initial snapshot closes the race between native monitor startup and JS listener registration.
  await refreshMedia();
}
async function seekMedia(value) {
  if (!currentMedia?.available || !(currentMedia.duration_ms > 0) || currentMedia.can_seek === false) return;
  seekPending = true;
  const position = Math.round(Number(value) / 1000 * currentMedia.duration_ms);
  $("media-current-time").textContent = formatTime(position);
  $("home-current-time").textContent = formatTime(position);
  try { await callTauri("media_seek",{positionMs:position}); }
  catch (error) { console.warn("Перемотка недоступна:",error); }
  window.setTimeout(() => {
    seekPending = false;
    seekDragging = false;
    homeSeekDragging = false;
    void refreshMedia();
  },350);
}

$("home-prev").addEventListener("click", () => runMediaCommand("media_previous"));
$("home-toggle").addEventListener("click", () => runMediaCommand("media_toggle_play_pause"));
$("home-next").addEventListener("click", () => runMediaCommand("media_next"));
$("media-prev").addEventListener("click", () => runMediaCommand("media_previous"));
$("media-toggle-large").addEventListener("click", () => runMediaCommand("media_toggle_play_pause"));
$("media-next").addEventListener("click", () => runMediaCommand("media_next"));
$("media-seek").addEventListener("pointerdown", () => { seekDragging = true; });
$("media-seek").addEventListener("input", (event) => {
  seekDragging = true;
  const position = Number(event.currentTarget.value) / 1000 * (currentMedia?.duration_ms || 0);
  $("media-current-time").textContent = formatTime(position);
});
$("media-seek").addEventListener("change", async (event) => {
  await seekMedia(event.currentTarget.value);
  seekDragging = false;
});
$("media-seek").addEventListener("pointerup", () => { seekDragging = false; });
$("media-seek").addEventListener("blur", () => { seekDragging = false; });
$("home-seek").addEventListener("pointerdown", () => { homeSeekDragging = true; });
$("home-seek").addEventListener("input", (event) => {
  homeSeekDragging = true;
  const progress = Number(event.currentTarget.value) / 10;
  event.currentTarget.style.setProperty("--seek-progress", `${progress}%`);
  const position = Number(event.currentTarget.value) / 1000 * (currentMedia?.duration_ms || 0);
  $("home-current-time").textContent = formatTime(position);
  $("media-current-time").textContent = formatTime(position);
});
$("home-seek").addEventListener("change", async (event) => {
  await seekMedia(event.currentTarget.value);
  homeSeekDragging = false;
});
$("home-seek").addEventListener("pointerup", () => { homeSeekDragging = false; });
$("home-seek").addEventListener("blur", () => { homeSeekDragging = false; });

async function flushVolumeUpdates() {
  if (volumePumpRunning) return;
  volumePumpRunning = true;
  try {
    while (volumePendingValue !== null) {
      const elapsed = performance.now() - volumeLastSentAt;
      const wait = Math.max(0, 90 - elapsed);
      if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
      const value = volumePendingValue;
      volumePendingValue = null;
      try {
        await callTauri("media_set_volume", { volume: value });
        volumeLastSentAt = performance.now();
      } catch (error) {
        console.warn("Не удалось изменить громкость приложения:", error);
        $("media-volume-value").textContent = "Недоступно";
      }
    }
  } finally {
    volumePumpRunning = false;
    if (volumePendingValue !== null) void flushVolumeUpdates();
    else if (!volumeDragging) window.setTimeout(refreshMedia, 180);
  }
}

function queueVolumeUpdate(value) {
  volumePendingValue = Math.max(0, Math.min(1, Number(value)));
  void flushVolumeUpdates();
}

$("media-volume").addEventListener("pointerdown", () => { volumeDragging = true; });
$("media-volume").addEventListener("input", (event) => {
  volumeDragging = true;
  const value = Number(event.currentTarget.value);
  $("media-volume-value").textContent = `${value}%`;
  queueVolumeUpdate(value / 100);
});
$("media-volume").addEventListener("change", (event) => {
  const value = Number(event.currentTarget.value);
  $("media-volume-value").textContent = `${value}%`;
  queueVolumeUpdate(value / 100);
  volumeDragging = false;
});
$("media-volume").addEventListener("pointerup", () => { volumeDragging = false; });
$("media-volume").addEventListener("blur", () => { volumeDragging = false; });

$("media-volume").disabled = true;
$("media-volume-value").textContent = "—";


/* ---------- Системное аудио Windows ---------- */
let systemRadioState = null;
const radioPending = { wifi: null, bluetooth: null };
const radioErrors = { wifi: false, bluetooth: false };
let radioRevision = 0;

function renderRadioTile(kind, enabled) {
  const tile = $(kind === "wifi" ? "wifi-tile" : "bluetooth-tile");
  if (!tile) return;
  const available = typeof enabled === "boolean";
  const pending = radioPending[kind];
  tile.disabled = !available || pending !== null;
  tile.classList.toggle("is-pending", pending !== null);
  tile.setAttribute("aria-busy", String(pending !== null));
  tile.classList.toggle("is-on", available && enabled);
  tile.setAttribute("aria-pressed", String(available && enabled));
  const status = tile.querySelector("small");
  if (status) {
    status.textContent = pending !== null ? (pending ? "Включаю…" : "Выключаю…")
      : radioErrors[kind] ? "Не удалось"
      : !available ? "Недоступен" : (enabled ? "Вкл." : "Выкл.");
  }
}

function renderSystemRadioState(state) {
  systemRadioState = state;
  renderRadioTile("wifi", state?.wifi_enabled);
  renderRadioTile("bluetooth", state?.bluetooth_enabled);
}

async function refreshSystemRadioState() {
  const revision = radioRevision;
  try {
    const state = await callTauri("get_system_radio_state");
    if (revision === radioRevision) renderSystemRadioState(state);
  } catch (error) {
    console.warn("Не удалось получить состояние Wi-Fi/Bluetooth:", error);
    if (revision === radioRevision && !systemRadioState) renderSystemRadioState(null);
  }
}

async function toggleSystemRadio(kind) {
  const key = kind === "wifi" ? "wifi_enabled" : "bluetooth_enabled";
  const current = systemRadioState?.[key];
  if (typeof current !== "boolean" || radioPending[kind] !== null) return;

  const target = !current;
  radioRevision++;
  radioErrors[kind] = false;
  radioPending[kind] = target;
  renderRadioTile(kind, current);
  let actual = current;
  try {
    actual = await callTauri("set_system_radio_state", { kind, enabled: target });
  } catch (error) {
    radioErrors[kind] = true;
    console.warn(`Не удалось переключить ${kind}:`, error);
  } finally {
    radioRevision++;
    radioPending[kind] = null;
    systemRadioState = { ...systemRadioState, [key]: actual };
    renderRadioTile(kind, actual);
    if (actual !== target && !radioErrors[kind]) void refreshSystemRadioState();
  }
}

async function openWindowsSettings(page) {
  try {
    await callTauri("open_system_settings", { page });
  } catch (error) {
    console.warn("Не удалось открыть настройки Windows:", error);
  }
}

function bindRadioTile(kind) {
  const tile = $(kind === "wifi" ? "wifi-tile" : "bluetooth-tile");
  if (!tile) return;
  let holdTimer = null;
  let longPressTriggered = false;

  const cancelHold = () => {
    if (holdTimer !== null) window.clearTimeout(holdTimer);
    holdTimer = null;
  };

  tile.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || tile.disabled) return;
    longPressTriggered = false;
    cancelHold();
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      longPressTriggered = true;
      tile.dataset.longPressTriggered = "true";
      void openWindowsSettings(kind);
    }, 600);
  });
  tile.addEventListener("pointerup", cancelHold);
  tile.addEventListener("pointerleave", cancelHold);
  tile.addEventListener("pointercancel", cancelHold);
  tile.addEventListener("contextmenu", (event) => event.preventDefault());
  tile.addEventListener("click", () => {
    if (longPressTriggered || tile.dataset.longPressTriggered === "true") {
      longPressTriggered = false;
      delete tile.dataset.longPressTriggered;
      return;
    }
    void toggleSystemRadio(kind);
  });
}

bindRadioTile("wifi");
bindRadioTile("bluetooth");
$("display-night-light")?.addEventListener("click", () => {
  void openWindowsSettings("nightlight");
});
void refreshSystemRadioState();

let audioState = null;
const audioSliderTimers = { output: null, input: null };
const audioDragging = { output: false, input: false };

function renderAudioSlider(direction, value) {
  const input = $(direction === "output" ? "system-volume" : "input-volume");
  const label = $(direction === "output" ? "system-volume-value" : "input-volume-value");
  if (!input || !label) return;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    input.disabled = true;
    label.textContent = "—";
    return;
  }
  const normalized = Math.max(0, Math.min(100, Math.round(value * 100)));
  input.disabled = false;
  input.value = String(normalized);
  input.style.setProperty("--volume-progress", `${normalized}%`);
  label.textContent = `${normalized}%`;
}

function renderMuteButton(direction, muted) {
  const button = $(direction === "output" ? "system-mute" : "input-mute");
  if (!button) return;
  const available = typeof muted === "boolean";
  button.disabled = !available;
  button.classList.toggle("is-muted", Boolean(muted));
  button.setAttribute("aria-pressed", String(Boolean(muted)));
  const label = direction === "output"
    ? (muted ? "Включить звук" : "Отключить звук")
    : (muted ? "Включить микрофон" : "Отключить микрофон");
  button.setAttribute("aria-label", label);
  button.title = label;
}

function populateAudioDevices(selectId, devices, selectedId, unavailableLabel) {
  const select = $(selectId);
  if (!select) return;
  const list = Array.isArray(devices) ? devices : [];
  select.replaceChildren();
  if (!list.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = unavailableLabel;
    select.append(option);
    select.disabled = true;
    return;
  }
  for (const device of list) {
    const option = document.createElement("option");
    option.value = device.id;
    option.textContent = device.name || "Аудиоустройство";
    select.append(option);
  }
  if (selectedId && list.some((device) => device.id === selectedId)) {
    select.value = selectedId;
  } else {
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Выбрать устройство…";
    placeholder.selected = true;
    select.prepend(placeholder);
    select.value = "";
  }
  select.disabled = false;
}

function renderAudioState(state) {
  audioState = state;
  if (!state) return;
  if (!audioDragging.output) renderAudioSlider("output", state.output_volume);
  if (!audioDragging.input) renderAudioSlider("input", state.input_volume);
  renderMuteButton("output", state.output_muted);
  renderMuteButton("input", state.input_muted);
  const microphoneTile = $("microphone-tile");
  if (microphoneTile) {
    const microphoneAvailable = typeof state.input_muted === "boolean";
    microphoneTile.disabled = !microphoneAvailable;
    microphoneTile.classList.toggle("is-on", microphoneAvailable && !state.input_muted);
    const status = microphoneTile.querySelector("small");
    if (status) status.textContent = microphoneAvailable ? (state.input_muted ? "Выкл." : "Вкл.") : "Недоступен";
    microphoneTile.setAttribute("aria-pressed", String(microphoneAvailable && !state.input_muted));
  }
  populateAudioDevices("output-device-select", state.output_devices, state.output_device_id, "Нет устройства");
  populateAudioDevices("input-device-select", state.input_devices, state.input_device_id, "Нет микрофона");
}

async function refreshAudioState() {
  try {
    const state = await callTauri("get_audio_state");
    renderAudioState(state);
  } catch (error) {
    console.warn("Не удалось получить состояние аудиоустройств Windows:", error);
    renderAudioSlider("output", null);
    renderAudioSlider("input", null);
    renderMuteButton("output", null);
    renderMuteButton("input", null);
    const microphoneTile = $("microphone-tile");
    if (microphoneTile) {
      microphoneTile.disabled = true;
      const status = microphoneTile.querySelector("small");
      if (status) status.textContent = "Недоступен";
    }
    populateAudioDevices("output-device-select", [], null, "Аудио недоступно");
    populateAudioDevices("input-device-select", [], null, "Микрофон недоступен");
  }
}

async function applyAudioVolume(direction, value) {
  try {
    await callTauri("set_audio_volume", {
      direction,
      volume: Math.max(0, Math.min(1, Number(value) / 100)),
    });
  } catch (error) {
    console.warn("Не удалось изменить громкость:", error);
    const label = $(direction === "output" ? "system-volume-value" : "input-volume-value");
    if (label) label.textContent = "Ошибка";
  }
}

function bindAudioSlider(direction, inputId) {
  const input = $(inputId);
  if (!input) return;
  input.addEventListener("pointerdown", () => { audioDragging[direction] = true; });
  input.addEventListener("input", (event) => {
    audioDragging[direction] = true;
    const value = Number(event.currentTarget.value);
    renderAudioSlider(direction, value / 100);
    window.clearTimeout(audioSliderTimers[direction]);
    audioSliderTimers[direction] = window.setTimeout(() => {
      void applyAudioVolume(direction, value);
    }, 75);
  });
  input.addEventListener("change", (event) => {
    const value = Number(event.currentTarget.value);
    window.clearTimeout(audioSliderTimers[direction]);
    void applyAudioVolume(direction, value).finally(() => {
      audioDragging[direction] = false;
      void refreshAudioState();
    });
  });
  input.addEventListener("pointerup", () => { audioDragging[direction] = false; });
  input.addEventListener("blur", () => { audioDragging[direction] = false; });
}

async function toggleAudioMute(direction) {
  const current = direction === "output" ? audioState?.output_muted : audioState?.input_muted;
  if (typeof current !== "boolean") return;
  const control = direction === "output" ? $("system-mute") : $("input-mute");
  if (control) control.disabled = true;
  try {
    await callTauri("set_audio_mute", { direction, muted: !current });
  } catch (error) {
    console.warn("Не удалось переключить отключение звука:", error);
  }
  await refreshAudioState();
}

async function selectAudioDevice(direction, deviceId) {
  if (!deviceId) return;
  const select = $(direction === "output" ? "output-device-select" : "input-device-select");
  if (select) select.disabled = true;
  try {
    await callTauri("set_default_audio_device", { direction, deviceId });
  } catch (error) {
    console.warn("Не удалось переключить аудиоустройство:", error);
  }
  await refreshAudioState();
}

bindAudioSlider("output", "system-volume");
bindAudioSlider("input", "input-volume");
$("system-mute")?.addEventListener("click", () => { void toggleAudioMute("output"); });
$("input-mute")?.addEventListener("click", () => { void toggleAudioMute("input"); });
$("microphone-tile")?.addEventListener("click", () => { void toggleAudioMute("input"); });
$("output-device-select")?.addEventListener("change", (event) => {
  void selectAudioDevice("output", event.currentTarget.value);
});
$("input-device-select")?.addEventListener("change", (event) => {
  void selectAudioDevice("input", event.currentTarget.value);
});
void refreshAudioState();

window.addEventListener("focus", () => {
  if (!audioDragging.output && !audioDragging.input) void refreshAudioState();

  if (radioPending.wifi === null && radioPending.bluetooth === null) void refreshSystemRadioState();
});


/* ---------- Яркость дисплея Windows ---------- */
let displayMonitors = [];
let selectedDisplayId = null;
let displaySelectionWasManual = false;
let brightnessTimer = null;
let brightnessDragging = false;

function renderDisplayBrightness(monitors) {
  displayMonitors = Array.isArray(monitors) ? monitors : [];
  const select = $("display-monitor-select");
  const slider = $("display-brightness");
  const value = $("display-brightness-value");
  if (!select || !slider || !value) return;

  const previousId = selectedDisplayId || select.value;
  const defaultMonitor = displayMonitors.find((item) => item.primary) || displayMonitors[0];
  select.replaceChildren();
  for (const monitor of displayMonitors) {
    const option = document.createElement("option");
    option.value = monitor.id;
    option.textContent = `${monitor.name || "Монитор"}${monitor.primary ? " · по умолчанию" : ""}`;
    select.append(option);
  }
  if (!displayMonitors.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Нет монитора";
    select.append(option);
    select.disabled = true;
    slider.disabled = true;
    value.textContent = "—";
    selectedDisplayId = null;
    return;
  }

  // On launch (and until the user picks another screen), follow the Windows
  // primary display just like audio controls follow the current default endpoint.
  const previousSelectionIsAvailable = displayMonitors.some((item) => item.id === previousId);
  selectedDisplayId = displaySelectionWasManual && previousSelectionIsAvailable
    ? previousId
    : defaultMonitor.id;
  if (!previousSelectionIsAvailable) displaySelectionWasManual = false;
  select.value = selectedDisplayId;
  select.disabled = displayMonitors.length < 2;
  const active = displayMonitors.find((item) => item.id === selectedDisplayId);
  if (active && !brightnessDragging) {
    const brightness = Math.max(0, Math.min(100, Number(active.brightness) || 0));
    slider.disabled = false;
    slider.value = String(brightness);
    slider.style.setProperty("--volume-progress", `${brightness}%`);
    value.textContent = `${brightness}%`;
  }
}

async function refreshDisplayBrightness() {
  try {
    renderDisplayBrightness(await callTauri("get_display_monitors"));
  } catch (error) {
    console.warn("Не удалось получить яркость монитора:", error);
    renderDisplayBrightness([]);
  }
}

async function applyDisplayBrightness(value) {
  if (!selectedDisplayId) return;
  const brightness = Math.max(0, Math.min(100, Math.round(Number(value))));
  try {
    await callTauri("set_display_brightness", { monitorId: selectedDisplayId, brightness });
    const monitor = displayMonitors.find((item) => item.id === selectedDisplayId);
    if (monitor) monitor.brightness = brightness;
  } catch (error) {
    console.warn("Не удалось изменить яркость:", error);
    $("display-brightness-value").textContent = "Ошибка";
  }
}

$("display-monitor-select")?.addEventListener("change", (event) => {
  selectedDisplayId = event.currentTarget.value;
  displaySelectionWasManual = true;
  renderDisplayBrightness(displayMonitors);
});
$("display-brightness")?.addEventListener("pointerdown", () => { brightnessDragging = true; });
$("display-brightness")?.addEventListener("input", (event) => {
  brightnessDragging = true;
  const value = Number(event.currentTarget.value);
  $("display-brightness-value").textContent = `${value}%`;
  event.currentTarget.style.setProperty("--volume-progress", `${value}%`);
  window.clearTimeout(brightnessTimer);
  brightnessTimer = window.setTimeout(() => { void applyDisplayBrightness(value); }, 80);
});
$("display-brightness")?.addEventListener("change", (event) => {
  window.clearTimeout(brightnessTimer);
  void applyDisplayBrightness(event.currentTarget.value).finally(() => {
    brightnessDragging = false;
    void refreshDisplayBrightness();
  });
});
$("display-brightness")?.addEventListener("pointerup", () => { brightnessDragging = false; });
$("display-brightness")?.addEventListener("blur", () => { brightnessDragging = false; });
void refreshDisplayBrightness();


/* ---------- Фокус-режим Pomodoro ---------- */
(() => {
  const PRESETS = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };
  const KEY = "aero.focus.stats";
  const $f = (id) => document.getElementById(id);
  const ring = $f("focus-progress-ring");
  if (!ring) return;
  const circumference = 2 * Math.PI * 104;
  ring.style.strokeDasharray = String(circumference);
  let mode = "focus", remaining = PRESETS.focus, deadline = 0, ticker = 0, running = false;
  let stats = { day: new Date().toLocaleDateString("en-CA"), minutes: 0, sessions: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved && typeof saved === "object") stats = { ...stats, ...saved };
  } catch {}
  const today = () => new Date().toLocaleDateString("en-CA");
  function syncDay() {
    if (stats.day !== today()) stats = { day: today(), minutes: 0, sessions: 0 };
  }
  function persist() {
    syncDay();
    try { localStorage.setItem(KEY, JSON.stringify(stats)); } catch {}
    $f("focus-today-minutes").textContent = String(stats.minutes);
    $f("focus-today-sessions").textContent = String(stats.sessions);
  }
  function render() {
    const total = PRESETS[mode];
    const left = Math.max(0, Math.ceil(remaining));
    $f("focus-clock").textContent = String(Math.floor(left / 60)).padStart(2, "0") + ":" + String(left % 60).padStart(2, "0");
    $f("focus-state-label").textContent = mode === "focus" ? "Время сосредоточиться" : mode === "short" ? "Небольшой перерыв" : "Время отдохнуть";
    $f("focus-session-count").textContent = "Сессия " + (stats.sessions + 1);
    $f("focus-start").textContent = running ? "Пауза" : remaining < total ? "Продолжить" : mode === "focus" ? "Начать фокус" : "Начать перерыв";
    ring.style.strokeDashoffset = String(circumference * (1 - left / total));
    document.querySelectorAll("[data-focus-mode]").forEach((button) => {
      const active = button.dataset.focusMode === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
      button.disabled = running;
    });
  }
  function stopTicker() {
    window.clearInterval(ticker);
    ticker = 0;
  }
  function complete() {
    running = false;
    stopTicker();
    remaining = 0;
    if (mode === "focus") {
      syncDay();
      stats.minutes += PRESETS.focus / 60;
      stats.sessions += 1;
      persist();
      $f("focus-hint").textContent = "Отличная работа! Сделай паузу — ты её заслужил.";
      $f("focus-mascot-message").textContent = "Ура! Ещё одна сессия позади. Горжусь тобой!";
      window.AeroMascots?.react?.("dance", 4200);
    } else {
      $f("focus-hint").textContent = "Перерыв завершён. Готов вернуться к задачам?";
      $f("focus-mascot-message").textContent = "Ты восстановил силы. Поехали дальше!";
      window.AeroMascots?.react?.("hello", 1800);
    }
    render();
  }
  function tick() {
    remaining = Math.max(0, (deadline - Date.now()) / 1000);
    if (remaining <= 0) complete();
    else render();
  }
  function startPause() {
    if (running) {
      remaining = Math.max(0, (deadline - Date.now()) / 1000);
      running = false;
      stopTicker();
      $f("focus-hint").textContent = "Таймер на паузе. Можно продолжить в любой момент.";
    } else {
      if (remaining <= 0) remaining = PRESETS[mode];
      running = true;
      deadline = Date.now() + remaining * 1000;
      ticker = window.setInterval(tick, 250);
      $f("focus-hint").textContent = mode === "focus" ? "Не отвлекайся — Aero следит за временем." : "Отдохни немного, скоро продолжим.";
      $f("focus-mascot-message").textContent = mode === "focus" ? "Я буду тихонько поддерживать тебя." : "Отдыхай, я присмотрю за временем.";
      window.AeroMascots?.react?.(mode === "focus" ? "look" : "sleep", 1600);
    }
    render();
  }
  function reset() {
    running = false;
    stopTicker();
    remaining = PRESETS[mode];
    $f("focus-hint").textContent = "Убери лишнее и спокойно займись одной задачей.";
    render();
  }
  document.querySelectorAll("[data-focus-mode]").forEach((button) => button.addEventListener("click", () => {
    if (running) return;
    mode = button.dataset.focusMode;
    remaining = PRESETS[mode];
    $f("focus-hint").textContent = mode === "focus" ? "Убери лишнее и спокойно займись одной задачей." : "Небольшой отдых поможет сохранить концентрацию.";
    render();
  }));
  $f("focus-start").addEventListener("click", startPause);
  $f("focus-reset").addEventListener("click", reset);
  document.addEventListener("visibilitychange", () => {
    if (running && !document.hidden) tick();
  });
  const mascot = $f("focus-mascot");
  const renderFocusMascot = () => { if (mascot && window.AeroMascots?.preview) mascot.innerHTML = window.AeroMascots.preview(window.AeroMascots.get()); };
  window.addEventListener("load", renderFocusMascot, { once: true });
  renderFocusMascot();
  persist();
  render();
})();

/* ---------- Запуск ---------- */
drawPanda(false);
blinkLoop();
tick();
weather();
void connectMediaEvents();
void connectTrayEvents();
void connectFullscreenEvents();
void connectPowerEvents();
window.setInterval(weather, 20 * 60 * 1000);
