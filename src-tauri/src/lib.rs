use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

mod stage;

#[derive(Clone, Debug, Serialize, PartialEq)]
struct WindowBounds {
    id: i64,
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
    changed: bool,
}

/// Центрирует окно по горизонтали на основном мониторе с небольшим отступом сверху.
fn center_top(win: &WebviewWindow, width: f64) -> Result<(), String> {
    let monitor = win.primary_monitor().map_err(|error| error.to_string())?;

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
    album: String,
    app: String,
    playing: bool,
    duration_ms: i64,
    position_ms: i64,
    can_seek: bool,
    artwork_data_url: Option<String>,
    volume: Option<f32>,
}

#[derive(Clone, Serialize)]
struct DisplayMonitor {
    id: String,
    name: String,
    brightness: u32,
    primary: bool,
}

#[derive(Clone, Serialize)]
struct SystemRadioState {
    wifi_enabled: Option<bool>,
    bluetooth_enabled: Option<bool>,
}

#[cfg(target_os = "windows")]
mod system_radios {
    use super::SystemRadioState;
    use windows::Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState};
    use windows::Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED};

    fn with_winrt<T>(action: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
        unsafe {
            RoInitialize(RO_INIT_MULTITHREADED)
                .map_err(|error| format!("Не удалось инициализировать Windows Runtime: {error}"))?;
            let result = action();
            RoUninitialize();
            result
        }
    }

    fn radios() -> Result<Vec<Radio>, String> {
        let collection = Radio::GetRadiosAsync()
            .map_err(|error| format!("Не удалось получить радиомодули Windows: {error}"))?
            .join()
            .map_err(|error| format!("Не удалось завершить поиск радиомодулей: {error}"))?;

        let count = collection
            .Size()
            .map_err(|error| format!("Не удалось прочитать список радиомодулей: {error}"))?;
        let mut result = Vec::with_capacity(count as usize);
        for index in 0..count {
            result.push(
                collection
                    .GetAt(index)
                    .map_err(|error| format!("Не удалось получить радиомодуль: {error}"))?,
            );
        }
        Ok(result)
    }

    fn kind_enabled(items: &[Radio], kind: RadioKind) -> Result<Option<bool>, String> {
        let mut found = false;
        let mut enabled = false;
        for radio in items {
            if radio.Kind().map_err(|error| error.to_string())? != kind {
                continue;
            }
            let state = radio.State().map_err(|error| error.to_string())?;
            if state == RadioState::Disabled || state == RadioState::Unknown {
                continue;
            }
            found = true;
            enabled |= state == RadioState::On;
        }
        Ok(if found { Some(enabled) } else { None })
    }

    pub fn get_state() -> Result<SystemRadioState, String> {
        with_winrt(|| {
            let items = radios()?;
            Ok(SystemRadioState {
                wifi_enabled: kind_enabled(&items, RadioKind::WiFi)?,
                bluetooth_enabled: kind_enabled(&items, RadioKind::Bluetooth)?,
            })
        })
    }

    pub fn set_state(kind_name: &str, enabled: bool) -> Result<bool, String> {
        with_winrt(|| {
            let kind = match kind_name {
                "wifi" => RadioKind::WiFi,
                "bluetooth" => RadioKind::Bluetooth,
                _ => return Err("Неизвестный тип радиомодуля".into()),
            };

            let access = Radio::RequestAccessAsync()
                .map_err(|error| format!("Не удалось запросить разрешение Windows: {error}"))?
                .join()
                .map_err(|error| format!("Не удалось получить разрешение Windows: {error}"))?;
            if access != RadioAccessStatus::Allowed {
                return Err("Windows не разрешила Aero управлять радиомодулями".into());
            }

            let items = radios()?;
            let mut changed = 0usize;
            for radio in &items {
                if radio.Kind().map_err(|error| error.to_string())? != kind {
                    continue;
                }
                let current = radio.State().map_err(|error| error.to_string())?;
                if current == RadioState::Disabled || current == RadioState::Unknown {
                    continue;
                }
                let target = if enabled {
                    RadioState::On
                } else {
                    RadioState::Off
                };
                if current == target {
                    changed += 1;
                    continue;
                }
                let result = radio
                    .SetStateAsync(target)
                    .map_err(|error| format!("Не удалось отправить команду радиомодулю: {error}"))?
                    .join()
                    .map_err(|error| {
                        format!("Не удалось изменить состояние радиомодуля: {error}")
                    })?;
                if result != RadioAccessStatus::Allowed {
                    return Err(
                        "Windows или аппаратный переключатель запретили изменение состояния".into(),
                    );
                }
                changed += 1;
            }

            if changed == 0 {
                return Err("Подходящий радиомодуль не найден или отключён аппаратно".into());
            }
            kind_enabled(&items, kind)?.ok_or_else(|| "Радиомодуль стал недоступен".to_string())
        })
    }
}

#[cfg(not(target_os = "windows"))]
mod system_radios {
    use super::SystemRadioState;
    pub fn get_state() -> Result<SystemRadioState, String> {
        Err("Управление радиомодулями доступно только в Windows".into())
    }
    pub fn set_state(_kind: &str, _enabled: bool) -> Result<bool, String> {
        Err("Управление радиомодулями доступно только в Windows".into())
    }
}

#[tauri::command]
async fn get_system_radio_state() -> Result<SystemRadioState, String> {
    tauri::async_runtime::spawn_blocking(system_radios::get_state)
        .await
        .map_err(|error| format!("Поток чтения состояния радиомодулей завершился: {error}"))?
}

#[tauri::command]
async fn set_system_radio_state(kind: String, enabled: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || system_radios::set_state(&kind, enabled))
        .await
        .map_err(|error| format!("Поток изменения состояния радиомодулей завершился: {error}"))?
}

#[derive(Clone, Serialize)]
struct AudioDevice {
    id: String,
    name: String,
    is_default: bool,
}

#[derive(Clone, Serialize)]
struct AudioState {
    output_volume: Option<f32>,
    output_muted: Option<bool>,
    input_volume: Option<f32>,
    input_muted: Option<bool>,
    output_device_id: Option<String>,
    input_device_id: Option<String>,
    output_devices: Vec<AudioDevice>,
    input_devices: Vec<AudioDevice>,
}

impl MediaState {
    fn unavailable() -> Self {
        Self {
            available: false,
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            app: String::new(),
            playing: false,
            duration_ms: 0,
            position_ms: 0,
            can_seek: false,
            artwork_data_url: None,
            volume: None,
        }
    }
}

