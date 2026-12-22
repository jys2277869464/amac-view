use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};

#[cfg(windows)]
use std::sync::mpsc;

static QUICKLOOK_ENABLED: OnceLock<Arc<AtomicBool>> = OnceLock::new();

pub fn enabled_flag() -> Arc<AtomicBool> {
    QUICKLOOK_ENABLED
        .get_or_init(|| Arc::new(AtomicBool::new(true)))
        .clone()
}

pub fn is_enabled() -> bool {
    enabled_flag().load(Ordering::Relaxed)
}

pub fn set_enabled(val: bool) -> bool {
    enabled_flag().store(val, Ordering::Relaxed);
    val
}

#[cfg(windows)]
mod imp {
    use super::*;
    use crate::win_explorer;
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT, VK_SPACE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GetMessageW, SetWindowsHookExW, TranslateMessage,
        KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG, WH_KEYBOARD_LL, WM_KEYDOWN,
    };

    static SPACE_TX: OnceLock<mpsc::Sender<()>> = OnceLock::new();

    unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 && wparam.0 as u32 == WM_KEYDOWN && is_enabled() {
            let kb = &*(lparam.0 as *const KBDLLHOOKSTRUCT);
            let is_injected = (kb.flags.0 & LLKHF_INJECTED.0) != 0;
            if !is_injected && kb.vkCode == VK_SPACE.0 as u32 {
                let ctrl = (GetAsyncKeyState(VK_CONTROL.0 as i32) as u16 & 0x8000) != 0;
                let alt = (GetAsyncKeyState(VK_MENU.0 as i32) as u16 & 0x8000) != 0;
                let shift = (GetAsyncKeyState(VK_SHIFT.0 as i32) as u16 & 0x8000) != 0;
                let lwin = (GetAsyncKeyState(VK_LWIN.0 as i32) as u16 & 0x8000) != 0;
                let rwin = (GetAsyncKeyState(VK_RWIN.0 as i32) as u16 & 0x8000) != 0;

                if !ctrl
                    && !alt
                    && !shift
                    && !lwin
                    && !rwin
                    && win_explorer::is_explorer_or_desktop_foreground_fast()
                {
                    if let Some(tx) = SPACE_TX.get() {
                        let _ = tx.send(());
                    }
                }
            }
        }
        CallNextHookEx(None, code, wparam, lparam)
    }

    pub fn start_explorer_space_hook<F>(on_trigger: F)
    where
        F: Fn() + Send + Sync + 'static,
    {
        let (tx, rx) = mpsc::channel::<()>();
        if SPACE_TX.set(tx).is_err() {
            return;
        }

        // Dedicated worker thread handles COM query + Tauri invocation so hook stays <0.1ms
        std::thread::Builder::new()
            .name("auralook-space-worker".into())
            .spawn(move || {
                let mut last_fire = Instant::now() - Duration::from_secs(1);
                while rx.recv().is_ok() {
                    // Drain queued repeats from holding Spacebar
                    while rx.try_recv().is_ok() {}
                    let now = Instant::now();
                    if now.duration_since(last_fire) < Duration::from_millis(180) {
                        continue;
                    }
                    last_fire = now;
                    on_trigger();
                }
            })
            .ok();

        // Dedicated message-pump thread for WH_KEYBOARD_LL
        std::thread::Builder::new()
            .name("auralook-kbd-hook".into())
            .spawn(move || unsafe {
                let Ok(hook) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), None, 0)
                else {
                    return;
                };
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
                let _ = windows::Win32::UI::WindowsAndMessaging::UnhookWindowsHookEx(hook);
            })
            .ok();
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn start_explorer_space_hook<F>(_on_trigger: F)
    where
        F: Fn() + Send + Sync + 'static,
    {
    }
}

pub fn start_explorer_space_hook<F>(on_trigger: F)
where
    F: Fn() + Send + Sync + 'static,
{
    imp::start_explorer_space_hook(on_trigger);
}
