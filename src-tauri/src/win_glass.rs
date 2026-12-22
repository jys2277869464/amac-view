use tauri::WebviewWindow;

#[cfg(windows)]
pub fn apply_window_aesthetics(window: &WebviewWindow, is_quicklook: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND, DWMWCP_ROUND,
    };

    let Ok(hwnd_raw) = window.hwnd() else {
        return;
    };
    let hwnd = HWND(hwnd_raw.0);

    unsafe {
        let dark: i32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const _ as *const _,
            std::mem::size_of::<i32>() as u32,
        );

        let pref = if is_quicklook {
            DWMWCP_DONOTROUND
        } else {
            DWMWCP_ROUND
        };
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &pref as *const _ as *const _,
            std::mem::size_of_val(&pref) as u32,
        );

        if is_quicklook {
            // Whisper-light frosted desktop blur (real desktop remains visible & gently softened around the floating photo)
            apply_desktop_frosted_blur(hwnd, 0x100E1016);
        }
    }
}

/// Returns (work_x, work_y, work_w, work_h, scale_factor) of the monitor currently under the cursor.
#[cfg(windows)]
pub fn active_monitor_work_area(window: &WebviewWindow) -> (i32, i32, u32, u32, f64) {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);

    unsafe {
        let mut pt = POINT::default();
        if GetCursorPos(&mut pt).is_ok() {
            let hmon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if GetMonitorInfoW(hmon, &mut info).as_bool() {
                let rc = info.rcWork;
                return (
                    rc.left,
                    rc.top,
                    (rc.right - rc.left).max(640) as u32,
                    (rc.bottom - rc.top).max(480) as u32,
                    scale,
                );
            }
        }
    }

    (0, 0, 1920, 1040, scale)
}

/// Spans the transparent frosted Quick Look overlay across the active monitor's work area
/// so the pure floating photo has ZERO window box and can zoom freely in mid-air via mouse wheel.
#[cfg(windows)]
pub fn span_quicklook_on_active_monitor(window: &WebviewWindow) {
    let (wx, wy, ww, wh, _scale) = active_monitor_work_area(window);
    let _ = window.set_position(tauri::PhysicalPosition::new(wx, wy));
    let _ = window.set_size(tauri::PhysicalSize::new(ww, wh));
}

#[cfg(windows)]
unsafe fn apply_desktop_frosted_blur(hwnd: windows::Win32::Foundation::HWND, tint_abgr: u32) {
    use windows::core::s;
    use windows::Win32::Foundation::BOOL;
    use windows::Win32::System::LibraryLoader::{GetModuleHandleA, GetProcAddress};

    #[repr(C)]
    struct AccentPolicy {
        accent_state: u32,
        accent_flags: u32,
        gradient_color: u32,
        animation_id: u32,
    }

    #[repr(C)]
    struct WindowCompositionAttribData {
        attrib: u32,
        pv_data: *mut std::ffi::c_void,
        cb_data: usize,
    }

    type SetWindowCompositionAttributeFn = unsafe extern "system" fn(
        windows::Win32::Foundation::HWND,
        *mut WindowCompositionAttribData,
    ) -> BOOL;

    let Ok(user32) = GetModuleHandleA(s!("user32.dll")) else {
        return;
    };
    let Some(proc_addr) = GetProcAddress(user32, s!("SetWindowCompositionAttribute")) else {
        return;
    };
    let set_wca: SetWindowCompositionAttributeFn = std::mem::transmute(proc_addr);

    // 4 = ACCENT_ENABLE_ACRYLICBLURBEHIND with ultra-light tint so desktop gently softens
    let mut policy = AccentPolicy {
        accent_state: 4,
        accent_flags: 2,
        gradient_color: tint_abgr,
        animation_id: 0,
    };

    let mut data = WindowCompositionAttribData {
        attrib: 19,
        pv_data: &mut policy as *mut _ as *mut std::ffi::c_void,
        cb_data: std::mem::size_of::<AccentPolicy>(),
    };

    let _ = set_wca(hwnd, &mut data);
}

#[cfg(not(windows))]
pub fn apply_window_aesthetics(_window: &WebviewWindow, _is_quicklook: bool) {}

#[cfg(not(windows))]
pub fn span_quicklook_on_active_monitor(window: &WebviewWindow) {
    let _ = window.maximize();
}
