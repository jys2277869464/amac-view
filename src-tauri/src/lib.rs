mod doc_preview;
mod media_fs;
mod thumb_cache;
mod win_explorer;
mod win_glass;
mod win_hook;

use doc_preview::{BinaryPreviewResult, FolderPreviewResult, TextPreviewResult};
use media_fs::{build_payload_for_path, build_payload_for_quicklook, DirectoryPayload};
use parking_lot::Mutex;
use std::path::PathBuf;
use std::process::Command;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use thumb_cache::VideoMetaResult;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

struct AppState {
    main_payload: Mutex<Option<DirectoryPayload>>,
    quicklook_payload: Mutex<Option<DirectoryPayload>>,
}

fn first_path_arg(args: &[String]) -> Option<PathBuf> {
    args.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .map(PathBuf::from)
        .find(|p| p.exists())
}

fn dispatch_open_main(
    app: &AppHandle,
    path: PathBuf,
    explorer_order: Option<Vec<PathBuf>>,
    force_masonry: bool,
) {
    if let Ok(mut payload) = build_payload_for_path(&path, explorer_order) {
        if force_masonry {
            payload.opened_as_directory = true;
        }
        if let Some(state) = app.try_state::<AppState>() {
            *state.main_payload.lock() = Some(payload.clone());
        }
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
            let _ = win.emit("auralook://open-main", payload);
        }
    }
}

fn trigger_quicklook_from_explorer(app: &AppHandle) {
    let Some(ql_win) = app.get_webview_window("quicklook") else {
        return;
    };

    if ql_win.is_visible().unwrap_or(false) {
        let _ = ql_win.hide();
        let _ = ql_win.emit("auralook://close-quicklook", ());
        return;
    }

    let Some(selection) = win_explorer::query_foreground_selection() else {
        return;
    };

    let Ok(payload) =
        build_payload_for_quicklook(&selection.selected_file, Some(selection.ordered_files))
    else {
        return;
    };

    if let Some(state) = app.try_state::<AppState>() {
        *state.quicklook_payload.lock() = Some(payload.clone());
    }

    win_glass::span_quicklook_on_active_monitor(&ql_win);
    let _ = ql_win.emit("auralook://open-quicklook", payload);
    let _ = ql_win.show();
    let _ = ql_win.set_focus();
}

#[tauri::command]
fn resize_quicklook_for_item(
    _app: AppHandle,
    _kind: String,
    _width: Option<u32>,
    _height: Option<u32>,
) {
    // Quick Look now spans the active monitor transparently so floating media zooms freely without clipping
}

#[tauri::command]
fn open_path(path: String, state: State<'_, AppState>) -> Result<DirectoryPayload, String> {
    let payload = build_payload_for_path(&PathBuf::from(path), None)?;
    *state.main_payload.lock() = Some(payload.clone());
    Ok(payload)
}

#[tauri::command]
fn pick_media_file(state: State<'_, AppState>) -> Result<Option<DirectoryPayload>, String> {
    let picked = rfd::FileDialog::new()
        .add_filter(
            "媒体文件 (图片/视频/音频)",
            &[
                "png", "jpg", "jpeg", "jfif", "webp", "gif", "bmp", "svg", "avif", "ico", "tif",
                "tiff", "heic", "heif", "psd", "tga", "exr", "hdr", "dds", "qoi", "jxl", "jp2",
                "raw", "cr2", "cr3", "nef", "arw", "dng", "mp4", "webm", "mov", "mkv", "m4v",
                "avi", "wmv", "flv", "ts", "mp3", "wav", "flac", "m4a", "ogg", "aac", "opus",
            ],
        )
        .pick_file();

    let Some(path) = picked else {
        return Ok(None);
    };
    let payload = build_payload_for_path(&path, None)?;
    *state.main_payload.lock() = Some(payload.clone());
    Ok(Some(payload))
}

