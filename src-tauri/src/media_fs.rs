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
    Text,
    Markdown,
    Pdf,
    Docx,
    Folder,
    Unknown,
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

/// Image formats that Chromium/WebView2 can decode directly in <img> without conversion.
pub fn is_browser_native_image_ext(ext: &str) -> bool {
    matches!(
        ext,
        "jpg" | "jpeg" | "jfif" | "png" | "webp" | "gif" | "bmp" | "svg" | "avif" | "ico" | "cur"
    )
}

pub fn classify_extension(ext: &str) -> MediaKind {
    match ext {
        // All common + professional / camera RAW / HDR / designer image formats
        "jpg" | "jpeg" | "jfif" | "png" | "webp" | "gif" | "bmp" | "svg" | "avif" | "ico"
        | "cur" | "tif" | "tiff" | "heic" | "heif" | "psd" | "psb" | "tga" | "exr" | "hdr"
        | "dds" | "qoi" | "pnm" | "ppm" | "pgm" | "pbm" | "jxl" | "jp2" | "j2k" | "pcx"
        | "raw" | "cr2" | "cr3" | "nef" | "arw" | "dng" | "orf" | "rw2" | "raf" | "pef"
        | "srw" | "x3f" | "ai" | "eps" => MediaKind::Image,

        // Video formats
        "mp4" | "m4v" | "webm" | "mov" | "mkv" | "avi" | "ogv" | "wmv" | "flv" | "mts"
        | "m2ts" | "3gp" | "mpg" | "mpeg" => MediaKind::Video,

        // Audio formats
        "mp3" | "wav" | "flac" | "m4a" | "ogg" | "aac" | "opus" | "wma" | "aiff" | "aif"
        | "alac" | "ape" => MediaKind::Audio,

        // Markdown
        "md" | "markdown" | "mdx" | "mkd" => MediaKind::Markdown,

        // PDF
        "pdf" => MediaKind::Pdf,

        // Word documents
        "docx" | "doc" => MediaKind::Docx,

        // Plain text, subtitles, config & source code
        "txt" | "log" | "json" | "jsonc" | "json5" | "xml" | "yaml" | "yml" | "toml" | "ini"
        | "cfg" | "conf" | "properties" | "csv" | "tsv" | "env" | "gitignore" | "editorconfig"
        | "rs" | "ts" | "tsx" | "js" | "jsx" | "mjs" | "cjs" | "py" | "pyw" | "go" | "java"
        | "kt" | "kts" | "c" | "h" | "cpp" | "hpp" | "cc" | "cxx" | "cs" | "php" | "rb"
        | "swift" | "sql" | "sh" | "bash" | "zsh" | "bat" | "cmd" | "ps1" | "html" | "htm"
        | "css" | "scss" | "sass" | "less" | "vue" | "svelte" | "lua" | "r" | "dart" | "zig"
        | "lrc" | "srt" | "ass" | "vtt" | "nfo" | "rtf" => MediaKind::Text,

        _ => MediaKind::Unknown,
    }
}

pub fn is_visual_media_kind(kind: &MediaKind) -> bool {
    matches!(kind, MediaKind::Image | MediaKind::Video | MediaKind::Audio)
}

pub fn is_supported_media_path(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    is_visual_media_kind(&classify_extension(&ext.to_ascii_lowercase()))
}

