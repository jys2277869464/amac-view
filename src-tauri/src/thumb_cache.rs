use crate::media_fs::is_browser_native_image_ext;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;
use std::time::UNIX_EPOCH;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoMetaResult {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_sec: Option<f64>,
    pub fps: Option<f64>,
    pub thumbnail_path: Option<String>,
}

fn cache_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("AuraLook").join("thumbs");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// Fast deterministic 64-bit FNV-1a hash for cache keys (zero extra crate overhead).
fn cache_key(path: &Path) -> String {
    let meta = fs::metadata(path).ok();
    let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let mtime = meta
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let input = format!(
        "{}|{}|{}",
        path.to_string_lossy().to_ascii_lowercase(),
        size,
        mtime
    );
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in input.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", hash)
}

fn find_tool_binary(exe_name: &str) -> Option<PathBuf> {
    // 1. Check alongside executable (bundled portable/installed mode)
    if let Ok(cur_exe) = std::env::current_exe() {
        if let Some(dir) = cur_exe.parent() {
            let candidate = dir.join(exe_name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    // 2. Check PATH
    if let Some(path_env) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_env) {
            let candidate = dir.join(exe_name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    // 3. Check WinGet Gyan.FFmpeg portable package location
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let pkgs = PathBuf::from(local)
            .join("Microsoft")
            .join("WinGet")
            .join("Packages");
        if let Ok(entries) = fs::read_dir(pkgs) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
                if name.contains("ffmpeg") {
                    if let Some(found) = find_file_recursive(&entry.path(), exe_name, 4) {
                        return Some(found);
                    }
                }
            }
        }
    }

    None
}

fn find_file_recursive(dir: &Path, target: &str, depth: usize) -> Option<PathBuf> {
    if depth == 0 {
        return None;
    }
    let entries = fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if path
                .file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.eq_ignore_ascii_case(target))
                .unwrap_or(false)
            {
                return Some(path);
            }
        } else if path.is_dir() {
            if let Some(found) = find_file_recursive(&path, target, depth - 1) {
                return Some(found);
            }
        }
    }
    None
}

pub fn ffmpeg_path() -> Option<PathBuf> {
    static FFMPEG: OnceLock<Option<PathBuf>> = OnceLock::new();
    FFMPEG.get_or_init(|| find_tool_binary("ffmpeg.exe")).clone()
}

pub fn ffprobe_path() -> Option<PathBuf> {
    static FFPROBE: OnceLock<Option<PathBuf>> = OnceLock::new();
    FFPROBE
        .get_or_init(|| find_tool_binary("ffprobe.exe"))
        .clone()
}

/// Tier-3 fallback on Windows: extract a high-resolution rendered bitmap via
/// `IShellItemImageFactory` (supports HEIC/HEIF/RAW/PSD/WIC codecs installed on Windows).
#[cfg(windows)]
fn decode_via_windows_shell_image(path: &Path, max_dim: i32) -> Option<image::DynamicImage> {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{
        DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
    };
    use windows::Win32::System::Com::{
        CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK,
        SIIGBF_RESIZETOFIT, SIIGBF_THUMBNAILONLY,
    };

    let wide: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let should_uninit = hr.is_ok();

        let img_opt = (|| -> Option<image::DynamicImage> {
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None).ok()?;

            let size = SIZE {
                cx: max_dim,
                cy: max_dim,
            };
            // Prefer real thumbnail/codec render (never fall back to generic file icon)
            let hbm = factory
                .GetImage(size, SIIGBF_RESIZETOFIT | SIIGBF_BIGGERSIZEOK | SIIGBF_THUMBNAILONLY)
                .ok()?;

            let mut bm = BITMAP::default();
            let got = GetObjectW(
                hbm,
                std::mem::size_of::<BITMAP>() as i32,
                Some(&mut bm as *mut _ as *mut c_void),
            );
            if got == 0 || bm.bmWidth <= 0 || bm.bmHeight <= 0 {
                let _ = DeleteObject(hbm);
                return None;
            }

            let w = bm.bmWidth as u32;
            let h = bm.bmHeight as u32;
            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: bm.bmWidth,
                    biHeight: -bm.bmHeight, // top-down DIB
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };

            let mut bgra = vec![0u8; (w as usize) * (h as usize) * 4];
            let hdc = GetDC(None);
            let lines = GetDIBits(
                hdc,
                hbm,
                0,
                h,
                Some(bgra.as_mut_ptr() as *mut c_void),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            ReleaseDC(None, hdc);
            let _ = DeleteObject(hbm);

            if lines == 0 {
                return None;
            }

            // Convert BGRA -> RGBA (and preserve opaque alpha if shell returned 0 alpha channel)
            let mut any_nonzero_alpha = false;
            for px in bgra.chunks_exact_mut(4) {
                px.swap(0, 2);
                if px[3] != 0 {
                    any_nonzero_alpha = true;
                }
            }
            if !any_nonzero_alpha {
                for px in bgra.chunks_exact_mut(4) {
                    px[3] = 255;
                }
            }

            image::RgbaImage::from_raw(w, h, bgra).map(image::DynamicImage::ImageRgba8)
        })();

        if should_uninit {
            CoUninitialize();
        }
        img_opt
    }
}

