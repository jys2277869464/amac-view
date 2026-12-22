use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum MediaKind {
    Image,
    Video,
    Audio,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaItem {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub kind: MediaKind,
    pub size: u64,
    pub modified_ms: u64,
    pub created_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_sec: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryPayload {
    pub directory: String,
    pub items: Vec<MediaItem>,
    pub active_index: usize,
    pub from_explorer_order: bool,
    pub opened_as_directory: bool,
}

pub fn classify_extension(ext: &str) -> Option<MediaKind> {
    match ext {
        "jpg" | "jpeg" | "jfif" | "png" | "webp" | "gif" | "bmp" | "svg" | "avif" | "ico"
        | "tif" | "tiff" => Some(MediaKind::Image),
        "mp4" | "m4v" | "webm" | "mov" | "mkv" | "avi" | "ogv" => Some(MediaKind::Video),
        "mp3" | "wav" | "flac" | "m4a" | "ogg" | "aac" | "opus" => Some(MediaKind::Audio),
        _ => None,
    }
}

pub fn is_supported_media_path(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    classify_extension(&ext.to_ascii_lowercase()).is_some()
}

fn system_time_to_ms(res: std::io::Result<std::time::SystemTime>) -> u64 {
    res.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn build_media_item(path: &Path) -> Option<MediaItem> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    let kind = classify_extension(&ext)?;
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() {
        return None;
    }

    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_string();

    let (width, height) = if kind == MediaKind::Image && ext != "svg" {
        match imagesize::size(path) {
            Ok(dim) if dim.width > 0 && dim.height > 0 => {
                (Some(dim.width as u32), Some(dim.height as u32))
            }
            _ => (None, None),
        }
    } else {
        (None, None)
    };

    Some(MediaItem {
        path: path.to_string_lossy().to_string(),
        name,
        ext,
        kind,
        size: meta.len(),
        modified_ms: system_time_to_ms(meta.modified()),
        created_ms: system_time_to_ms(meta.created()),
        width,
        height,
        duration_sec: None,
        fps: None,
        thumbnail_path: None,
    })
}

fn normalize_key(p: &Path) -> String {
    p.to_string_lossy().replace('/', "\\").to_ascii_lowercase()
}

pub fn build_payload_for_path(
    target: &Path,
    explorer_order: Option<Vec<PathBuf>>,
) -> Result<DirectoryPayload, String> {
    if !target.exists() {
        return Err(format!("路径不存在: {}", target.display()));
    }

    let (dir, active_file): (PathBuf, Option<PathBuf>) = if target.is_dir() {
        (target.to_path_buf(), None)
    } else {
        let parent = target
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."));
        (parent, Some(target.to_path_buf()))
    };

    let mut items: Vec<MediaItem> = Vec::new();
    let mut from_explorer_order = false;

    if let Some(ordered_paths) = explorer_order {
        let mut seen = HashSet::new();
        for p in ordered_paths {
            let key = normalize_key(&p);
            if seen.insert(key) {
                if let Some(item) = build_media_item(&p) {
                    items.push(item);
                }
            }
        }
        if !items.is_empty() {
            from_explorer_order = true;
        }
    }

    if items.is_empty() {
        let entries = fs::read_dir(&dir).map_err(|e| format!("无法读取目录: {e}"))?;
        let mut paths: Vec<PathBuf> = entries
            .filter_map(|e| e.ok().map(|entry| entry.path()))
            .filter(|p| is_supported_media_path(p))
            .collect();

        // Natural alphanumeric sort matching Windows Explorer default
        paths.sort_by(|a, b| {
            let an = a.file_name().and_then(|s| s.to_str()).unwrap_or("");
            let bn = b.file_name().and_then(|s| s.to_str()).unwrap_or("");
            natord::compare_ignore_case(an, bn)
        });

        for p in paths {
            if let Some(item) = build_media_item(&p) {
                items.push(item);
            }
        }
    }

    // Ensure the opened file is included even if directory scan missed it
    if let Some(ref active) = active_file {
        let active_key = normalize_key(active);
        if !items
            .iter()
            .any(|item| normalize_key(Path::new(&item.path)) == active_key)
        {
            if let Some(item) = build_media_item(active) {
                items.insert(0, item);
            }
        }
    }

    let active_index = if let Some(ref active) = active_file {
        let active_key = normalize_key(active);
        items
            .iter()
            .position(|item| normalize_key(Path::new(&item.path)) == active_key)
            .unwrap_or(0)
    } else {
        0
    };

    Ok(DirectoryPayload {
        directory: dir.to_string_lossy().to_string(),
        items,
        active_index,
        from_explorer_order,
        opened_as_directory: active_file.is_none(),
    })
}