#[cfg(target_os = "windows")]
mod media {
    use super::MediaState;
    use base64::engine::general_purpose::STANDARD as BASE64;
    use base64::Engine as _;
    use std::sync::{Mutex, OnceLock};
    use tauri::{AppHandle, Emitter};
    use windows::core::{Interface, GUID, PWSTR};
    use windows::Foundation::TypedEventHandler;
    use windows::Media::Control::{
        CurrentSessionChangedEventArgs, GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionMediaProperties,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus, MediaPropertiesChangedEventArgs,
        PlaybackInfoChangedEventArgs, SessionsChangedEventArgs, TimelinePropertiesChangedEventArgs,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::Media::Audio::{
        eMultimedia, eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
        ISimpleAudioVolume, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED};

    struct WinRtGuard;

    impl WinRtGuard {
        fn new() -> Result<Self, String> {
            unsafe { RoInitialize(RO_INIT_MULTITHREADED) }
                .map_err(|error| format!("Не удалось инициализировать Windows Runtime: {error}"))?;
            Ok(Self)
        }
    }

    impl Drop for WinRtGuard {
        fn drop(&mut self) {
            unsafe { RoUninitialize() };
        }
    }

    static ART_CACHE: OnceLock<Mutex<Option<(String, Option<String>)>>> = OnceLock::new();

    fn artwork_data_url(
        properties: &GlobalSystemMediaTransportControlsSessionMediaProperties,
        cache_key: &str,
    ) -> Option<String> {
        let cache = ART_CACHE.get_or_init(|| Mutex::new(None));
        if let Ok(guard) = cache.lock() {
            // Cache only successfully decoded artwork. A temporary missing thumbnail
            // must not become a permanent negative cache entry for the whole track.
            if let Some((key, Some(value))) = guard.as_ref() {
                if key == cache_key {
                    return Some(value.clone());
                }
            }
        }

        let artwork = (|| {
            let reference = properties.Thumbnail().ok()?;
            let stream = reference.OpenReadAsync().ok()?.join().ok()?;
            let size = stream.Size().ok()?;
            if size == 0 || size > 5 * 1024 * 1024 {
                return None;
            }

            let input = stream.GetInputStreamAt(0).ok()?;
            let reader = DataReader::CreateDataReader(&input).ok()?;
            let loaded = reader.LoadAsync(size as u32).ok()?.join().ok()?;
            if loaded == 0 {
                return None;
            }

            let mut bytes = vec![0_u8; loaded as usize];
            reader.ReadBytes(&mut bytes).ok()?;
            if bytes.is_empty() {
                return None;
            }

            let content_type = stream.ContentType().ok()?.to_string();
            let mime_type = if content_type.starts_with("image/") {
                content_type
            } else {
                "image/jpeg".to_string()
            };

            Some(format!("data:{mime_type};base64,{}", BASE64.encode(bytes)))
        })();

        if let Some(value) = artwork.as_ref() {
            if let Ok(mut guard) = cache.lock() {
                *guard = Some((cache_key.to_string(), Some(value.clone())));
            }
        }
        artwork
    }

    fn audio_session_volume(source_app_id: &str) -> Option<ISimpleAudioVolume> {
        let source = source_app_id.to_lowercase();
        let process_hint = if source.contains("spotify") {
            "spotify"
        } else if source.contains("yandex") {
            "yandex"
        } else if source.contains("msedge")
            || source.contains("microsoftedge")
            || source.contains("microsoft-edge")
        {
            "msedge"
        } else if source.contains("chrome") || source.contains("google") {
            "chrome"
        } else if source.contains("firefox") {
            "firefox"
        } else if source.contains("brave") {
            "brave"
        } else if source.contains("opera") {
            "opera"
        } else if source.contains("vlc") {
            "vlc"
        } else if source.contains("aimp") {
            "aimp"
        } else if source.contains("foobar") {
            "foobar"
        } else if source.contains("musicbee") {
            "musicbee"
        } else {
            return None;
        };

        unsafe {
            let device_enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let device = device_enumerator
                .GetDefaultAudioEndpoint(eRender, eMultimedia)
                .ok()?;
            let manager: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None).ok()?;
            let sessions = manager.GetSessionEnumerator().ok()?;
            let count = sessions.GetCount().ok()?;

            for index in 0..count {
                let session = match sessions.GetSession(index) {
                    Ok(value) => value,
                    Err(_) => continue,
                };
                let control = match session.cast::<IAudioSessionControl2>() {
                    Ok(value) => value,
                    Err(_) => continue,
                };
                let process_id = match control.GetProcessId() {
                    Ok(value) if value != 0 => value,
                    _ => continue,
                };

                let process =
                    match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process_id) {
                        Ok(value) => value,
                        Err(_) => continue,
                    };
                let mut path = vec![0u16; 32_768];
                let mut length = path.len() as u32;
                let query_result = QueryFullProcessImageNameW(
                    process,
                    PROCESS_NAME_WIN32,
                    PWSTR(path.as_mut_ptr()),
                    &mut length,
                );
                let _ = CloseHandle(process);
                if query_result.is_err() {
                    continue;
                }

                let executable = String::from_utf16_lossy(&path[..length as usize]).to_lowercase();
                if executable.contains(process_hint) {
                    if let Ok(volume) = control.cast::<ISimpleAudioVolume>() {
                        return Some(volume);
                    }
                }
            }
        }
        None
    }

    pub fn set_current_volume(level: f32) -> Result<(), String> {
        if !level.is_finite() {
            return Err("Громкость должна быть числом".into());
        }
        let level = level.clamp(0.0, 1.0);
        with_current_session(|session| {
            let source_app_id = session
                .SourceAppUserModelId()
                .map_err(|error| error.to_string())?
                .to_string();
            let volume = audio_session_volume(&source_app_id).ok_or_else(|| {
                "Не удалось сопоставить медиаплеер с отдельной аудиосессией Windows".to_string()
            })?;
            let event_context = GUID::from_u128(0);
            unsafe { volume.SetMasterVolume(level, &event_context) }
                .map_err(|error| error.to_string())
        })
    }

    fn with_current_session<T>(
        action: impl FnOnce(&GlobalSystemMediaTransportControlsSession) -> Result<T, String>,
    ) -> Result<T, String> {
        let _runtime = WinRtGuard::new()?;
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .map_err(|error| error.to_string())?
            .join()
            .map_err(|error| error.to_string())?;
        let session = manager
            .GetCurrentSession()
            .map_err(|error| error.to_string())?;
        action(&session)
    }

    pub fn state() -> Result<MediaState, String> {
        match with_current_session(|session| {
            let properties = session
                .TryGetMediaPropertiesAsync()
                .map_err(|error| error.to_string())?
                .join()
                .map_err(|error| error.to_string())?;
            let playback = session
                .GetPlaybackInfo()
                .map_err(|error| error.to_string())?;
            let status = playback
                .PlaybackStatus()
                .map_err(|error| error.to_string())?;
            let timeline = session.GetTimelineProperties().ok();
            let start = timeline
                .as_ref()
                .and_then(|value| value.StartTime().ok())
                .map(|value| value.Duration)
                .unwrap_or(0);
            let end = timeline
                .as_ref()
                .and_then(|value| value.EndTime().ok())
                .map(|value| value.Duration)
                .unwrap_or(0);
            let position = timeline
                .as_ref()
                .and_then(|value| value.Position().ok())
                .map(|value| value.Duration)
                .unwrap_or(start);
            let min_seek = timeline
                .as_ref()
                .and_then(|value| value.MinSeekTime().ok())
                .map(|value| value.Duration)
                .unwrap_or(start);
            let max_seek = timeline
                .as_ref()
                .and_then(|value| value.MaxSeekTime().ok())
                .map(|value| value.Duration)
                .unwrap_or(end);

            let title = properties
                .Title()
                .map(|value| value.to_string())
                .unwrap_or_default();
            let artist = properties
                .Artist()
                .map(|value| value.to_string())
                .unwrap_or_default();
            let album = properties
                .AlbumTitle()
                .map(|value| value.to_string())
                .unwrap_or_default();
            let app = session
                .SourceAppUserModelId()
                .map(|value| value.to_string())
                .unwrap_or_default();
            let cache_key = format!("{title}|{artist}|{album}|{app}");
            let artwork = artwork_data_url(&properties, &cache_key);
            let volume = audio_session_volume(&app)
                .and_then(|value| unsafe { value.GetMasterVolume().ok() });

            Ok(MediaState {
                available: true,
                title,
                artist,
                album,
                app,
                playing: status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing,
                duration_ms: ((end - start).max(0)) / 10_000,
                position_ms: ((position - start).max(0)) / 10_000,
                can_seek: max_seek > min_seek,
                artwork_data_url: artwork,
                volume,
            })
        }) {
            Ok(state) => Ok(state),
            Err(_) => Ok(MediaState::unavailable()),
        }
    }

    pub fn monitor(app: AppHandle) -> Result<(), String> {
        use std::sync::mpsc;

        let _runtime = WinRtGuard::new()?;
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .map_err(|error| error.to_string())?
            .join()
            .map_err(|error| error.to_string())?;
        let (sender, receiver) = mpsc::channel::<bool>();

        // true: current session/list changed; false: metadata, playback or timeline changed.
        let current_sender = sender.clone();
        let current_handler: TypedEventHandler<
            GlobalSystemMediaTransportControlsSessionManager,
            CurrentSessionChangedEventArgs,
        > = TypedEventHandler::new(move |_, _| {
            let _ = current_sender.send(true);
            Ok(())
        });
        manager
            .CurrentSessionChanged(&current_handler)
            .map_err(|error| error.to_string())?;

        let sessions_sender = sender.clone();
        let sessions_handler: TypedEventHandler<
            GlobalSystemMediaTransportControlsSessionManager,
            SessionsChangedEventArgs,
        > = TypedEventHandler::new(move |_, _| {
            let _ = sessions_sender.send(true);
            Ok(())
        });
        manager
            .SessionsChanged(&sessions_handler)
            .map_err(|error| error.to_string())?;

        loop {
            let mut subscriptions = None;
            if let Ok(session) = manager.GetCurrentSession() {
                let media_sender = sender.clone();
                let media_handler: TypedEventHandler<
                    GlobalSystemMediaTransportControlsSession,
                    MediaPropertiesChangedEventArgs,
                > = TypedEventHandler::new(move |_, _| {
                    let _ = media_sender.send(false);
                    Ok(())
                });
                let media_token = session
                    .MediaPropertiesChanged(&media_handler)
                    .map_err(|error| error.to_string())?;

                let playback_sender = sender.clone();
                let playback_handler: TypedEventHandler<
                    GlobalSystemMediaTransportControlsSession,
                    PlaybackInfoChangedEventArgs,
                > = TypedEventHandler::new(move |_, _| {
                    let _ = playback_sender.send(false);
                    Ok(())
                });
                let playback_token = session
                    .PlaybackInfoChanged(&playback_handler)
                    .map_err(|error| error.to_string())?;

                let timeline_sender = sender.clone();
                let timeline_handler: TypedEventHandler<
                    GlobalSystemMediaTransportControlsSession,
                    TimelinePropertiesChangedEventArgs,
                > = TypedEventHandler::new(move |_, _| {
                    let _ = timeline_sender.send(false);
                    Ok(())
                });
                let timeline_token = session
                    .TimelinePropertiesChanged(&timeline_handler)
                    .map_err(|error| error.to_string())?;

                subscriptions = Some((session, media_token, playback_token, timeline_token));
            }

            let snapshot = state().unwrap_or_else(|_| MediaState::unavailable());
            let _ = app.emit("media-state-changed", snapshot);

            loop {
                match receiver.recv() {
                    Ok(true) => break,
                    Ok(false) => {
                        let snapshot = state().unwrap_or_else(|_| MediaState::unavailable());
                        let _ = app.emit("media-state-changed", snapshot);
                    }
                    Err(_) => return Ok(()),
                }
            }

            if let Some((session, media_token, playback_token, timeline_token)) = subscriptions {
                let _ = session.RemoveMediaPropertiesChanged(media_token);
                let _ = session.RemovePlaybackInfoChanged(playback_token);
                let _ = session.RemoveTimelinePropertiesChanged(timeline_token);
            }
        }
    }

    pub fn seek(position_ms: i64) -> Result<(), String> {
        if position_ms < 0 {
            return Err("Позиция перемотки не может быть отрицательной".into());
        }
        with_current_session(|session| {
            let timeline = session
                .GetTimelineProperties()
                .map_err(|error| error.to_string())?;
            let start = timeline
                .StartTime()
                .map_err(|error| error.to_string())?
                .Duration;
            let min = timeline
                .MinSeekTime()
                .map_err(|error| error.to_string())?
                .Duration;
            let max = timeline
                .MaxSeekTime()
                .map_err(|error| error.to_string())?
                .Duration;
            if max <= min {
                return Err("Текущий плеер не поддерживает перемотку".into());
            }
            let requested = start.saturating_add(position_ms.saturating_mul(10_000));
            let target = requested.clamp(min, max);
            let accepted = session
                .TryChangePlaybackPositionAsync(target)
                .map_err(|error| error.to_string())?
                .join()
                .map_err(|error| error.to_string())?;
            if accepted {
                Ok(())
            } else {
                Err("Плеер отклонил перемотку".into())
            }
        })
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

            let accepted = operation.join().map_err(|error| error.to_string())?;
            if accepted {
                Ok(())
            } else {
                Err("Медиаприложение отклонило команду".into())
            }
        })
    }
}

