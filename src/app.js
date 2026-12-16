const { invoke } = window.__TAURI__.core;
const $ = (id) => document.getElementById(id);
const island = $("island");
const SIZE = { closed: [340, 64], open: [440, 188] };

/* ---------- Панда (пиксель-арт) ---------- */
const PANDA = [
  "KK........KK", "KKK......KKK", ".WWWWWWWWWW.", "WWWWWWWWWWWW",
  "WWKKWWWWKKWW", "WWKKWWWWKKWW", "WWWWWKKWWWWW", "WWWWWWWWWWWW",
  ".WWWWWWWWWW.", "..WWWWWWWW..",
];
const COLORS = { K: "#23232c", W: "#f4f4f7" };
function drawPanda(blink) {
  let r = "";
  PANDA.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === ".") return;
    if (blink && y === 5 && c === "K") c = "W";
    r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${COLORS[c]}"/>`;
  }));
  $("panda").innerHTML = `<svg viewBox="0 0 12 10">${r}</svg>`;
}
function blinkLoop() {
  setTimeout(() => { drawPanda(true); setTimeout(() => { drawPanda(false); blinkLoop(); }, 140); }, 3500 + Math.random() * 4000);
}

/* ---------- Время (обновление раз в минуту) ---------- */
function tick() {
  const d = new Date();
  $("time").textContent = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  $("bigdate").textContent = d.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  setTimeout(tick, (60 - d.getSeconds()) * 1000 - d.getMilliseconds() + 50);
}

/* ---------- Погода (Open-Meteo, раз в 20 минут) ---------- */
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
  if (code >= 51 && code <= 67 || code >= 80 && code <= 82) return ["rain", "Дождь"];
  if (code >= 71 && code <= 77 || code === 85 || code === 86) return ["snow", "Снег"];
  if (code >= 95) return ["rain", "Гроза"];
  return ["cloud", "Облачно"];
}
async function location() {
  try { const c = JSON.parse(localStorage.getItem("loc")); if (c) return c; } catch {}
  let loc = { lat: 51.66, lon: 39.2, city: "Воронеж" };
  try {
    const r = await (await fetch("https://ipwho.is/?lang=ru")).json();
    if (r.success) loc = { lat: r.latitude, lon: r.longitude, city: r.city };
  } catch {}
  try { localStorage.setItem("loc", JSON.stringify(loc)); } catch {}
  return loc;
}
async function weather() {
  try {
    const { lat, lon, city } = await location();
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`;
    const c = (await (await fetch(u)).json()).current;
    const [icon, text] = describe(c.weather_code);
    $("wicon").innerHTML = ICONS[icon];
    $("temp").textContent = `${Math.round(c.temperature_2m)}°`;
    $("wdesc").textContent = `${text}, ощущается как ${Math.round(c.apparent_temperature)}°`;
    $("city").textContent = city;
  } catch { $("wdesc").textContent = "Нет связи с погодой"; }
}

/* ---------- Раскрытие острова ---------- */
let open = false, closeTimer = null, resizeTimer = null;
async function expand() {
  clearTimeout(closeTimer); clearTimeout(resizeTimer);
  if (open) return;
  open = true;
  await invoke("resize_island", { w: SIZE.open[0], h: SIZE.open[1] });
  island.classList.add("open");
}
function collapse() {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    open = false;
    island.classList.remove("open");
    resizeTimer = setTimeout(() => { if (!open) invoke("resize_island", { w: SIZE.closed[0], h: SIZE.closed[1] }); }, 420);
  }, 250);
}
document.addEventListener("mouseenter", expand);
document.addEventListener("mouseleave", collapse);
island.addEventListener("mouseenter", expand);

/* ---------- Цвет акцента, автозапуск, выход ---------- */
const SWATCHES = ["#ffc83d", "#6aa8ff", "#b784ff", "#47d18c", "#ff6b8b", "#ff8a3d"];
function setAccent(c) {
  document.documentElement.style.setProperty("--accent", c);
  try { localStorage.setItem("accent", c); } catch {}
  document.querySelectorAll("#swatches button").forEach((b) => b.classList.toggle("on", b.dataset.c === c));
}
SWATCHES.forEach((c) => {
  const b = document.createElement("button");
  b.type = "button"; b.dataset.c = c; b.style.setProperty("--c", c); b.title = c;
  b.addEventListener("click", () => setAccent(c));
  $("swatches").appendChild(b);
});
setAccent(localStorage.getItem("accent") || SWATCHES[0]);

invoke("get_autostart").then((v) => ($("auto").checked = v)).catch(() => {});
$("auto").addEventListener("change", (e) => invoke("set_autostart", { enabled: e.target.checked }).catch(() => (e.target.checked = !e.target.checked)));
$("quit").addEventListener("click", () => invoke("quit_app"));

drawPanda(false); blinkLoop(); tick(); weather(); setInterval(weather, 20 * 60 * 1000);
