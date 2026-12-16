# Visual Winda — этап 1 (остров: панда, время, погода)

## Что нужно один раз
1. Node.js 18+ — https://nodejs.org
2. Rust — https://rustup.rs (при установке согласитесь на «Visual Studio C++ Build Tools»)
3. WebView2 (на Windows 10/11 уже есть)

## Запуск
```
npm install
npm run tauri icon app-icon.png   # создаст иконки приложения
npm run tauri dev                 # запуск для разработки
npm run tauri build               # установщик в src-tauri/target/release/bundle
```

## Как работает
- Наведите мышь на остров, он раскрывается: дата, погода, цвет акцента, автозапуск, выход.
- Время обновляется раз в минуту, погода раз в 20 минут (Open-Meteo, без ключа).
- Город определяется по IP один раз. Чтобы задать свой, в консоли окна: `localStorage.setItem("loc", JSON.stringify({lat:51.66, lon:39.2, city:"Воронеж"}))`.