#[cfg(target_os = "windows")]
mod system_power {
    use std::ffi::c_void;
    use std::sync::{
        atomic::{AtomicPtr, Ordering},
        Mutex, OnceLock,
    };
    use tauri::{AppHandle, Emitter};
    use windows::Win32::Foundation::HANDLE;

    const DEVICE_NOTIFY_CALLBACK_FLAG: u32 = 0x0000_0002;
    const PBT_APMSUSPEND_VALUE: u32 = 0x0004;
    const PBT_APMRESUMESUSPEND_VALUE: u32 = 0x0007;
    const PBT_APMRESUMEAUTOMATIC_VALUE: u32 = 0x0012;

    type PowerCallback = unsafe extern "system" fn(
        context: *const c_void,
        event_type: u32,
        setting: *const c_void,
    ) -> u32;

    #[repr(C)]
    struct DeviceNotifySubscribeParameters {
        callback: Option<PowerCallback>,
        context: *mut c_void,
    }

    #[link(name = "PowrProf")]
    unsafe extern "system" {
        fn PowerRegisterSuspendResumeNotification(
            flags: u32,
            recipient: HANDLE,
            registration_handle: *mut *mut c_void,
        ) -> u32;
    }

    static APP: OnceLock<Mutex<Option<AppHandle>>> = OnceLock::new();
    static REGISTRATION: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());

    unsafe extern "system" fn on_power_event(
        _context: *const c_void,
        event_type: u32,
        _setting: *const c_void,
    ) -> u32 {
        let action = match event_type {
            PBT_APMSUSPEND_VALUE => "suspend",
            PBT_APMRESUMEAUTOMATIC_VALUE | PBT_APMRESUMESUSPEND_VALUE => "resume",
            _ => return 0,
        };

        if let Some(app) = APP
            .get()
            .and_then(|slot| slot.lock().ok().and_then(|guard| guard.clone()))
        {
            let _ = app.emit("aero-system-power", action);
        }
        0
    }

    pub fn start(app: AppHandle) -> Result<(), String> {
        *APP.get_or_init(|| Mutex::new(None))
            .lock()
            .map_err(|_| "Не удалось сохранить обработчик питания Windows".to_string())? =
            Some(app);

        let parameters = Box::new(DeviceNotifySubscribeParameters {
            callback: Some(on_power_event),
            context: std::ptr::null_mut(),
        });
        let parameters_ptr = Box::into_raw(parameters);
        let mut registration_handle = std::ptr::null_mut();

        let result = unsafe {
            PowerRegisterSuspendResumeNotification(
                DEVICE_NOTIFY_CALLBACK_FLAG,
                HANDLE(parameters_ptr as *mut c_void),
                &mut registration_handle,
            )
        };

        if result != 0 {
            unsafe {
                drop(Box::from_raw(parameters_ptr));
            }
            return Err(format!(
                "Windows не зарегистрировала события сна/пробуждения (код {result})"
            ));
        }

        // Keep the callback parameters and registration alive until process exit.
        REGISTRATION.store(registration_handle, Ordering::Release);
        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
mod system_power {
    use tauri::AppHandle;
    pub fn start(_app: AppHandle) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(target_os = "windows")]
mod system_audio {
    #![allow(non_snake_case)]

    use super::{AudioDevice, AudioState};
    use std::ffi::c_void;
    use windows::core::{interface, IUnknown, IUnknown_Vtbl, GUID, HRESULT, PCWSTR};
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        eCapture, eCommunications, eConsole, eMultimedia, eRender, EDataFlow, ERole, IMMDevice,
        IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::StructuredStorage::PropVariantToStringWithDefault;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED, STGM_READ,
    };

    const CLSID_POLICY_CONFIG_CLIENT: GUID =
        GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

    // Windows does not publish a supported API for changing the default endpoint.
    // This long-standing COM interface is isolated here so it can be replaced if needed.
    #[interface("f8679f50-850a-41cf-9c72-430f290290c8")]
    unsafe trait IPolicyConfig: IUnknown {
        unsafe fn GetMixFormat(&self, id: PCWSTR, format: *mut *mut c_void) -> HRESULT;
        unsafe fn GetDeviceFormat(&self, id: PCWSTR, def: i32, format: *mut *mut c_void)
            -> HRESULT;
        unsafe fn ResetDeviceFormat(&self, id: PCWSTR) -> HRESULT;
        unsafe fn SetDeviceFormat(&self, id: PCWSTR, end: *mut c_void, mix: *mut c_void)
            -> HRESULT;
        unsafe fn GetProcessingPeriod(
            &self,
            id: PCWSTR,
            def: i32,
            default_period: *mut i64,
            min_period: *mut i64,
        ) -> HRESULT;
        unsafe fn SetProcessingPeriod(&self, id: PCWSTR, period: *mut i64) -> HRESULT;
        unsafe fn GetShareMode(&self, id: PCWSTR, mode: *mut c_void) -> HRESULT;
        unsafe fn SetShareMode(&self, id: PCWSTR, mode: *mut c_void) -> HRESULT;
        unsafe fn GetPropertyValue(
            &self,
            id: PCWSTR,
            key: *const c_void,
            value: *mut c_void,
        ) -> HRESULT;
        unsafe fn SetPropertyValue(
            &self,
            id: PCWSTR,
            key: *const c_void,
            value: *mut c_void,
        ) -> HRESULT;
        unsafe fn SetDefaultEndpoint(&self, id: PCWSTR, role: ERole) -> HRESULT;
        unsafe fn SetEndpointVisibility(&self, id: PCWSTR, visible: i32) -> HRESULT;
    }

    fn with_com<T>(action: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .map_err(|error| format!("Не удалось инициализировать Windows Audio: {error}"))?;
            let result = action();
            CoUninitialize();
            result
        }
    }

    fn enumerator() -> Result<IMMDeviceEnumerator, String> {
        unsafe {
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|error| format!("Не удалось получить список аудиоустройств: {error}"))
        }
    }

    fn device_id(device: &IMMDevice) -> Result<String, String> {
        unsafe {
            let id = device.GetId().map_err(|error| error.to_string())?;
            let value = id.to_string().map_err(|error| error.to_string())?;
            CoTaskMemFree(Some(id.0 as *const c_void));
            Ok(value)
        }
    }

    fn device_name(device: &IMMDevice) -> String {
        unsafe {
            let Ok(store) = device.OpenPropertyStore(STGM_READ) else {
                return "Аудиоустройство".into();
            };
            let Ok(value) = store.GetValue(&PKEY_Device_FriendlyName) else {
                return "Аудиоустройство".into();
            };
            PropVariantToStringWithDefault(&value, PCWSTR::null())
                .to_string()
                .unwrap_or_else(|_| "Аудиоустройство".into())
        }
    }

    fn endpoint_volume(device: &IMMDevice) -> Result<IAudioEndpointVolume, String> {
        unsafe {
            device
                .Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
                .map_err(|error| error.to_string())
        }
    }

    fn default_device(enumerator: &IMMDeviceEnumerator, flow: EDataFlow) -> Option<IMMDevice> {
        unsafe { enumerator.GetDefaultAudioEndpoint(flow, eMultimedia).ok() }
    }

    fn list_devices(
        enumerator: &IMMDeviceEnumerator,
        flow: EDataFlow,
        default_id: Option<&str>,
    ) -> Result<Vec<AudioDevice>, String> {
        unsafe {
            let collection = enumerator
                .EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE)
                .map_err(|error| error.to_string())?;
            let count = collection.GetCount().map_err(|error| error.to_string())?;
            let mut devices = Vec::with_capacity(count as usize);
            for index in 0..count {
                let device = collection.Item(index).map_err(|error| error.to_string())?;
                let id = device_id(&device)?;
                devices.push(AudioDevice {
                    name: device_name(&device),
                    is_default: default_id == Some(id.as_str()),
                    id,
                });
            }
            Ok(devices)
        }
    }

    fn endpoint_snapshot(
        device: Option<&IMMDevice>,
    ) -> (Option<f32>, Option<bool>, Option<String>) {
        let Some(device) = device else {
            return (None, None, None);
        };
        let id = device_id(device).ok();
        let Ok(volume) = endpoint_volume(device) else {
            return (None, None, id);
        };
        unsafe {
            (
                volume.GetMasterVolumeLevelScalar().ok(),
                volume.GetMute().ok().map(|value| value.as_bool()),
                id,
            )
        }
    }

    pub fn get_audio_state() -> Result<AudioState, String> {
        with_com(|| {
            let enumerator = enumerator()?;
            let output = default_device(&enumerator, eRender);
            let input = default_device(&enumerator, eCapture);
            let (output_volume, output_muted, output_device_id) =
                endpoint_snapshot(output.as_ref());
            let (input_volume, input_muted, input_device_id) = endpoint_snapshot(input.as_ref());
            let output_devices = list_devices(&enumerator, eRender, output_device_id.as_deref())?;
            let input_devices = list_devices(&enumerator, eCapture, input_device_id.as_deref())?;
            Ok(AudioState {
                output_volume,
                output_muted,
                input_volume,
                input_muted,
                output_device_id,
                input_device_id,
                output_devices,
                input_devices,
            })
        })
    }

    fn flow_from_direction(direction: &str) -> Result<EDataFlow, String> {
        match direction {
            "output" => Ok(eRender),
            "input" => Ok(eCapture),
            _ => Err("Неизвестное направление аудио".into()),
        }
    }

    pub fn set_volume(direction: &str, level: f32) -> Result<(), String> {
        if !level.is_finite() {
            return Err("Громкость должна быть числом от 0 до 1".into());
        }
        let flow = flow_from_direction(direction)?;
        with_com(|| {
            let enumerator = enumerator()?;
            let device = unsafe { enumerator.GetDefaultAudioEndpoint(flow, eMultimedia) }
                .map_err(|error| error.to_string())?;
            let endpoint = endpoint_volume(&device)?;
            unsafe {
                endpoint
                    .SetMasterVolumeLevelScalar(level.clamp(0.0, 1.0), std::ptr::null())
                    .map_err(|error| error.to_string())
            }
        })
    }

    pub fn set_mute(direction: &str, muted: bool) -> Result<(), String> {
        let flow = flow_from_direction(direction)?;
        with_com(|| {
            let enumerator = enumerator()?;
            let device = unsafe { enumerator.GetDefaultAudioEndpoint(flow, eMultimedia) }
                .map_err(|error| error.to_string())?;
            let endpoint = endpoint_volume(&device)?;
            unsafe {
                endpoint
                    .SetMute(muted, std::ptr::null())
                    .map_err(|error| error.to_string())
            }
        })
    }

    pub fn set_default_device(direction: &str, device_id: &str) -> Result<(), String> {
        let flow = flow_from_direction(direction)?;
        with_com(|| {
            let enumerator = enumerator()?;
            let devices = list_devices(&enumerator, flow, None)?;
            if !devices.iter().any(|device| device.id == device_id) {
                return Err("Выбранное аудиоустройство больше недоступно".into());
            }
            let policy: IPolicyConfig = unsafe {
                CoCreateInstance(&CLSID_POLICY_CONFIG_CLIENT, None, CLSCTX_ALL).map_err(
                    |error| format!("Windows не разрешила сменить устройство вывода: {error}"),
                )?
            };
            let wide: Vec<u16> = device_id.encode_utf16().chain(std::iter::once(0)).collect();
            for role in [eConsole, eMultimedia, eCommunications] {
                unsafe {
                    policy
                        .SetDefaultEndpoint(PCWSTR(wide.as_ptr()), role)
                        .ok()
                        .map_err(|error| {
                            format!("Не удалось назначить аудиоустройство по умолчанию: {error}")
                        })?;
                }
            }
            Ok(())
        })
    }
}

