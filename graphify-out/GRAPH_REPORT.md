# Graph Report - Visual-Winda  (2026-12-20)

## Corpus Check
- 25 files · ~62,400 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: .xml 2, (none) 1, .icns 1)

## Summary
- 475 nodes · 833 edges · 33 communities (24 shown, 9 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 15 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `28560389`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- lib.rs
- c_void
- AppHandle
- app.js
- list_devices
- stage.js
- callTauri
- renderMedia
- steps
- tauri.conf.json
- resizeWindow
- festive.js
- HWND
- mascots.test.js
- package.json
- get_state
- complete
- AeroRuntime
- stage.rs
- Mutex
- mascots.js
- default.json
- toggleSystemRadio
- blinkLoop
- AtomicBool
- REGISTRATION
- state
- GUID
- command
- DeviceNotifySubscribeParameters
- visual-winda

## God Nodes (most connected - your core abstractions)
1. `callTauri()` - 18 edges
2. `IPolicyConfig` - 14 edges
3. `renderMedia()` - 13 edges
4. `frame()` - 10 edges
5. `get_monitors()` - 9 edges
6. `refreshMedia()` - 9 edges
7. `refreshAudioState()` - 9 edges
8. `start()` - 8 edges
9. `list_devices()` - 8 edges
10. `set_default_device()` - 8 edges

## Surprising Connections (you probably didn't know these)
- `expandIsland()` --indirect_call--> `updateLyricsHighlight()`  [INFERRED]
  src/app.js → src/app.js  _Bridges community 10 → community 7_
- `flushVolumeUpdates()` --indirect_call--> `refreshMedia()`  [INFERRED]
  src/app.js → src/app.js  _Bridges community 7 → community 6_
- `APP` --references--> `AppHandle`  [EXTRACTED]
  src-tauri/src/lib.rs →   _Bridges community 2 → community 19_
- `monitor()` --references--> `AppHandle`  [EXTRACTED]
  src-tauri/src/lib.rs →   _Bridges community 2 → community 26_
- `publish_window_bounds()` --references--> `AppHandle`  [EXTRACTED]
  src-tauri/src/lib.rs →   _Bridges community 2 → community 12_

## Import Cycles
- 1-file cycle: `src-tauri/src/lib.rs -> src-tauri/src/lib.rs`

## Communities (33 total, 9 thin omitted)

### Community 0 - "lib.rs"
Cohesion: 0.02
Nodes (8): DEVICE_NOTIFY_CALLBACK_FLAG, PBT_APMRESUMEAUTOMATIC_VALUE, PBT_APMRESUMESUSPEND_VALUE, PBT_APMSUSPEND_VALUE, WmiMonitorBrightness, WmiMonitorBrightnessMethods, WmiSetBrightnessInput, WmiSetBrightnessOutput

### Community 1 - "c_void"
Cohesion: 0.10
Nodes (25): collect_monitor(), description(), DestroyPhysicalMonitors(), DisplayMonitor, EnumDisplayMonitors(), get_display_monitors(), get_monitors(), GetMonitorBrightness() (+17 more)

### Community 2 - "AppHandle"
Cohesion: 0.20
Nodes (11): center_top(), get_autostart(), PowerRegisterSuspendResumeNotification(), quit_app(), resize_island(), run(), set_autostart(), set_island_visible() (+3 more)

### Community 3 - "app.js"
Cohesion: 0.07
Nodes (30): applyLyrics(), audioDragging, audioSliderTimers, compactIsland, customColorPanel, describe(), displayMonitors, escapeHtml() (+22 more)

### Community 4 - "list_devices"
Cohesion: 0.18
Nodes (16): AudioDevice, AudioState, default_device(), device_id(), device_name(), endpoint_snapshot(), endpoint_volume(), enumerator() (+8 more)

### Community 5 - "stage.js"
Cohesion: 0.16
Nodes (23): applyStageSettings(), burst(), clearStage(), drawSeason(), drawSledActivities(), drawSnowfalls(), drawWindowSnow(), ensureLoop() (+15 more)

### Community 6 - "callTauri"
Cohesion: 0.22
Nodes (14): applyAudioVolume(), applyDisplayBrightness(), bindAudioSlider(), callTauri(), flushVolumeUpdates(), populateAudioDevices(), queueVolumeUpdate(), refreshAudioState() (+6 more)

### Community 7 - "renderMedia"
Cohesion: 0.19
Nodes (16): connectMediaEvents(), estimatedPositionMs(), formatMediaSource(), formatTime(), lyricsAnimationFrame(), mediaTrackIdentity(), playbackProgressTick(), refreshMedia() (+8 more)

### Community 8 - "steps"
Cohesion: 0.12
Nodes (15): runs-on, steps, jobs, check, name, on, pull_request, push (+7 more)

### Community 9 - "tauri.conf.json"
Cohesion: 0.12
Nodes (15): app, security, windows, withGlobalTauri, build, frontendDist, bundle, active (+7 more)

### Community 10 - "resizeWindow"
Cohesion: 0.27
Nodes (13): collapseIsland(), connectFullscreenEvents(), connectPowerEvents(), connectTrayEvents(), currentExpandedSize(), expandIsland(), openCompactIsland(), resizeWindow() (+5 more)

### Community 11 - "festive.js"
Cohesion: 0.30
Nodes (13): apply(), buildSettings(), effectsPaused(), fireFireworks(), fmtLeft(), nyLoop(), nyState(), publishPauseState() (+5 more)

### Community 12 - "HWND"
Cohesion: 0.25
Nodes (7): collect_window(), current(), get_fullscreen_state(), is_fullscreen_foreground(), is_shell_desktop_window(), on_win_event(), publish_window_bounds()

### Community 13 - "mascots.test.js"
Cohesion: 0.07
Nodes (13): assert, fs, mascotSource, stageSource, startStage(), test, vm, assert (+5 more)

### Community 14 - "package.json"
Cohesion: 0.22
Nodes (9): devDependencies, @tauri-apps/cli@^2, name, private, scripts, tauri, test, version (+1 more)

### Community 15 - "get_state"
Cohesion: 0.27
Nodes (8): get_state(), get_system_radio_state(), kind_enabled(), radios(), set_state(), set_system_radio_state(), SystemRadioState, with_winrt()

### Community 16 - "complete"
Cohesion: 0.43
Nodes (8): complete(), persist(), render(), reset(), startPause(), stopTicker(), syncDay(), tick()

### Community 19 - "Mutex"
Cohesion: 0.38
Nodes (5): APP, ART_CACHE, LAST_WINDOWS, WindowBounds, WindowCollectContext

### Community 20 - "mascots.js"
Cohesion: 0.70
Nodes (4): life(), react(), render(), set()

### Community 21 - "default.json"
Cohesion: 0.40
Nodes (4): identifier, permissions, $schema, windows

### Community 22 - "toggleSystemRadio"
Cohesion: 0.40
Nodes (6): bindRadioTile(), openWindowsSettings(), refreshSystemRadioState(), renderRadioTile(), renderSystemRadioState(), toggleSystemRadio()

### Community 23 - "blinkLoop"
Cohesion: 1.00
Nodes (3): blinkLoop(), drawPanda(), syncBlinkPause()

### Community 26 - "state"
Cohesion: 0.14
Nodes (12): artwork_data_url(), audio_session_volume(), get_media_state(), media_seek(), media_set_volume(), MediaState, monitor(), seek() (+4 more)

### Community 28 - "command"
Cohesion: 0.50
Nodes (4): command(), media_next(), media_previous(), media_toggle_play_pause()

## Knowledge Gaps
- **1 isolated node(s):** `visual-winda`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 188 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `IPolicyConfig` connect `c_void` to `lib.rs`?**
  _High betweenness centrality (0.007) - this node is a cross-community bridge._
- **What connects `visual-winda` to the rest of the system?**
  _1 weakly-connected nodes found - possible missing edges._
- **Should `lib.rs` be split into smaller, more focused modules?**
  _Cohesion score 0.019230769230769232 - nodes in this community are weakly interconnected._
- **Why does `WinRtGuard` connect `state` to `lib.rs`?**
  _High betweenness centrality (0.002) - this node is a cross-community bridge._
- **Should `c_void` be split into smaller, more focused modules?**
  _Cohesion score 0.09988385598141696 - nodes in this community are weakly interconnected._
- **Why does `monitor()` connect `state` to `lib.rs`, `AppHandle`?**
  _High betweenness centrality (0.001) - this node is a cross-community bridge._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.07308377896613191 - nodes in this community are weakly interconnected._