#[tauri::command]
fn pick_folder(state: State<'_, AppState>) -> Result<Option<DirectoryPayload>, String> {
    let Some(folder) = rfd::FileDialog::new().pick_folder() else {
        return Ok(None);
    };
    let payload = build_payload_for_path(&folder, None)?;
    *state.main_payload.lock() = Some(payload.clone());
    Ok(Some(payload))
}

#[tauri::command]
fn get_initial_payload(mode: String, state: State<'_, AppState>) -> Option<DirectoryPayload> {
    if mode == "quicklook" {
        state.quicklook_payload.lock().clone()
    } else {
        state.main_payload.lock().clone()
    }
}

#[tauri::command]
fn hide_quicklook(app: AppHandle, active_path: Option<String>) {
    if let Some(ql) = app.get_webview_window("quicklook") {
        let _ = ql.hide();
        let _ = ql.emit("auralook://close-quicklook", ());
    }
    if let Some(path) = active_path {
        if !path.is_empty() {
            std::thread::spawn(move || {
                // Wait briefly for Quick Look window to hide and focus to return to Explorer/Desktop
                std::thread::sleep(std::time::Duration::from_millis(35));
                win_explorer::sync_explorer_selection(&PathBuf::from(path), true);
            });
        }
    }
}

#[tauri::command]
fn promote_quicklook_to_main(app: AppHandle, path: String, open_masonry: Option<bool>) {
    if let Some(ql) = app.get_webview_window("quicklook") {
        let _ = ql.hide();
        let _ = ql.emit("auralook://close-quicklook", ());
    }
    let target = PathBuf::from(&path);
    let is_dir = target.is_dir();
    let existing_order = if is_dir {
        None
    } else {
        app.try_state::<AppState>()
            .and_then(|s| s.quicklook_payload.lock().clone())
            .map(|p| p.items.into_iter().map(|i| PathBuf::from(i.path)).collect())
    };
    dispatch_open_main(
        &app,
        target,
        existing_order,
        open_masonry.unwrap_or(false) || is_dir,
    );
}

#[tauri::command]
async fn sync_explorer_selection(path: String, with_focus: Option<bool>) -> bool {
    let focus = with_focus.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        win_explorer::sync_explorer_selection(&PathBuf::from(path), focus)
    })
    .await
    .unwrap_or(false)
}

#[tauri::command]
async fn get_image_preview(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        thumb_cache::get_or_create_image_preview(&PathBuf::from(path))
    })
    .await
    .map_err(|e| format!("预览解码任务异常: {e}"))?
}

#[tauri::command]
async fn read_text_preview(path: String) -> Result<TextPreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        doc_preview::read_text_preview(&PathBuf::from(path))
    })
    .await
    .map_err(|e| format!("文本读取任务异常: {e}"))?
}

#[tauri::command]
async fn read_binary_base64(path: String) -> Result<BinaryPreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        doc_preview::read_binary_base64(&PathBuf::from(path))
    })
    .await
    .map_err(|e| format!("文档读取任务异常: {e}"))?
}

#[tauri::command]
async fn read_docx_html(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        doc_preview::read_docx_html(&PathBuf::from(path))
    })
    .await
    .map_err(|e| format!("Word 解析任务异常: {e}"))?
}

#[tauri::command]
async fn inspect_folder_preview(path: String) -> Result<FolderPreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        doc_preview::inspect_folder_preview(&PathBuf::from(path))
    })
    .await
    .map_err(|e| format!("文件夹读取任务异常: {e}"))?
}

#[tauri::command]
fn open_with_default_app(path: String) -> Result<(), String> {
    doc_preview::open_with_default_app(&PathBuf::from(path))
}

#[tauri::command]
fn get_quicklook_enabled() -> bool {
    win_hook::is_enabled()
}

#[tauri::command]
fn set_quicklook_enabled(enabled: bool) -> bool {
    win_hook::set_enabled(enabled)
}

#[tauri::command]
fn hide_main_to_tray(app: AppHandle) {
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.hide();
    }
}