#[cfg(not(windows))]
fn decode_via_windows_shell_image(_path: &Path, _max_dim: i32) -> Option<image::DynamicImage> {
    None
}

/// Tier-2 fallback: decode professional formats (PSD, HEIC/HEIF, CMYK TIFF, JP2, EXR, RAW, etc.) via bundled FFmpeg.
fn transcode_image_via_ffmpeg(path: &Path, dest: &Path, max_dim: u32, as_png: bool) -> bool {
    let Some(ffmpeg) = ffmpeg_path() else {
        return false;
    };

    let tmp = dest.with_extension(if as_png { "tmp.png" } else { "tmp.jpg" });
    let vf = format!(
        "scale='min({max_dim},iw)':'min({max_dim},ih)':force_original_aspect_ratio=decrease"
    );

    let mut cmd = Command::new(ffmpeg);
    cmd.args(["-y", "-v", "error", "-i"])
        .arg(path)
        .args(["-frames:v", "1", "-vf", &vf]);
    if !as_png {
        cmd.args(["-q:v", "3"]);
    }
    cmd.arg(&tmp);

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    if let Ok(st) = cmd.status() {
        if st.success() && tmp.is_file() {
            let _ = fs::rename(&tmp, dest);
            return dest.is_file();
        }
    }
    let _ = fs::remove_file(&tmp);
    false
}

/// Three-tier universal image renderer:
/// 1. Rust `image` crate (JPEG/PNG/WebP/GIF/BMP/TIFF/TGA/ICO/HDR/EXR/QOI/DDS/PNM)
/// 2. Bundled `ffmpeg.exe` (PSD/HEIC/HEIF/CMYK TIFF/JP2/EXR/RAW)
/// 3. Windows Shell `IShellItemImageFactory` (system WIC/HEIF/RAW/PSD codecs)
fn render_universal_image(path: &Path, dest: &Path, max_dim: u32, as_png: bool) -> Result<String, String> {
    if dest.is_file() {
        return Ok(dest.to_string_lossy().to_string());
    }

    // Tier 1: Rust `image` crate
    if let Ok(img) = image::open(path) {
        let resized = if img.width() > max_dim || img.height() > max_dim {
            img.resize(max_dim, max_dim, image::imageops::FilterType::Triangle)
        } else {
            img
        };
        let tmp = dest.with_extension(if as_png { "tmp.png" } else { "tmp.jpg" });
        let saved = if as_png {
            resized.to_rgba8().save_with_format(&tmp, image::ImageFormat::Png)
        } else {
            resized.to_rgb8().save_with_format(&tmp, image::ImageFormat::Jpeg)
        };
        if saved.is_ok() && tmp.is_file() {
            let _ = fs::rename(&tmp, dest);
            if dest.is_file() {
                return Ok(dest.to_string_lossy().to_string());
            }
        }
        let _ = fs::remove_file(&tmp);
    }

    // Tier 2: Bundled FFmpeg
    if transcode_image_via_ffmpeg(path, dest, max_dim, as_png) {
        return Ok(dest.to_string_lossy().to_string());
    }

    // Tier 3: Windows Shell / WIC codec extraction
    if let Some(img) = decode_via_windows_shell_image(path, max_dim.min(1920) as i32) {
        let tmp = dest.with_extension(if as_png { "tmp.png" } else { "tmp.jpg" });
        let saved = if as_png {
            img.to_rgba8().save_with_format(&tmp, image::ImageFormat::Png)
        } else {
            img.to_rgb8().save_with_format(&tmp, image::ImageFormat::Jpeg)
        };
        if saved.is_ok() && tmp.is_file() {
            let _ = fs::rename(&tmp, dest);
            if dest.is_file() {
                return Ok(dest.to_string_lossy().to_string());
            }
        }
        let _ = fs::remove_file(&tmp);
    }

    Err(format!(
        "无法解码该图片格式: {}",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("unknown")
    ))
}

/// High-resolution preview path for Quick Look / Immersive Viewer.
/// Browser-native formats return the original file path immediately (zero overhead).
/// Professional/non-native formats (TIFF, PSD, HEIC, RAW, TGA, EXR, HDR, DDS, JXL, etc.)
/// are decoded via the 3-tier pipeline and cached at up to 2560px.
pub fn get_or_create_image_preview(path: &Path) -> Result<String, String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    if is_browser_native_image_ext(&ext) {
        return Ok(path.to_string_lossy().to_string());
    }

    let key = cache_key(path);
    let dest = cache_dir().join(format!("prev_{key}.png"));
    render_universal_image(path, &dest, 2560, true)
}