#[cfg(not(target_os = "windows"))]
mod system_audio {
    use super::AudioState;
    pub fn get_audio_state() -> Result<AudioState, String> {
        Err("Управление аудиоустройствами доступно только в Windows".into())
    }
    pub fn set_volume(_direction: &str, _level: f32) -> Result<(), String> {
        Err("Управление громкостью доступно только в Windows".into())
    }
    pub fn set_mute(_direction: &str, _muted: bool) -> Result<(), String> {
        Err("Управление звуком доступно только в Windows".into())
    }
    pub fn set_default_device(_direction: &str, _device_id: &str) -> Result<(), String> {
        Err("Переключение аудиоустройств доступно только в Windows".into())
    }
}

#[cfg(target_os = "windows")]
mod display_brightness {
    use super::DisplayMonitor;
    use serde::{Deserialize, Serialize};
    use std::ffi::c_void;
    use std::ptr::{null, null_mut};
    use wmi::WMIConnection;

    #[repr(C)]
    struct NativeRect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    #[repr(C)]
    struct NativeMonitorInfo {
        cb_size: u32,
        rc_monitor: NativeRect,
        rc_work: NativeRect,
        flags: u32,
    }

    #[repr(C)]
    struct PhysicalMonitor {
        handle: *mut c_void,
        description: [u16; 128],
    }

