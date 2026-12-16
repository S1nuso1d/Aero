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