#[tauri::command]
async fn get_image_thumbnail(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        thumb_cache::get_or_create_image_thumbnail(&PathBuf::from(path))
    })
    .await
    .map_err(|e| format!("缩略图任务异常: {e}"))?
}

#[tauri::command]
async fn probe_video_meta(path: String) -> Result<VideoMetaResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        thumb_cache::probe_and_thumb_video(&PathBuf::from(path))
    })
    .await
    .map_err(|e| format!("视频探针任务异常: {e}"))?
}

#[tauri::command]
async fn clear_thumb_cache() -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(thumb_cache::clear_thumb_cache)
        .await
        .map_err(|e| format!("清理缓存失败: {e}"))?
}

#[tauri::command]
fn get_ffmpeg_available() -> bool {
    thumb_cache::ffmpeg_path().is_some() && thumb_cache::ffprobe_path().is_some()
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        let normalized = path.replace('/', "\\");
        Command::new("explorer.exe")
            .arg(format!("/select,{}", normalized))
            .spawn()
            .map_err(|e| format!("无法打开资源管理器: {e}"))?;
    }
    #[cfg(not(windows))]
    {
        let _ = path;
    }
    Ok(())
}

/// Optional HKCU registration for Windows "Open With" & "Default Apps" (never forces defaults).
#[tauri::command]
fn register_windows_open_with(register: bool) -> Result<String, String> {
    #[cfg(windows)]
    {
        let exe = std::env::current_exe().map_err(|e| format!("无法获取程序路径: {e}"))?;
        let exe_str = exe.to_string_lossy().to_string();
        let exe_name = exe
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Amac View.exe")
            .to_string();
        let script = if register {
            format!(
                r#"
$ErrorActionPreference = 'Stop'
$ExePath = '{}'
$ExeName = '{}'
$AppTitle = 'Amac View'
$ProgId = 'AmacView.Media'
$q = '"' + $ExePath + '"'
$exts = @('jpg','jpeg','jfif','png','webp','gif','bmp','avif','mp4','m4v','webm','mov','mkv','avi','mp3','wav','flac','m4a','ogg','aac')
New-Item -Path "HKCU:\Software\Classes\$ProgId\DefaultIcon" -Force | Out-Null
New-Item -Path "HKCU:\Software\Classes\$ProgId\shell\open\command" -Force | Out-Null
Set-ItemProperty -LiteralPath "HKCU:\Software\Classes\$ProgId" -Name '(default)' -Value "$AppTitle 媒体文件"
Set-ItemProperty -LiteralPath "HKCU:\Software\Classes\$ProgId\DefaultIcon" -Name '(default)' -Value "$q,0"
Set-ItemProperty -LiteralPath "HKCU:\Software\Classes\$ProgId\shell\open\command" -Name '(default)' -Value "$q `"%1`""
New-Item -Path 'HKCU:\Software\AmacView\Capabilities\FileAssociations' -Force | Out-Null
New-ItemProperty -Path 'HKCU:\Software\AmacView\Capabilities' -Name 'ApplicationName' -Value $AppTitle -PropertyType String -Force | Out-Null
New-ItemProperty -Path 'HKCU:\Software\AmacView\Capabilities' -Name 'ApplicationDescription' -Value "$AppTitle (by Ainyus) — 无框毛玻璃快速预览与瀑布流图库" -PropertyType String -Force | Out-Null
foreach ($e in $exts) {{ New-ItemProperty -Path 'HKCU:\Software\AmacView\Capabilities\FileAssociations' -Name ".$e" -Value $ProgId -PropertyType String -Force | Out-Null }}
New-Item -Path 'HKCU:\Software\RegisteredApplications' -Force | Out-Null
New-ItemProperty -Path 'HKCU:\Software\RegisteredApplications' -Name 'AmacView' -Value 'Software\AmacView\Capabilities' -PropertyType String -Force | Out-Null
New-Item -Path "HKCU:\Software\Classes\Applications\$ExeName\shell\open\command" -Force | Out-Null
New-ItemProperty -Path "HKCU:\Software\Classes\Applications\$ExeName" -Name 'FriendlyAppName' -Value $AppTitle -PropertyType String -Force | Out-Null
Set-ItemProperty -LiteralPath "HKCU:\Software\Classes\Applications\$ExeName\shell\open\command" -Name '(default)' -Value "$q `"%1`""
"#,
                exe_str.replace('\'', "''"),
                exe_name.replace('\'', "''")
            )
        } else {
            format!(
                r#"
$ErrorActionPreference = 'SilentlyContinue'
$ExeName = '{}'
Remove-Item -LiteralPath 'HKCU:\Software\Classes\AmacView.Media' -Recurse -Force
Remove-Item -LiteralPath 'HKCU:\Software\Classes\AuraLook.Media' -Recurse -Force
Remove-Item -LiteralPath "HKCU:\Software\Classes\Applications\$ExeName" -Recurse -Force
Remove-Item -LiteralPath 'HKCU:\Software\AmacView' -Recurse -Force
Remove-Item -LiteralPath 'HKCU:\Software\AuraLook' -Recurse -Force
Remove-ItemProperty -LiteralPath 'HKCU:\Software\RegisteredApplications' -Name 'AmacView' -Force
Remove-ItemProperty -LiteralPath 'HKCU:\Software\RegisteredApplications' -Name 'AuraLook' -Force
"#,
                exe_name.replace('\'', "''")
            )
        };

        let status = Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
            .creation_flags(0x08000000)
            .status()
            .map_err(|e| format!("执行注册失败: {e}"))?;

        if status.success() {
            Ok(if register {
                "已将「Amac View」注册至 Windows 打开方式/默认应用候选".into()
            } else {
                "已从当前用户注册表移除注册项".into()
            })
        } else {
            Err("注册表写入返回非零状态".into())
        }
    }
    #[cfg(not(windows))]
    {
        let _ = register;
        Ok("仅支持 Windows".into())
    }
}