    #[link(name = "user32")]
    extern "system" {
        fn EnumDisplayMonitors(
            hdc: *mut c_void,
            clip: *const NativeRect,
            callback: Option<
                unsafe extern "system" fn(*mut c_void, *mut c_void, *mut NativeRect, isize) -> i32,
            >,
            data: isize,
        ) -> i32;
        fn GetMonitorInfoW(monitor: *mut c_void, info: *mut NativeMonitorInfo) -> i32;
    }

    #[link(name = "dxva2")]
    extern "system" {
        fn GetNumberOfPhysicalMonitorsFromHMONITOR(monitor: *mut c_void, count: *mut u32) -> i32;
        fn GetPhysicalMonitorsFromHMONITOR(
            monitor: *mut c_void,
            count: u32,
            physical: *mut PhysicalMonitor,
        ) -> i32;
        fn GetMonitorBrightness(
            monitor: *mut c_void,
            minimum: *mut u32,
            current: *mut u32,
            maximum: *mut u32,
        ) -> i32;
        fn SetMonitorBrightness(monitor: *mut c_void, brightness: u32) -> i32;
        fn DestroyPhysicalMonitors(count: u32, physical: *mut PhysicalMonitor) -> i32;
    }

    unsafe extern "system" fn collect_monitor(
        monitor: *mut c_void,
        _hdc: *mut c_void,
        _rect: *mut NativeRect,
        data: isize,
    ) -> i32 {
        if !monitor.is_null() {
            let handles = &mut *(data as *mut Vec<*mut c_void>);
            handles.push(monitor);
        }
        1
    }

    fn logical_monitors() -> Result<Vec<*mut c_void>, String> {
        let mut handles = Vec::<*mut c_void>::new();
        let result = unsafe {
            EnumDisplayMonitors(
                null_mut(),
                null(),
                Some(collect_monitor),
                &mut handles as *mut _ as isize,
            )
        };
        if result == 0 {
            return Err("Windows не удалось перечислить подключённые мониторы".into());
        }
        Ok(handles)
    }

    unsafe fn physical_monitors(monitor: *mut c_void) -> Option<Vec<PhysicalMonitor>> {
        let mut count = 0u32;
        if GetNumberOfPhysicalMonitorsFromHMONITOR(monitor, &mut count) == 0 || count == 0 {
            return None;
        }
        let mut items: Vec<PhysicalMonitor> = std::iter::repeat_with(|| PhysicalMonitor {
            handle: null_mut(),
            description: [0; 128],
        })
        .take(count as usize)
        .collect();
        if GetPhysicalMonitorsFromHMONITOR(monitor, count, items.as_mut_ptr()) == 0 {
            return None;
        }
        Some(items)
    }

