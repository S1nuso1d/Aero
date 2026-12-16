# Aero

Информационный остров для Windows на Tauri 2.

## Возможности

### Остров
- Векторная панда с мягкой анимацией моргания.
- Часы, дата и текущая погода.
- Плавное раскрытие при наведении и автоматическое сворачивание.
- Настраиваемый цвет акцента.
- Управление автозапуском и выходом из приложения.

### Музыкальный модуль
- Получает название, исполнителя, альбом, обложку и статус воспроизведения через Windows Global System Media Transport Controls (SMTC).
- Поддерживает приложения и браузеры, которые публикуют Windows media session: Spotify, Яндекс Музыка, YouTube Music в браузере, Edge, Chrome, Firefox и другие совместимые плееры.
- Компактный режим: обложка текущего трека и анимированный эквалайзер; если обложки нет, показывается иконка ноты.
- Раскрытый режим: прогресс воспроизведения, перемотка, предыдущий/следующий трек и одна общая кнопка play/pause.
- Информацию о треке можно свернуть отдельной кнопкой; панель регулировки громкости по умолчанию скрыта и открывается по запросу.
- Громкость текущего приложения изменяется во время перетаскивания ползунка через Windows Core Audio. Aero не переключается на системную громкость, если не может однозначно сопоставить приложение с его аудиосессией.
- Синхронизированные и обычные тексты через бесплатный LRCLIB.
- Подсветка текущей строки и индикатор времени обновляются во время воспроизведения, без ожидания следующего обновления метаданных.
- Локальный ограниченный кэш текстов в профиле WebView2.

### Ограничения интеграции
- SMTC и Core Audio зависят от того, какие данные публикует конкретный плеер и как он создаёт аудиосессии Windows.
- Для приложений без SMTC метаданные и транспортное управление через универсальный модуль недоступны.
- Отдельная громкость может быть недоступна для приложений, которые нельзя надёжно сопоставить с Core Audio session. В таком случае общая громкость Windows не изменяется.
- Наличие текста в LRCLIB зависит от каталога сервиса; для части треков синхронизированные строки могут отсутствовать.

## Требования

1. Windows 10 версии 1809 или новее.
2. Node.js 18+ — https://nodejs.org
3. Rust — https://rustup.rs (при установке согласитесь на «Visual Studio C++ Build Tools»).
4. WebView2 (обычно уже установлен в Windows 10/11).

## Запуск

```powershell
npm install
npm run tauri dev
```

Сборка установщика:

```powershell
npm run tauri build
```

Установщик появится в `src-tauri/target/release/bundle`.

## Погода и местоположение

Погода берётся из Open-Meteo без API-ключа. Город определяется по IP один раз и кэшируется локально.

Чтобы задать местоположение вручную, выполни в консоли WebView:

```js
localStorage.setItem("loc", JSON.stringify({
  lat: 51.66,
  lon: 39.2,
  city: "Воронеж"
}));
```


## Aero desktop interface

The current desktop layout follows the two visual references in `docs/ideas`:
- **Home**: system-control overview, compact now-playing card, weather, tools and accent palette.
- **Music**: dedicated playback card and synchronized lyrics panel.
- The top navigation switches between Home, Music, Tools and Settings.
- Windows SMTC metadata, playback controls, seek, per-app volume, lyrics lookup, weather and autostart remain connected to their existing implementations.

The Wi-Fi, Bluetooth, VPN, microphone, power and other quick-setting tiles are currently visual placeholders. They are not wired to Windows system APIs yet.

### Pull and run after GitHub updates (PowerShell)

```powershell
cd C:\Project\Visual-Winda
git switch feature/media-player-experience
git pull origin feature/media-player-experience
npm install
npm run tauri dev
```
