use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize};

/// Показывает или прячет прозрачный слой поверх рабочего стола (снег, салют).
/// Слой растягивается на основной монитор и пропускает все клики сквозь себя.
#[tauri::command]
pub fn stage_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("stage")
        .ok_or_else(|| "окно stage не найдено".to_string())?;
    if !visible {
        return win.hide().map_err(|e| e.to_string());
    }
    if let Ok(Some(monitor)) = win.primary_monitor() {
        let pos = monitor.position();
        let size = monitor.size();
        win.set_position(PhysicalPosition::new(pos.x, pos.y))
            .map_err(|e| e.to_string())?;
        // На 1 пиксель ниже монитора, чтобы Windows не считала слой «полноэкранным приложением».
        win.set_size(PhysicalSize::new(size.width, size.height.saturating_sub(1)))
            .map_err(|e| e.to_string())?;
    }
    win.set_ignore_cursor_events(true)
        .map_err(|e| e.to_string())?;
    win.show().map_err(|e| e.to_string())
}