    fn description(value: &[u16; 128]) -> String {
        let end = value
            .iter()
            .position(|unit| *unit == 0)
            .unwrap_or(value.len());
        let name = String::from_utf16_lossy(&value[..end]).trim().to_string();
        if name.is_empty() {
            "Монитор".into()
        } else {
            name
        }
    }

    #[derive(Deserialize)]
    #[serde(rename = "WmiMonitorBrightness")]
    #[serde(rename_all = "PascalCase")]
    struct WmiMonitorBrightness {
        active: bool,
        instance_name: String,
        current_brightness: u8,
    }

    #[derive(Deserialize)]
    #[serde(rename = "WmiMonitorBrightnessMethods")]
    #[serde(rename_all = "PascalCase")]
    struct WmiMonitorBrightnessMethods {
        active: bool,
        instance_name: String,
        #[serde(rename = "__Path")]
        path: String,
    }

    #[derive(Serialize)]
    #[serde(rename_all = "PascalCase")]
    struct WmiSetBrightnessInput {
        timeout: u32,
        brightness: u8,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct WmiSetBrightnessOutput {
        return_value: u32,
    }

    fn internal_monitors() -> Result<Vec<DisplayMonitor>, String> {
        let connection = WMIConnection::with_namespace_path("ROOT\\WMI").map_err(|error| {
            format!("Не удалось подключиться к WMI для встроенного экрана: {error}")
        })?;
        let brightness: Vec<WmiMonitorBrightness> = connection
            .query()
            .map_err(|error| format!("Не удалось прочитать яркость встроенного экрана: {error}"))?;
        let methods: Vec<WmiMonitorBrightnessMethods> = connection.query().map_err(|error| {
            format!("Не удалось получить управление яркостью встроенного экрана: {error}")
        })?;

        let mut result = Vec::new();
        for (index, monitor) in brightness
            .into_iter()
            .filter(|item| item.active)
            .enumerate()
        {
            if methods
                .iter()
                .any(|method| method.active && method.instance_name == monitor.instance_name)
            {
                result.push(DisplayMonitor {
                    id: format!("wmi:{}", monitor.instance_name),
                    name: format!("Встроенный экран {}", index + 1),
                    brightness: (monitor.current_brightness as u32).min(100),
                    primary: false,
                });
            }
        }
        Ok(result)
    }

    fn set_internal_brightness(instance_name: &str, value: u32) -> Result<(), String> {
        let connection = WMIConnection::with_namespace_path("ROOT\\WMI")
            .map_err(|error| format!("Не удалось подключиться к WMI: {error}"))?;
        let methods: Vec<WmiMonitorBrightnessMethods> = connection
            .query()
            .map_err(|error| format!("Не удалось получить управление яркостью: {error}"))?;
        let method = methods
            .iter()
            .find(|item| item.active && item.instance_name == instance_name)
            .ok_or_else(|| "Встроенный экран больше не доступен".to_string())?;

        let output: WmiSetBrightnessOutput = connection
            .exec_instance_method::<WmiMonitorBrightnessMethods, _>(
                &method.path,
                "WmiSetBrightness",
                WmiSetBrightnessInput {
                    timeout: 1,
                    brightness: value.min(100) as u8,
                },
            )
            .map_err(|error| {
                format!("Windows не смогла изменить яркость встроенного экрана: {error}")
            })?;

        if output.return_value == 0 {
            Ok(())
        } else {
            Err(format!(
                "WMI отклонил изменение яркости (код {})",
                output.return_value
            ))
        }
    }

    pub fn get_monitors() -> Result<Vec<DisplayMonitor>, String> {
        let handles = logical_monitors()?;
        let mut result = Vec::new();

        for (display_index, handle) in handles.into_iter().enumerate() {
            unsafe {
                let mut monitor_info = NativeMonitorInfo {
                    cb_size: std::mem::size_of::<NativeMonitorInfo>() as u32,
                    rc_monitor: NativeRect {
                        left: 0,
                        top: 0,
                        right: 0,
                        bottom: 0,
                    },
                    rc_work: NativeRect {
                        left: 0,
                        top: 0,
                        right: 0,
                        bottom: 0,
                    },
                    flags: 0,
                };
                let is_primary =
                    GetMonitorInfoW(handle, &mut monitor_info) != 0 && monitor_info.flags & 1 != 0;
                let Some(mut physical) = physical_monitors(handle) else {
                    continue;
                };
                for (physical_index, item) in physical.iter().enumerate() {
                    let (mut minimum, mut current, mut maximum) = (0u32, 0u32, 0u32);
                    if GetMonitorBrightness(item.handle, &mut minimum, &mut current, &mut maximum)
                        != 0
                        && maximum > minimum
                    {
                        let brightness = (((current.saturating_sub(minimum)) as f64
                            / (maximum - minimum) as f64)
                            * 100.0)
                            .round() as u32;
                        result.push(DisplayMonitor {
                            id: format!("{display_index}:{physical_index}"),
                            name: description(&item.description),
                            brightness: brightness.min(100),
                            primary: is_primary,
                        });
                    }
                }
                let _ = DestroyPhysicalMonitors(physical.len() as u32, physical.as_mut_ptr());
            }
        }

        let mut internal = internal_monitors().unwrap_or_default();
        if result.is_empty() {
            if let Some(first) = internal.first_mut() {
                first.primary = true;
            }
        }
        result.extend(internal);
        Ok(result)
    }