#[tauri::command]
fn get_autostart_enabled() -> bool {
    #[cfg(windows)]
    {
        let out = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                "(Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'AmacView' -ErrorAction SilentlyContinue) -ne $null",
            ])
            .creation_flags(0x08000000)
            .output();
        if let Ok(o) = out {
            return String::from_utf8_lossy(&o.stdout).trim().eq_ignore_ascii_case("true");
        }
    }
    false
}

#[tauri::command]
fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        let exe = std::env::current_exe().map_err(|e| format!("无法获取程序路径: {e}"))?;
        let exe_str = exe.to_string_lossy().to_string();
        let script = if enabled {
            format!(
                "New-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'AmacView' -Value '\"{}\" --silent' -PropertyType String -Force | Out-Null",
                exe_str.replace('\'', "''")
            )
        } else {
            "Remove-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'AmacView' -ErrorAction SilentlyContinue; Remove-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'AuraLook' -ErrorAction SilentlyContinue".to_string()
        };
        let status = Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
            .creation_flags(0x08000000)
            .status()
            .map_err(|e| format!("设置开机自启失败: {e}"))?;
        if status.success() {
            return Ok(enabled);
        }
        return Err("写入开机自启注册表失败".into());
    }
    #[cfg(not(windows))]
    {
        let _ = enabled;
        Ok(false)
    }
}

