const invoke = window.__TAURI__?.core?.invoke;
const $ = (id) => document.getElementById(id);
const island = $("island");
const SIZE = { closed: [340, 64], open: [440, 310] };

function callTauri(command, args) {
  if (typeof invoke !== "function") {
    return Promise.reject(new Error("Tauri API недоступен"));
  }
  return invoke(command, args);
}

/* ---------- Панда и моргание ---------- */
const PANDA = [
  "KK........KK", "KKK......KKK", ".WWWWWWWWWW.", "WWWWWWWWWWWW",
  "WWKKWWWWKKWW", "WWKKWWWWKKWW", "WWWWWKKWWWWW", "WWWWWWWWWWWW",
  ".WWWWWWWWWW.", "..WWWWWWWW..",
];
const COLORS = { K: "#23232c", W: "#f4f4f7" };

function drawPanda(blink = false) {
  const panda = $("panda");
  if (!panda) return;

  let pixels = "";
  PANDA.forEach((row, y) => {
    [...row].forEach((pixel, x) => {
      if (pixel === ".") return;
      const color = blink && y === 5 && pixel === "K" ? "W" : pixel;
      pixels += `<rect x="${x}" y="${y}" width="1" height="1" fill="${COLORS[color]}"/>`;
    });
  });
  panda.innerHTML = `<svg viewBox="0 0 12 10" role="img" aria-label="Панда" focusable="false">${pixels}</svg>`;
}

function blinkLoop() {
  window.setTimeout(() => {
    drawPanda(true);
    window.setTimeout(() => {
      drawPanda(false);
      blinkLoop();
    }, 140);
  }, 3500 + Math.random() * 4000);
}