/// Generate or retrieve a fast cached JPEG thumbnail (max 520px) for an image.
pub fn get_or_create_image_thumbnail(path: &Path) -> Result<String, String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    // Small SVGs/GIFs/ICOs are best served directly (preserves animation & vector crispness)
    if ext == "svg" || ext == "gif" || ext == "ico" || ext == "cur" {
        return Ok(path.to_string_lossy().to_string());
    }

    // Small browser-native files (< 180KB) don't need re-encoding
    if is_browser_native_image_ext(&ext) {
        if let Ok(meta) = fs::metadata(path) {
            if meta.len() < 180 * 1024 {
                return Ok(path.to_string_lossy().to_string());
            }
        }
    }

    let key = cache_key(path);
    let dest = cache_dir().join(format!("img_{key}.jpg"));
    if dest.is_file() {
        return Ok(dest.to_string_lossy().to_string());
    }

    match render_universal_image(path, &dest, 520, false) {
        Ok(p) => Ok(p),
        Err(e) => {
            if is_browser_native_image_ext(&ext) {
                Ok(path.to_string_lossy().to_string())
            } else {
                Err(e)
            }
        }
    }
}

fn parse_fps_fraction(raw: &str) -> Option<f64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "0/0" {
        return None;
    }
    if let Some((num_s, den_s)) = trimmed.split_once('/') {
        let num: f64 = num_s.parse().ok()?;
        let den: f64 = den_s.parse().ok()?;
        if den > 0.0 && num > 0.0 {
            let val = num / den;
            if val.is_finite() && val >= 1.0 && val <= 240.0 {
                return Some((val * 1000.0).round() / 1000.0);
            }
        }
        None
    } else {
        let val: f64 = trimmed.parse().ok()?;
        if val.is_finite() && val >= 1.0 && val <= 240.0 {
            Some((val * 1000.0).round() / 1000.0)
        } else {
            None
        }
    }
}

/// Probe real video dimensions, duration, exact FPS via ffprobe AND generate a cached poster frame via ffmpeg.
pub fn probe_and_thumb_video(path: &Path) -> Result<VideoMetaResult, String> {
    let key = cache_key(path);
    let meta_file = cache_dir().join(format!("vid_{key}.json"));
    let poster_file = cache_dir().join(format!("vid_{key}.jpg"));

    if meta_file.is_file() {
        if let Ok(text) = fs::read_to_string(&meta_file) {
            if let Ok(mut cached) = serde_json::from_str::<VideoMetaResult>(&text) {
                if poster_file.is_file() {
                    cached.thumbnail_path = Some(poster_file.to_string_lossy().to_string());
                }
                return Ok(cached);
            }
        }
    }

    let mut result = VideoMetaResult {
        width: None,
        height: None,
        duration_sec: None,
        fps: None,
        thumbnail_path: None,
    };

    if let Some(ffprobe) = ffprobe_path() {
        let mut cmd = Command::new(ffprobe);
        cmd.args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_streams",
            "-show_format",
        ])
        .arg(path);
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        if let Ok(output) = cmd.output() {
            if output.status.success() {
                if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&output.stdout) {
                    if let Some(dur_str) = val
                        .get("format")
                        .and_then(|f| f.get("duration"))
                        .and_then(|d| d.as_str())
                    {
                        result.duration_sec = dur_str.parse::<f64>().ok();
                    }
                    if let Some(streams) = val.get("streams").and_then(|s| s.as_array()) {
                        for st in streams {
                            if st.get("codec_type").and_then(|t| t.as_str()) == Some("video") {
                                result.width =
                                    st.get("width").and_then(|v| v.as_u64()).map(|n| n as u32);
                                result.height =
                                    st.get("height").and_then(|v| v.as_u64()).map(|n| n as u32);
                                result.fps = st
                                    .get("avg_frame_rate")
                                    .and_then(|v| v.as_str())
                                    .and_then(parse_fps_fraction)
                                    .or_else(|| {
                                        st.get("r_frame_rate")
                                            .and_then(|v| v.as_str())
                                            .and_then(parse_fps_fraction)
                                    });
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    if !poster_file.is_file() {
        if let Some(ffmpeg) = ffmpeg_path() {
            let seek_sec = result
                .duration_sec
                .map(|d| (d * 0.12).min(2.0).max(0.0))
                .unwrap_or(0.5);
            let tmp = cache_dir().join(format!("vid_{key}.tmp.jpg"));
            let mut cmd = Command::new(ffmpeg);
            cmd.args(["-y", "-ss", &format!("{:.2}", seek_sec), "-i"])
                .arg(path)
                .args(["-frames:v", "1", "-vf", "scale='min(520,iw)':-2", "-q:v", "4"])
                .arg(&tmp);
            #[cfg(windows)]
            cmd.creation_flags(CREATE_NO_WINDOW);

            if let Ok(st) = cmd.status() {
                if st.success() && tmp.is_file() {
                    let _ = fs::rename(&tmp, &poster_file);
                }
            }
        }
    }

    if poster_file.is_file() {
        result.thumbnail_path = Some(poster_file.to_string_lossy().to_string());
    }

    if let Ok(json) = serde_json::to_string(&result) {
        let _ = fs::write(&meta_file, json);
    }

    Ok(result)
}

/// Clear all cached thumbnails & video probes to reclaim disk space.
pub fn clear_thumb_cache() -> Result<u64, String> {
    let dir = cache_dir();
    let mut removed = 0u64;
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            if fs::remove_file(entry.path()).is_ok() {
                removed += 1;
            }
        }
    }
    Ok(removed)
}