#[tauri::command]
fn open_windows_default_apps() -> Result<(), String> {
    #[cfg(windows)]
    {
        Command::new("cmd.exe")
            .args(["/C", "start", "", "ms-settings:defaultapps"])
            .creation_flags(0x08000000)
            .spawn()
            .map_err(|e| format!("无法打开默认应用设置: {e}"))?;
    }
    Ok(())
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "show", "打开 Amac View 主视窗", true, None::<&str>)?;
    let open_folder_item =
        MenuItem::with_id(app, "open_folder", "打开文件夹（瀑布流图库）", true, None::<&str>)?;
    let toggle_ql = MenuItem::with_id(
        app,
        "toggle_ql",
        "空格键快速预览：已开启",
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(app, "quit", "完全退出 Amac View", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &open_folder_item, &toggle_ql, &quit_item])?;

    let toggle_ql_handle = toggle_ql.clone();
    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Amac View — 资源管理器按空格快速预览")
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "show" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
            "open_folder" => {
                let app_clone = app.clone();
                std::thread::spawn(move || {
                    if let Some(folder) = rfd::FileDialog::new().pick_folder() {
                        dispatch_open_main(&app_clone, folder, None, true);
                    }
                });
            }
            "toggle_ql" => {
                let next = !win_hook::is_enabled();
                win_hook::set_enabled(next);
                let _ = toggle_ql_handle.set_text(if next {
                    "空格键快速预览：已开启"
                } else {
                    "空格键快速预览：已暂停"
                });
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}

fn bring_window_to_front(win: &tauri::WebviewWindow) {
    let _ = win.show();
    let _ = win.unminimize();
    let _ = win.set_always_on_top(true);
    let _ = win.set_focus();
    let win_clone = win.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(80));
        let _ = win_clone.set_always_on_top(false);
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(path) = first_path_arg(&argv) {
                let is_dir = path.is_dir();
                dispatch_open_main(app, path, None, is_dir);
            } else if let Some(win) = app.get_webview_window("main") {
                bring_window_to_front(&win);
            }
        }))
        .manage(AppState {
            main_payload: Mutex::new(None),
            quicklook_payload: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            open_path,
            pick_media_file,
            pick_folder,
            get_initial_payload,
            hide_quicklook,
            resize_quicklook_for_item,
            promote_quicklook_to_main,
            get_quicklook_enabled,
            set_quicklook_enabled,
            hide_main_to_tray,
            get_image_thumbnail,
            get_image_preview,
            sync_explorer_selection,
            read_text_preview,
            read_binary_base64,
            read_docx_html,
            inspect_folder_preview,
            open_with_default_app,
            probe_video_meta,
            clear_thumb_cache,
            get_ffmpeg_available,
            reveal_in_explorer,
            register_windows_open_with,
            get_autostart_enabled,
            set_autostart_enabled,
            open_windows_default_apps,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let args: Vec<String> = std::env::args().collect();
            let silent_launch = args.iter().any(|a| a.eq_ignore_ascii_case("--silent"));

            if let Some(main_win) = app.get_webview_window("main") {
                win_glass::apply_window_aesthetics(&main_win, false);
                if silent_launch {
                    let _ = main_win.hide();
                } else {
                    bring_window_to_front(&main_win);
                }
                let main_clone = main_win.clone();
                main_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = main_clone.hide();
                    }
                });
            }

            if let Some(ql_win) = app.get_webview_window("quicklook") {
                win_glass::apply_window_aesthetics(&ql_win, true);
                let ql_clone = ql_win.clone();
                ql_win.on_window_event(move |event| match event {
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = ql_clone.hide();
                        let _ = ql_clone.emit("auralook://close-quicklook", ());
                    }
                    WindowEvent::Focused(false) => {
                        let _ = ql_clone.hide();
                        let _ = ql_clone.emit("auralook://close-quicklook", ());
                    }
                    _ => {}
                });
            }

            if let Some(path) = first_path_arg(&args) {
                if let Ok(payload) = build_payload_for_path(&path, None) {
                    if let Some(state) = app.try_state::<AppState>() {
                        *state.main_payload.lock() = Some(payload);
                    }
                    if let Some(main_win) = app.get_webview_window("main") {
                        let _ = main_win.show();
                        let _ = main_win.set_focus();
                    }
                }
            }

            if setup_tray(&handle).is_err() {
                if let Some(main_win) = app.get_webview_window("main") {
                    bring_window_to_front(&main_win);
                }
            }

            let hook_handle = handle.clone();
            win_hook::start_explorer_space_hook(move || {
                trigger_quicklook_from_explorer(&hook_handle);
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running AuraLook");
}