/* ---------- Время ---------- */
function tick() {
  const date = new Date();
  $("time").textContent = date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  $("bigdate").textContent = date.toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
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
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Погода: HTTP ${response.status}`);
    const current = (await response.json()).current;
    if (!current) throw new Error("Сервис не вернул текущую погоду");

    const [icon, description] = describe(current.weather_code);
    $("wicon").innerHTML = ICONS[icon];
    $("temp").textContent = `${Math.round(current.temperature_2m)}°`;
    $("wdesc").textContent = `${description}, ощущается как ${Math.round(current.apparent_temperature)}°`;
    $("city").textContent = city;
  } catch (error) {
    $("wdesc").textContent = "Нет связи с погодой";
    console.warn("Не удалось обновить погоду:", error);
  }
}

/* ---------- Раскрытие острова ---------- */
let expanded = false;
let closeTimer = null;
let resizeTimer = null;
let resizeRequest = 0;

async function resizeWindow(size) {
  const request = ++resizeRequest;
  try {
    await callTauri("resize_island", { w: size[0], h: size[1] });
  } catch (error) {
    console.error("Не удалось изменить размер острова:", error);
  }
  return request === resizeRequest;
}

function expand() {
  window.clearTimeout(closeTimer);
  window.clearTimeout(resizeTimer);
  if (expanded) return;

  expanded = true;
  island.classList.add("open");
  void resizeWindow(SIZE.open);
  startMediaPolling();
}

function collapse() {
  window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => {
    expanded = false;
    island.classList.remove("open");
    stopMediaPolling();

    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (!expanded) void resizeWindow(SIZE.closed);
    }, 400);
  }, 220);
}

island.addEventListener("pointerenter", expand);
island.addEventListener("pointerleave", collapse);

/* ---------- Цвет акцента, автозапуск и выход ---------- */
const SWATCHES = ["#ffc83d", "#6aa8ff", "#b784ff", "#47d18c", "#ff6b8b", "#ff8a3d"];

function setAccent(color) {
  document.documentElement.style.setProperty("--accent", color);
  try { localStorage.setItem("accent", color); } catch {}
  document.querySelectorAll("#swatches button").forEach((button) => {
    button.classList.toggle("on", button.dataset.c === color);
  });
}

SWATCHES.forEach((color) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.c = color;
  button.style.setProperty("--c", color);
  button.title = color;
  button.setAttribute("aria-label", `Цвет акцента ${color}`);
  button.addEventListener("click", () => setAccent(color));
  $("swatches").appendChild(button);
});

let savedAccent = SWATCHES[0];
try { savedAccent = localStorage.getItem("accent") || SWATCHES[0]; } catch {}
setAccent(SWATCHES.includes(savedAccent) ? savedAccent : SWATCHES[0]);

callTauri("get_autostart")
  .then((enabled) => { $("auto").checked = Boolean(enabled); })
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


/* ---------- Системный музыкальный плеер Windows ---------- */
let mediaPoll = null;
let mediaBusy = false;

function setMediaControlsEnabled(enabled) {
  ["media-prev", "media-toggle", "media-next"].forEach((id) => {
    const button = $(id);
    if (button) button.disabled = !enabled;
  });
}

function formatMediaSource(source) {
  const id = String(source || "").toLowerCase();

  if (id.includes("yandexmusic") || id.includes("music.yandex") || id.includes("yandex.music")) {
    return "Яндекс Музыка";
  }
  if (id.includes("spotify")) return "Spotify";
  if (id.includes("youtube")) return "YouTube Music";
  if (id.includes("msedge") || id.includes("microsoft-edge")) return "Microsoft Edge";
  if (id.includes("chrome")) return "Google Chrome";
  if (id.includes("firefox")) return "Mozilla Firefox";
  if (id.includes("yandex")) return "Яндекс Браузер";
  if (id.includes("brave")) return "Brave";
  if (id.includes("opera")) return "Opera";
  if (id.includes("vlc")) return "VLC media player";
  if (id.includes("aimp")) return "AIMP";
  if (id.includes("foobar")) return "foobar2000";
  if (id.includes("musicbee")) return "MusicBee";
  if (id.includes("winamp")) return "Winamp";

  return source || "Windows media session";
}

function renderMedia(state) {
  const available = Boolean(state?.available);
  $("media-title").textContent = available && state.title ? state.title : "Нет активного воспроизведения";
  $("media-artist").textContent = available
    ? (state.artist || "Неизвестный исполнитель")
    : "Запусти музыку в приложении";
  $("media-app").textContent = available ? formatMediaSource(state.app) : "Ожидание медиасессии Windows";
  $("media-toggle").textContent = state?.playing ? "Ⅱ" : "▶";
  $("media-toggle").setAttribute(
    "aria-label",
    state?.playing ? "Поставить на паузу" : "Продолжить воспроизведение"
  );
  setMediaControlsEnabled(available);
}

async function refreshMedia() {
  if (mediaBusy) return;
  mediaBusy = true;
  try {
    const state = await callTauri("get_media_state");
    renderMedia(state);
  } catch (error) {
    $("media-title").textContent = "Плеер недоступен";
    $("media-artist").textContent = "Не удалось получить медиасессию";
    $("media-app").textContent = "";
    setMediaControlsEnabled(false);
    console.warn("Не удалось получить состояние плеера:", error);
  } finally {
    mediaBusy = false;
  }
}

async function runMediaCommand(command) {
  try {
    await callTauri(command);
    window.setTimeout(refreshMedia, 350);
  } catch (error) {
    console.warn("Команда музыкального плеера не выполнена:", error);
    window.setTimeout(refreshMedia, 350);
  }
}

function startMediaPolling() {
  window.clearInterval(mediaPoll);
  void refreshMedia();
  mediaPoll = window.setInterval(refreshMedia, 3000);
}

function stopMediaPolling() {
  window.clearInterval(mediaPoll);
  mediaPoll = null;
}

$("media-prev").addEventListener("click", () => runMediaCommand("media_previous"));
$("media-toggle").addEventListener("click", () => runMediaCommand("media_toggle_play_pause"));
$("media-next").addEventListener("click", () => runMediaCommand("media_next"));

/* ---------- Запуск ---------- */
drawPanda(false);
blinkLoop();
tick();
weather();
window.setInterval(weather, 20 * 60 * 1000);
