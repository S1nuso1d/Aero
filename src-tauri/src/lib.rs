use serde::Serialize;
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, WebviewWindow};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

/// Центрирует окно по горизонтали на основном мониторе с небольшим отступом сверху.
fn center_top(win: &WebviewWindow, width: f64) -> Result<(), String> {
    let monitor = win
        .primary_monitor()
        .map_err(|error| error.to_string())?;

    if let Some(monitor) = monitor {
        let scale = monitor.scale_factor();
        let monitor_position = monitor.position();
        let monitor_size = monitor.size();

        let window_width = (width * scale).round() as i32;
        let x = monitor_position.x + (monitor_size.width as i32 - window_width) / 2;
        let y = monitor_position.y + (8.0 * scale).round() as i32;

        win.set_position(PhysicalPosition::new(x, y))
            .map_err(|error| error.to_string())?;
    }

    Ok(())
}

#[tauri::command]
fn resize_island(app: AppHandle, w: f64, h: f64) -> Result<(), String> {
    if !w.is_finite() || !h.is_finite() || w <= 0.0 || h <= 0.0 {
        return Err("Размеры окна должны быть положительными числами".into());
    }

    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Главное окно не найдено".to_string())?;

    win.set_size(LogicalSize::new(w, h))
        .map_err(|error| error.to_string())?;

    center_top(&win, w)
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable()
    } else {
        manager.disable()
    }
    .map_err(|error| error.to_string())
}


#[derive(Clone, Serialize)]
struct MediaState {
    available: bool,
    title: String,
    artist: String,
    app: String,
    playing: bool,
}

impl MediaState {
    fn unavailable() -> Self {
        Self {
            available: false,
            title: String::new(),
            artist: String::new(),
            app: String::new(),
            playing: false,
        }
    }
}

#[cfg(target_os = "windows")]
mod media {
    use super::MediaState;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Win32::System::WinRT::{
        RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED,
    };

    struct WinRtGuard;

    impl WinRtGuard {
        fn new() -> Result<Self, String> {
            unsafe { RoInitialize(RO_INIT_MULTITHREADED) }
                .ok()
                .map_err(|error| format!("Не удалось инициализировать Windows Runtime: {error}"))?;
            Ok(Self)
        }
    }

    impl Drop for WinRtGuard {
        fn drop(&mut self) {
            unsafe { RoUninitialize() };
        }
    }

    fn with_current_session<T>(
        action: impl FnOnce(&GlobalSystemMediaTransportControlsSession) -> Result<T, String>,
    ) -> Result<T, String> {
        let _runtime = WinRtGuard::new()?;
        let manager = futures::executor::block_on(async {
            GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.await
        })
        .map_err(|error: windows::core::Error| error.to_string())?;
        let session = manager.GetCurrentSession().map_err(|error| error.to_string())?;
        action(&session)
    }

    pub fn state() -> Result<MediaState, String> {
        match with_current_session(|session| {
            let properties = futures::executor::block_on(async {
                session.TryGetMediaPropertiesAsync()?.await
            })
            .map_err(|error: windows::core::Error| error.to_string())?;
            let playback = session.GetPlaybackInfo().map_err(|error| error.to_string())?;
            let status = playback.PlaybackStatus().map_err(|error| error.to_string())?;

            Ok(MediaState {
                available: true,
                title: properties.Title().map(|value| value.to_string()).unwrap_or_default(),
                artist: properties.Artist().map(|value| value.to_string()).unwrap_or_default(),
                app: session.SourceAppUserModelId().map(|value| value.to_string()).unwrap_or_default(),
                playing: status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing,
            })
        }) {
            Ok(state) => Ok(state),
            Err(_) => Ok(MediaState::unavailable()),
        }
    }

    pub fn command(action: &str) -> Result<(), String> {
        with_current_session(|session| {
            let operation = match action {
                "toggle" => session.TryTogglePlayPauseAsync(),
                "next" => session.TrySkipNextAsync(),
                "previous" => session.TrySkipPreviousAsync(),
                _ => return Err("Неизвестная команда плеера".into()),
            }
            .map_err(|error| error.to_string())?;

            let accepted = futures::executor::block_on(operation)
                .map_err(|error| error.to_string())?;
            if accepted {
                Ok(())
            } else {
                Err("Медиаприложение отклонило команду".into())
            }
        })
    }
}

#[tauri::command]
fn get_media_state() -> Result<MediaState, String> {
    #[cfg(target_os = "windows")]
    {
        return std::thread::spawn(media::state)
            .join()
            .map_err(|_| "Поток чтения медиасессии завершился аварийно".to_string())?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(MediaState::unavailable())
    }
}

#[tauri::command]
fn media_toggle_play_pause() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return std::thread::spawn(|| media::command("toggle"))
            .join()
            .map_err(|_| "Поток управления плеером завершился аварийно".to_string())?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Управление медиасессиями доступно только в Windows".into())
    }
}

#[tauri::command]
fn media_next() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return std::thread::spawn(|| media::command("next"))
            .join()
            .map_err(|_| "Поток управления плеером завершился аварийно".to_string())?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Управление медиасессиями доступно только в Windows".into())
    }
}

#[tauri::command]
fn media_previous() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return std::thread::spawn(|| media::command("previous"))
            .join()
            .map_err(|_| "Поток управления плеером завершился аварийно".to_string())?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Управление медиасессиями доступно только в Windows".into())
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler(tauri::generate_handler![
            resize_island,
            get_autostart,
            set_autostart,
            get_media_state,
            media_toggle_play_pause,
            media_next,
            media_previous,
            quit_app
        ])
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = center_top(&win, 340.0);
                win.show()?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Ошибка запуска Visual Winda");
}