    pub fn set_brightness(id: &str, value: u32) -> Result<(), String> {
        if let Some(instance_name) = id.strip_prefix("wmi:") {
            return set_internal_brightness(instance_name, value);
        }
        let mut parts = id.split(':');
        let display_index: usize = parts
            .next()
            .and_then(|part| part.parse().ok())
            .ok_or_else(|| "Некорректный идентификатор монитора".to_string())?;
        let physical_index: usize = parts
            .next()
            .and_then(|part| part.parse().ok())
            .ok_or_else(|| "Некорректный идентификатор монитора".to_string())?;
        if parts.next().is_some() {
            return Err("Некорректный идентификатор монитора".into());
        }

        let handles = logical_monitors()?;
        let handle = *handles
            .get(display_index)
            .ok_or_else(|| "Монитор больше не подключён".to_string())?;
        unsafe {
            let mut physical = physical_monitors(handle)
                .ok_or_else(|| "Не удалось получить физический монитор".to_string())?;
            let Some(item) = physical.get(physical_index) else {
                let _ = DestroyPhysicalMonitors(physical.len() as u32, physical.as_mut_ptr());
                return Err("Физический монитор больше недоступен".into());
            };

            let (mut minimum, mut current, mut maximum) = (0u32, 0u32, 0u32);
            let result =
                if GetMonitorBrightness(item.handle, &mut minimum, &mut current, &mut maximum) == 0
                    || maximum <= minimum
                {
                    Err("Монитор не поддерживает управление яркостью через DDC/CI".to_string())
                } else {
                    let target = minimum
                        + (((maximum - minimum) as f64 * value.min(100) as f64 / 100.0).round()
                            as u32);
                    if SetMonitorBrightness(item.handle, target) == 0 {
                        Err(
                            "Монитор отклонил команду изменения яркости. Проверьте поддержку DDC/CI"
                                .to_string(),
                        )
                    } else {
                        Ok(())
                    }
                };
            let _ = DestroyPhysicalMonitors(physical.len() as u32, physical.as_mut_ptr());
            result
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod display_brightness {
    use super::DisplayMonitor;
    pub fn get_monitors() -> Result<Vec<DisplayMonitor>, String> {
        Err("Управление яркостью доступно только в Windows".into())
    }
    pub fn set_brightness(_id: &str, _value: u32) -> Result<(), String> {
        Err("Управление яркостью доступно только в Windows".into())
    }
}

#[tauri::command]
fn get_display_monitors() -> Result<Vec<DisplayMonitor>, String> {
    std::thread::spawn(display_brightness::get_monitors)
        .join()
        .map_err(|_| "Поток обнаружения мониторов завершился аварийно".to_string())?
}

#[tauri::command]
fn set_display_brightness(monitor_id: String, brightness: u32) -> Result<(), String> {
    std::thread::spawn(move || display_brightness::set_brightness(&monitor_id, brightness))
        .join()
        .map_err(|_| "Поток изменения яркости завершился аварийно".to_string())?
}

#[tauri::command]
fn get_audio_state() -> Result<AudioState, String> {
    std::thread::spawn(system_audio::get_audio_state)
        .join()
        .map_err(|_| "Поток чтения аудиоустройств завершился аварийно".to_string())?
}

#[tauri::command]
fn set_audio_volume(direction: String, volume: f32) -> Result<(), String> {
    std::thread::spawn(move || system_audio::set_volume(&direction, volume))
        .join()
        .map_err(|_| "Поток изменения громкости завершился аварийно".to_string())?
}

#[tauri::command]
fn set_audio_mute(direction: String, muted: bool) -> Result<(), String> {
    std::thread::spawn(move || system_audio::set_mute(&direction, muted))
        .join()
        .map_err(|_| "Поток отключения звука завершился аварийно".to_string())?
}

#[tauri::command]
fn set_default_audio_device(direction: String, device_id: String) -> Result<(), String> {
    std::thread::spawn(move || system_audio::set_default_device(&direction, &device_id))
        .join()
        .map_err(|_| "Поток переключения аудиоустройства завершился аварийно".to_string())?
}

#[tauri::command]
fn open_system_settings(page: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let uri = match page.as_str() {
            "wifi" => "ms-settings:network-wifi",
            "bluetooth" => "ms-settings:bluetooth",
            "nightlight" => "ms-settings:nightlight",
            _ => return Err("Неизвестная страница настроек Windows".into()),
        };
        std::process::Command::new("explorer.exe")
            .arg(uri)
            .spawn()
            .map_err(|error| error.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = page;
        Err("Системные настройки доступны только в Windows".into())
    }
}

#[tauri::command]
fn open_sound_settings() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg("ms-settings:sound")
            .spawn()
            .map_err(|error| error.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Настройки звука Windows доступны только в Windows".into())
    }
}

#[cfg(target_os = "windows")]
mod fullscreen {
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, OnceLock,
    };
    use tauri::{AppHandle, Emitter};
    use windows::Win32::Foundation::{HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::System::Threading::GetCurrentProcessId;
    use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
    use windows::Win32::UI::WindowsAndMessaging::{
        DispatchMessageW, EnumWindows, GetClassNameW, GetForegroundWindow, GetMessageW,
        GetSystemMetrics, GetWindowLongW, GetWindowRect, GetWindowThreadProcessId, IsIconic,
        IsWindowVisible, TranslateMessage, EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE,
        EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, EVENT_SYSTEM_FOREGROUND, GWL_EXSTYLE,
        GWL_STYLE, MSG, SM_CXSCREEN, SM_CYSCREEN, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
        WS_CAPTION, WS_EX_TOOLWINDOW, WS_THICKFRAME,
    };
    use windows_core::BOOL;

    static APP: OnceLock<Mutex<Option<AppHandle>>> = OnceLock::new();
    static LAST_STATE: AtomicBool = AtomicBool::new(false);
    static LAST_WINDOWS: OnceLock<Mutex<Vec<super::WindowBounds>>> = OnceLock::new();

    struct WindowCollectContext {
        items: Vec<super::WindowBounds>,
        changed_hwnd: Option<HWND>,
    }

    unsafe extern "system" fn collect_window(hwnd: HWND, data: LPARAM) -> BOOL {
        let context = &mut *(data.0 as *mut WindowCollectContext);
        let items = &mut context.items;
        if !IsWindowVisible(hwnd).as_bool()
            || IsIconic(hwnd).as_bool()
            || is_shell_desktop_window(hwnd)
        {
            return BOOL(1);
        }
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == GetCurrentProcessId()
            || GetWindowLongW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW.0 as i32 != 0
        {
            return BOOL(1);
        }
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err()
            || rect.right - rect.left < 120
            || rect.bottom - rect.top < 70
        {
            return BOOL(1);
        }
        let sw = GetSystemMetrics(SM_CXSCREEN);
        let sh = GetSystemMetrics(SM_CYSCREEN);
        if rect.right <= 0 || rect.bottom <= 0 || rect.left >= sw || rect.top >= sh {
            return BOOL(1);
        }
        let mut cloaked = 0u32;
        if DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            (&mut cloaked as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
        .is_ok()
            && cloaked != 0
        {
            return BOOL(1);
        }
        items.push(super::WindowBounds {
            id: hwnd.0 as isize as i64,
            left: rect.left.max(0),
            top: rect.top.max(0),
            right: rect.right.min(sw),
            bottom: rect.bottom.min(sh),
            changed: context.changed_hwnd == Some(hwnd),
        });
        BOOL(1)
    }

    fn publish_window_bounds(app: &AppHandle, changed_hwnd: Option<HWND>) {
        let mut context = WindowCollectContext {
            items: Vec::new(),
            changed_hwnd,
        };
        unsafe {
            let _ = EnumWindows(
                Some(collect_window),
                LPARAM(&mut context as *mut _ as isize),
            );
        }
        let items = context.items;
        let lock = LAST_WINDOWS.get_or_init(|| Mutex::new(Vec::new()));
        let Ok(mut previous) = lock.lock() else {
            return;
        };
        if *previous == items {
            return;
        }
        *previous = items.clone();
        let _ = app.emit("aero-window-bounds", items);
    }

    fn is_shell_desktop_window(hwnd: HWND) -> bool {
        unsafe {
            let mut class_name = [0u16; 256];
            let length = GetClassNameW(hwnd, &mut class_name);
            if length <= 0 {
                return false;
            }
            let class_name = String::from_utf16_lossy(&class_name[..length as usize]);
            matches!(
                class_name.as_str(),
                "Progman"
                    | "WorkerW"
                    | "Shell_TrayWnd"
                    | "Shell_SecondaryTrayWnd"
                    | "NotifyIconOverflowWindow"
            )
        }
    }

    fn is_fullscreen_foreground() -> bool {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() || !IsWindowVisible(hwnd).as_bool() || is_shell_desktop_window(hwnd)
            {
                // Desktop/Explorer shell surfaces are not fullscreen applications.
                return false;
            }

            let mut process_id = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut process_id));
            if process_id == GetCurrentProcessId() {
                return false;
            }

            // A maximized regular app also fills most of the screen. Require a
            // borderless window so normal maximized windows do not pause Aero.
            let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
            if style & (WS_CAPTION.0 | WS_THICKFRAME.0) != 0 {
                return false;
            }

            let mut window_rect = RECT::default();
            if GetWindowRect(hwnd, &mut window_rect).is_err() {
                return false;
            }

            let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            if monitor.0.is_null() {
                return false;
            }

            let mut monitor_info = MONITORINFO::default();
            monitor_info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
            if !GetMonitorInfoW(monitor, &mut monitor_info).as_bool() {
                return false;
            }

            let bounds = monitor_info.rcMonitor;
            window_rect.left <= bounds.left
                && window_rect.top <= bounds.top
                && window_rect.right >= bounds.right
                && window_rect.bottom >= bounds.bottom
        }
    }