fn system_time_to_ms(res: std::io::Result<std::time::SystemTime>) -> u64 {
    res.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn build_item_inner(path: &Path, visual_only: bool) -> Option<MediaItem> {
    let meta = fs::metadata(path).ok()?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_string();

    if meta.is_dir() {
        if visual_only {
            return None;
        }
        return Some(MediaItem {
            path: path.to_string_lossy().to_string(),
            name,
            ext: "folder".to_string(),
            kind: MediaKind::Folder,
            size: 0,
            modified_ms: system_time_to_ms(meta.modified()),
            created_ms: system_time_to_ms(meta.created()),
            width: None,
            height: None,
            duration_sec: None,
            fps: None,
            thumbnail_path: None,
        });
    }

    if !meta.is_file() {
        return None;
    }

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    // Detect extensionless well-known text files like README, LICENSE, Makefile, Dockerfile
    let kind = if ext.is_empty() {
        let lower_name = name.to_ascii_lowercase();
        if matches!(
            lower_name.as_str(),
            "readme" | "license" | "makefile" | "dockerfile" | "changelog" | "authors" | "notice"
        ) || lower_name.starts_with('.')
        {
            MediaKind::Text
        } else {
            MediaKind::Unknown
        }
    } else {
        classify_extension(&ext)
    };

    if visual_only && !is_visual_media_kind(&kind) {
        return None;
    }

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
    p.to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_ascii_lowercase()
}

/// Build payload for Main Window (Masonry Gallery + Immersive Viewer).
/// Keeps visual media (images/videos/audio) for directory scans, while still allowing
/// opening a single document file directly if explicitly requested.
pub fn build_payload_for_path(
    target: &Path,
    explorer_order: Option<Vec<PathBuf>>,
) -> Result<DirectoryPayload, String> {
    build_payload_internal(target, explorer_order, true)
}

/// Build payload for macOS-style Quick Look:
/// Supports ALL files and folders in exact Explorer order so arrow keys navigate seamlessly
/// and Explorer selection stays 1:1 synchronized.
pub fn build_payload_for_quicklook(
    target: &Path,
    explorer_order: Option<Vec<PathBuf>>,
) -> Result<DirectoryPayload, String> {
    build_payload_internal(target, explorer_order, false)
}

fn build_payload_internal(
    target: &Path,
    explorer_order: Option<Vec<PathBuf>>,
    visual_only: bool,
) -> Result<DirectoryPayload, String> {
    if !target.exists() {
        return Err(format!("路径不存在: {}", target.display()));
    }

    // In Quick Look mode, a selected folder is previewed as an item inside its parent directory!
    let (dir, active_file, opened_as_directory): (PathBuf, Option<PathBuf>, bool) =
        if target.is_dir() && visual_only {
            (target.to_path_buf(), None, true)
        } else {
            let parent = target
                .parent()
                .map(Path::to_path_buf)
                .unwrap_or_else(|| PathBuf::from("."));
            (parent, Some(target.to_path_buf()), false)
        };

    let mut items: Vec<MediaItem> = Vec::new();
    let mut from_explorer_order = false;

    if let Some(ordered_paths) = explorer_order {
        let mut seen = HashSet::new();
        for p in ordered_paths {
            let key = normalize_key(&p);
            if seen.insert(key) {
                if let Some(item) = build_item_inner(&p, visual_only) {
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
            .filter(|p| !visual_only || is_supported_media_path(p))
            .collect();

        // Natural alphanumeric sort matching Windows Explorer default (folders first in non-visual mode)
        paths.sort_by(|a, b| {
            if !visual_only {
                let ad = a.is_dir();
                let bd = b.is_dir();
                if ad != bd {
                    return bd.cmp(&ad);
                }
            }
            let an = a.file_name().and_then(|s| s.to_str()).unwrap_or("");
            let bn = b.file_name().and_then(|s| s.to_str()).unwrap_or("");
            natord::compare_ignore_case(an, bn)
        });

        for p in paths {
            if let Some(item) = build_item_inner(&p, visual_only) {
                items.push(item);
            }
        }
    }

    // Ensure the opened target is always included even if visual_only filtered it out
    if let Some(ref active) = active_file {
        let active_key = normalize_key(active);
        if !items
            .iter()
            .any(|item| normalize_key(Path::new(&item.path)) == active_key)
        {
            if let Some(item) = build_item_inner(active, false) {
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
        opened_as_directory,
    })
}
