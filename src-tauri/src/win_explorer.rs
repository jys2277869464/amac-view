use parking_lot::Mutex;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct ExplorerSelection {
    pub selected_file: PathBuf,
    pub ordered_files: Vec<PathBuf>,
}

#[derive(Debug, Clone, Copy)]
struct LastExplorerTarget {
    hwnd: isize,
    is_desktop: bool,
}

static LAST_TARGET: Mutex<Option<LastExplorerTarget>> = Mutex::new(None);

#[cfg(windows)]
mod imp {
    use super::{ExplorerSelection, LastExplorerTarget, LAST_TARGET};
    use std::path::{Path, PathBuf};
    use windows::core::{w, Interface, PWSTR, VARIANT};
    use windows::Win32::Foundation::{HWND, MAX_PATH};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, IServiceProvider, CLSCTX_ALL,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        IFolderView2, IShellBrowser, IShellItem, IShellItemArray, IShellWindows, IWebBrowserApp,
        ShellWindows, SID_STopLevelBrowser, SIGDN_FILESYSPATH, SVGIO_ALLVIEW, SVGIO_SELECTION,
        SVSI_DESELECTOTHERS, SVSI_ENSUREVISIBLE, SVSI_FOCUSED, SVSI_SELECT, SWC_DESKTOP,
        SWFO_NEEDDISPATCH,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowExW, GetClassNameW, GetForegroundWindow, GetGUIThreadInfo,
        GetWindowThreadProcessId, GUITHREADINFO,
    };

    pub fn get_window_class(hwnd: HWND) -> String {
        if hwnd.0.is_null() {
            return String::new();
        }
        let mut buf = [0u16; MAX_PATH as usize];
        let len = unsafe { GetClassNameW(hwnd, &mut buf) };
        if len <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize])
    }

    pub fn is_explorer_or_desktop_foreground() -> Option<(HWND, bool)> {
        let fg = unsafe { GetForegroundWindow() };
        if fg.0.is_null() {
            return None;
        }
        let cls = get_window_class(fg);
        let is_desktop = cls == "Progman" || cls == "WorkerW";
        let is_explorer = cls == "CabinetWClass" || cls == "ExploreWClass";
        if !is_desktop && !is_explorer {
            return None;
        }

        // Never intercept Space when user is typing in rename box, address bar, or search box
        let tid = unsafe { GetWindowThreadProcessId(fg, None) };
        let mut gui = GUITHREADINFO {
            cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
            ..Default::default()
        };
        if unsafe { GetGUIThreadInfo(tid, &mut gui) }.is_ok() && !gui.hwndFocus.0.is_null() {
            let focus_cls = get_window_class(gui.hwndFocus);
            let upper = focus_cls.to_ascii_uppercase();
            if upper.contains("EDIT")
                || upper.contains("SEARCH")
                || upper.contains("COMBO")
                || upper.contains("TEXT")
                || upper == "WINDOWS.UI.CORE.COREWINDOW"
            {
                return None;
            }
        }

        Some((fg, is_desktop))
    }

    unsafe fn extract_paths_from_item_array(arr: &IShellItemArray) -> Vec<PathBuf> {
        let mut out = Vec::new();
        let Ok(count) = arr.GetCount() else {
            return out;
        };
        // Guard against massive folders freezing COM enumeration
        let limit = count.min(4000);
        for i in 0..limit {
            if let Ok(item) = arr.GetItemAt(i) {
                if let Ok(pwstr) = item.GetDisplayName(SIGDN_FILESYSPATH) {
                    if let Some(p) = pwstr_to_pathbuf(pwstr) {
                        out.push(p);
                    }
                    windows::Win32::System::Com::CoTaskMemFree(Some(pwstr.0 as *const _));
                }
            }
        }
        out
    }

    unsafe fn pwstr_to_pathbuf(pwstr: PWSTR) -> Option<PathBuf> {
        if pwstr.0.is_null() {
            return None;
        }
        let s = pwstr.to_string().ok()?;
        if s.is_empty() {
            None
        } else {
            Some(PathBuf::from(s))
        }
    }

    unsafe fn find_folder_view_for_target(
        shell_windows: &IShellWindows,
        fg: HWND,
        is_desktop: bool,
    ) -> Option<IFolderView2> {
        if is_desktop {
            let empty = VARIANT::default();
            let mut hwnd_out: i32 = 0;
            let disp = shell_windows
                .FindWindowSW(
                    &empty,
                    &empty,
                    SWC_DESKTOP,
                    &mut hwnd_out,
                    SWFO_NEEDDISPATCH,
                )
                .ok()?;
            let wb: IWebBrowserApp = disp.cast().ok()?;
            let sp: IServiceProvider = wb.cast().ok()?;
            let browser: IShellBrowser = sp.QueryService(&SID_STopLevelBrowser).ok()?;
            let shell_view = browser.QueryActiveShellView().ok()?;
            return shell_view.cast().ok();
        }

        // Windows 11 tabbed Explorer: the active tab's ShellTabWindowClass is first in Z-order
        let active_tab_hwnd = FindWindowExW(fg, None, w!("ShellTabWindowClass"), None).ok();
        let mut fallback_wb: Option<IWebBrowserApp> = None;

        let count = shell_windows.Count().ok()?;
        for i in 0..count {
            let idx = VARIANT::from(i);
            let Ok(disp) = shell_windows.Item(&idx) else {
                continue;
            };
            let Ok(wb) = disp.cast::<IWebBrowserApp>() else {
                continue;
            };
            let Ok(hwnd_val) = wb.HWND() else {
                continue;
            };
            if hwnd_val.0 as isize != fg.0 as isize {
                continue;
            }

            // Match exact active tab on Win11 via IShellBrowser::GetWindow()
            if let Some(tab_hwnd) = active_tab_hwnd {
                if !tab_hwnd.0.is_null() {
                    if let Ok(sp) = wb.cast::<IServiceProvider>() {
                        if let Ok(browser) = sp.QueryService::<IShellBrowser>(&SID_STopLevelBrowser) {
                            if let Ok(browser_hwnd) = browser.GetWindow() {
                                if browser_hwnd.0 == tab_hwnd.0 {
                                    if let Ok(sv) = browser.QueryActiveShellView() {
                                        if let Ok(fv) = sv.cast::<IFolderView2>() {
                                            return Some(fv);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if fallback_wb.is_none() {
                        fallback_wb = Some(wb);
                    }
                    continue;
                }
            }

            if let Ok(sp) = wb.cast::<IServiceProvider>() {
                if let Ok(browser) = sp.QueryService::<IShellBrowser>(&SID_STopLevelBrowser) {
                    if let Ok(sv) = browser.QueryActiveShellView() {
                        if let Ok(fv) = sv.cast::<IFolderView2>() {
                            return Some(fv);
                        }
                    }
                }
            }
        }

        if let Some(wb) = fallback_wb {
            let sp: IServiceProvider = wb.cast().ok()?;
            let browser: IShellBrowser = sp.QueryService(&SID_STopLevelBrowser).ok()?;
            let sv = browser.QueryActiveShellView().ok()?;
            return sv.cast().ok();
        }
        None
    }

    unsafe fn read_selection_from_view(folder_view: &IFolderView2) -> Option<ExplorerSelection> {
        // Primary selected item(s)
        let sel_arr: IShellItemArray = folder_view.GetSelection(false).ok()?;
        let selected = extract_paths_from_item_array(&sel_arr);
        let selected_file = selected.into_iter().next()?;

        // Full view items in Explorer's exact current sort order
        let ordered_files = match folder_view.Items::<IShellItemArray>(SVGIO_ALLVIEW) {
            Ok(all_arr) => extract_paths_from_item_array(&all_arr),
            Err(_) => match folder_view.Items::<IShellItemArray>(SVGIO_SELECTION) {
                Ok(arr) => extract_paths_from_item_array(&arr),
                Err(_) => vec![selected_file.clone()],
            },
        };

        // Support both files and folders (just like macOS Quick Look)
        if !selected_file.exists() {
            return None;
        }

        Some(ExplorerSelection {
            selected_file,
            ordered_files,
        })
    }

    pub fn query_foreground_selection() -> Option<ExplorerSelection> {
        let (fg, is_desktop) = is_explorer_or_desktop_foreground()?;

        unsafe {
            let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let should_uninit = hr.is_ok();

            let result = (|| -> Option<ExplorerSelection> {
                let shell_windows: IShellWindows =
                    CoCreateInstance(&ShellWindows, None, CLSCTX_ALL).ok()?;
                let fv = find_folder_view_for_target(&shell_windows, fg, is_desktop)?;
                let sel = read_selection_from_view(&fv)?;
                *LAST_TARGET.lock() = Some(LastExplorerTarget {
                    hwnd: fg.0 as isize,
                    is_desktop,
                });
                Some(sel)
            })();

            if should_uninit {
                CoUninitialize();
            }
            result
        }
    }

    fn normalize_cmp(p: &Path) -> String {
        p.to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_ascii_lowercase()
    }

    /// Synchronize the active Windows Explorer / Desktop selection highlight to `target_path`
    /// using native `IFolderView2` view indices (`ItemCount` + `GetItem`) so the index passed to
    /// `SelectItem` is guaranteed to match the exact item in Explorer/Desktop without drift.
    pub fn sync_explorer_selection(target_path: &Path, with_focus: bool) -> bool {
        let Some(target) = *LAST_TARGET.lock() else {
            return false;
        };
        let want = normalize_cmp(target_path);
        let hwnd = HWND(target.hwnd as *mut core::ffi::c_void);

        unsafe {
            let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let should_uninit = hr.is_ok();

            let ok = (|| -> Option<bool> {
                let shell_windows: IShellWindows =
                    CoCreateInstance(&ShellWindows, None, CLSCTX_ALL).ok()?;
                let fv = find_folder_view_for_target(&shell_windows, hwnd, target.is_desktop)?;

                let count = fv.ItemCount(SVGIO_ALLVIEW).ok()?.clamp(0, 4000);
                for i in 0..count {
                    if let Ok(item) = fv.GetItem::<IShellItem>(i) {
                        if let Ok(pwstr) = item.GetDisplayName(SIGDN_FILESYSPATH) {
                            let matched = pwstr_to_pathbuf(pwstr)
                                .map(|p| normalize_cmp(&p) == want)
                                .unwrap_or(false);
                            windows::Win32::System::Com::CoTaskMemFree(Some(pwstr.0 as *const _));
                            if matched {
                                let mut flags = SVSI_SELECT.0
                                    | SVSI_DESELECTOTHERS.0
                                    | SVSI_ENSUREVISIBLE.0;
                                if with_focus {
                                    flags |= SVSI_FOCUSED.0;
                                }
                                let _ = fv.SelectItem(i, flags as u32);
                                return Some(true);
                            }
                        }
                    }
                }
                Some(false)
            })()
            .unwrap_or(false);

            if should_uninit {
                CoUninitialize();
            }
            ok
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::ExplorerSelection;
    use std::path::Path;

    pub fn is_explorer_or_desktop_foreground() -> Option<(isize, bool)> {
        None
    }

    pub fn query_foreground_selection() -> Option<ExplorerSelection> {
        None
    }

    pub fn sync_explorer_selection(_target_path: &Path, _with_focus: bool) -> bool {
        false
    }
}

pub fn query_foreground_selection() -> Option<ExplorerSelection> {
    imp::query_foreground_selection()
}

pub fn sync_explorer_selection(target_path: &Path, with_focus: bool) -> bool {
    imp::sync_explorer_selection(target_path, with_focus)
}

#[cfg(windows)]
pub fn is_explorer_or_desktop_foreground_fast() -> bool {
    imp::is_explorer_or_desktop_foreground().is_some()
}

#[cfg(not(windows))]
pub fn is_explorer_or_desktop_foreground_fast() -> bool {
    false
}