    unsafe extern "system" fn on_win_event(
        _hook: HWINEVENTHOOK,
        event: u32,
        hwnd: HWND,
        object_id: i32,
        child_id: i32,
        _event_thread: u32,
        _event_time: u32,
    ) {
        if event == EVENT_OBJECT_LOCATIONCHANGE
            || event == EVENT_SYSTEM_FOREGROUND
            || event == EVENT_OBJECT_SHOW
            || event == EVENT_OBJECT_HIDE
            || event == EVENT_OBJECT_DESTROY
        {
            if object_id != 0 || child_id != 0 {
                return;
            }
            if let Some(app) = APP
                .get()
                .and_then(|lock| lock.lock().ok().and_then(|guard| guard.clone()))
            {
                publish_window_bounds(&app, (event == EVENT_OBJECT_LOCATIONCHANGE).then_some(hwnd));
            }
        }

        let active = is_fullscreen_foreground();
        if LAST_STATE.swap(active, Ordering::Relaxed) == active {
            return;
        }

        let app = APP
            .get()
            .and_then(|lock| lock.lock().ok().and_then(|guard| guard.clone()));
        if let Some(app) = app {
            let _ = app.emit("aero-fullscreen-changed", active);
        }
    }

    pub fn current() -> bool {
        is_fullscreen_foreground()
    }

    pub fn start(app: AppHandle) -> Result<(), String> {
        let lock = APP.get_or_init(|| Mutex::new(None));
        *lock
            .lock()
            .map_err(|_| "Не удалось сохранить состояние полноэкранного режима".to_string())? =
            Some(app);

        unsafe {
            let foreground_hook = SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                None,
                Some(on_win_event),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );
            if foreground_hook.is_invalid() {
                return Err("Не удалось подписаться на смену активного окна Windows".into());
            }

            let location_hook = SetWinEventHook(
                EVENT_OBJECT_LOCATIONCHANGE,
                EVENT_OBJECT_LOCATIONCHANGE,
                None,
                Some(on_win_event),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );
            if location_hook.is_invalid() {
                let _ = UnhookWinEvent(foreground_hook);
                return Err("Не удалось подписаться на изменение размеров окна Windows".into());
            }

            on_win_event(
                foreground_hook,
                EVENT_SYSTEM_FOREGROUND,
                HWND::default(),
                0,
                0,
                0,
                0,
            );

            let visibility_hook = SetWinEventHook(
                EVENT_OBJECT_DESTROY,
                EVENT_OBJECT_HIDE,
                None,
                Some(on_win_event),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );
            if visibility_hook.is_invalid() {
                let _ = UnhookWinEvent(foreground_hook);
                let _ = UnhookWinEvent(location_hook);
                return Err("Не удалось подписаться на появление и закрытие окон".into());
            }

            let mut message = MSG::default();
            loop {
                let result = GetMessageW(&mut message, None, 0, 0);
                if result.0 <= 0 {
                    break;
                }
                let _ = TranslateMessage(&message);
                DispatchMessageW(&message);
            }

            let _ = UnhookWinEvent(foreground_hook);
            let _ = UnhookWinEvent(location_hook);
            let _ = UnhookWinEvent(visibility_hook);
        }

        Ok(())
    }
}

#[cfg(target_os = "windows")]
fn start_fullscreen_monitor(app: AppHandle) {
    std::thread::spawn(move || {
        if let Err(error) = fullscreen::start(app) {
            eprintln!("Aero fullscreen monitor stopped: {error}");
        }
    });
}

#[cfg(not(target_os = "windows"))]
fn start_fullscreen_monitor(_app: AppHandle) {}

#[tauri::command]
fn get_fullscreen_state() -> bool {
    #[cfg(target_os = "windows")]
    {
        return fullscreen::current();
    }

    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

#[tauri::command]
fn set_island_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Главное окно не найдено".to_string())?;

    if visible {
        window.show().map_err(|error| error.to_string())
    } else {
        window.hide().map_err(|error| error.to_string())
    }
}

fn start_media_monitor(app: AppHandle) {
    #[cfg(target_os = "windows")]
    {
        std::thread::spawn(move || {
            if let Err(error) = media::monitor(app) {
                eprintln!("Aero media event monitor stopped: {error}");
            }
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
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
fn media_set_volume(volume: f32) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return std::thread::spawn(move || media::set_current_volume(volume))
            .join()
            .map_err(|_| "Поток управления громкостью завершился аварийно".to_string())?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = volume;
        Err("Громкость приложения доступна только в Windows".into())
    }
}

#[tauri::command]
fn media_seek(position_ms: i64) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return std::thread::spawn(move || media::seek(position_ms))
            .join()
            .map_err(|_| "Поток перемотки завершился аварийно".to_string())?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = position_ms;
        Err("Перемотка доступна только в Windows".into())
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
fn quit_app(app: tauri::AppHandle) {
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
            set_island_visible,
            get_fullscreen_state,
            get_audio_state,
            set_audio_volume,
            set_audio_mute,
            set_default_audio_device,
            get_display_monitors,
            set_display_brightness,
            get_system_radio_state,
            set_system_radio_state,
            open_sound_settings,
            open_system_settings,
            get_autostart,
            set_autostart,
            get_media_state,
            media_set_volume,
            media_seek,
            media_toggle_play_pause,
            media_next,
            media_previous,
            quit_app,
            stage::stage_visible,
        ])
        .setup(|app| {
            start_media_monitor(app.handle().clone());
            start_fullscreen_monitor(app.handle().clone());
            if let Err(error) = system_power::start(app.handle().clone()) {
                eprintln!("Aero system power monitor unavailable: {error}");
            }

            let settings_item =
                MenuItem::with_id(app, "settings", "Настройки Aero", true, None::<&str>)?;
            let pause_item =
                MenuItem::with_id(app, "pause", "Приостановить Aero", true, None::<&str>)?;
            let resume_item =
                MenuItem::with_id(app, "resume", "Возобновить Aero", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &settings_item,
                    &pause_item,
                    &resume_item,
                    &separator,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Aero")
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "settings" => {
                        let _ = app.emit("aero-open-settings", ());
                    }
                    "pause" => {
                        let _ = app.emit("aero-pause-changed", true);
                    }
                    "resume" => {
                        let _ = app.emit("aero-pause-changed", false);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            tray_builder.build(app)?;

            if let Some(win) = app.get_webview_window("main") {
                let _ = center_top(&win, 260.0);
                win.show()?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Ошибка запуска Visual Winda");
}
