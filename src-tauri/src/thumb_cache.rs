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

    let input = format!("{}|{}|{}", path.to_string_lossy().to_ascii_lowercase(), size, mtime);
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in input.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", hash)
}

fn find_tool_binary(exe_name: &str) -> Option<PathBuf> {
    // 1. Check alongside AuraLook executable (bundled portable mode)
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
    FFPROBE.get_or_init(|| find_tool_binary("ffprobe.exe")).clone()
}

/// Generate or retrieve a fast cached JPEG thumbnail (max 520px) for an image.
pub fn get_or_create_image_thumbnail(path: &Path) -> Result<String, String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    // Small SVGs/GIFs/ICOs are best served directly (preserves animation & vector crispness)
    if ext == "svg" || ext == "gif" || ext == "ico" {
        return Ok(path.to_string_lossy().to_string());
    }

    // Small files (< 180KB) don't need re-encoding
    if let Ok(meta) = fs::metadata(path) {
        if meta.len() < 180 * 1024 {
            return Ok(path.to_string_lossy().to_string());
        }
    }

    let key = cache_key(path);
    let dest = cache_dir().join(format!("img_{key}.jpg"));
    if dest.is_file() {
        return Ok(dest.to_string_lossy().to_string());
    }

    let img = image::open(path).map_err(|e| format!("无法解码图片: {e}"))?;
    let thumb = img.resize(520, 520, image::imageops::FilterType::Triangle);
    let rgb = thumb.to_rgb8();

    let tmp = cache_dir().join(format!("img_{key}.tmp.jpg"));
    rgb.save_with_format(&tmp, image::ImageFormat::Jpeg)
        .map_err(|e| format!("无法保存缩略图: {e}"))?;
    let _ = fs::rename(&tmp, &dest);

    if dest.is_file() {
        Ok(dest.to_string_lossy().to_string())
    } else {
        Ok(path.to_string_lossy().to_string())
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
            cmd.args([
                "-y",
                "-ss",
                &format!("{:.2}", seek_sec),
                "-i",
            ])
            .arg(path)
            .args([
                "-frames:v",
                "1",
                "-vf",
                "scale='min(520,iw)':-2",
                "-q:v",
                "4",
            ])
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
