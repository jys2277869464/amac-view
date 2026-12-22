use crate::media_fs::{classify_extension, is_visual_media_kind, MediaKind};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;
use std::process::Command;
use std::time::UNIX_EPOCH;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextPreviewResult {
    pub content: String,
    pub encoding: String,
    pub total_bytes: u64,
    pub truncated: bool,
    pub line_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryPreviewResult {
    pub base64: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderChildPreview {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub kind: MediaKind,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderPreviewResult {
    pub path: String,
    pub name: String,
    pub file_count: usize,
    pub folder_count: usize,
    pub media_count: usize,
    pub total_size: u64,
    pub size_truncated: bool,
    pub modified_ms: u64,
    pub children: Vec<FolderChildPreview>,
}

const MAX_TEXT_BYTES: usize = 512 * 1024; // 512 KB for snappy preview
const MAX_BINARY_BYTES: u64 = 45 * 1024 * 1024; // 45 MB cap for PDF/DOCX in-memory preview

fn strip_rtf_basic(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len() / 2);
    let chars: Vec<char> = raw.chars().collect();
    let mut i = 0;
    let mut depth = 0i32;
    let mut skip_group = false;

    while i < chars.len() {
        let ch = chars[i];
        match ch {
            '{' => {
                depth += 1;
                // Skip header/fonttbl/colortbl/stylesheet groups
                let rest: String = chars[i + 1..(i + 16).min(chars.len())].iter().collect();
                if rest.starts_with("\\fonttbl")
                    || rest.starts_with("\\colortbl")
                    || rest.starts_with("\\stylesheet")
                    || rest.starts_with("\\info")
                    || rest.starts_with("\\*")
                {
                    skip_group = true;
                }
                i += 1;
            }
            '}' => {
                depth -= 1;
                if depth <= 1 {
                    skip_group = false;
                }
                i += 1;
            }
            '\\' => {
                i += 1;
                if i >= chars.len() {
                    break;
                }
                let next = chars[i];
                if next == '\\' || next == '{' || next == '}' {
                    if !skip_group {
                        out.push(next);
                    }
                    i += 1;
                } else if next == '\'' && i + 2 < chars.len() {
                    i += 3;
                } else if next == '~' {
                    if !skip_group {
                        out.push(' ');
                    }
                    i += 1;
                } else {
                    let start = i;
                    while i < chars.len() && chars[i].is_ascii_alphabetic() {
                        i += 1;
                    }
                    let word: String = chars[start..i].iter().collect();
                    // Skip optional numeric parameter
                    if i < chars.len() && (chars[i] == '-' || chars[i].is_ascii_digit()) {
                        i += 1;
                        while i < chars.len() && chars[i].is_ascii_digit() {
                            i += 1;
                        }
                    }
                    if i < chars.len() && chars[i] == ' ' {
                        i += 1;
                    }
                    if !skip_group {
                        if word == "par" || word == "line" {
                            out.push('\n');
                        } else if word == "tab" {
                            out.push('\t');
                        }
                    }
                }
            }
            '\r' | '\n' => {
                i += 1;
            }
            _ => {
                if !skip_group {
                    out.push(ch);
                }
                i += 1;
            }
        }
    }
    out.trim().to_string()
}

/// Read text/code/markdown/RTF with automatic UTF-8 / UTF-16 / GB18030 encoding detection.
pub fn read_text_preview(path: &Path) -> Result<TextPreviewResult, String> {
    let meta = fs::metadata(path).map_err(|e| format!("无法读取文件信息: {e}"))?;
    let total_bytes = meta.len();

    let mut file = File::open(path).map_err(|e| format!("无法打开文件: {e}"))?;
    let to_read = (total_bytes as usize).min(MAX_TEXT_BYTES);
    let mut buf = vec![0u8; to_read];
    let n = file
        .read(&mut buf)
        .map_err(|e| format!("读取文件内容失败: {e}"))?;
    buf.truncate(n);

    let (decoded, encoding_name) = if buf.starts_with(&[0xEF, 0xBB, 0xBF]) {
        (
            String::from_utf8_lossy(&buf[3..]).into_owned(),
            "UTF-8 BOM".to_string(),
        )
    } else if buf.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = encoding_rs::UTF_16LE.decode(&buf[2..]);
        (cow.into_owned(), "UTF-16 LE".to_string())
    } else if buf.starts_with(&[0xFE, 0xFF]) {
        let (cow, _, _) = encoding_rs::UTF_16BE.decode(&buf[2..]);
        (cow.into_owned(), "UTF-16 BE".to_string())
    } else if let Ok(valid_utf8) = std::str::from_utf8(&buf) {
        (valid_utf8.to_string(), "UTF-8".to_string())
    } else {
        // Fallback to GB18030 (superset of GBK/GB2312) which covers Chinese Windows TXT files cleanly
        let (cow, _, had_errors) = encoding_rs::GB18030.decode(&buf);
        if !had_errors {
            (cow.into_owned(), "GBK / GB18030".to_string())
        } else {
            (
                String::from_utf8_lossy(&buf).into_owned(),
                "UTF-8 (lossy)".to_string(),
            )
        }
    };

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    let content = if ext == "rtf" && decoded.trim_start().starts_with("{\\rtf") {
        strip_rtf_basic(&decoded)
    } else {
        decoded
    };

    let line_count = content.lines().count().max(1);
    Ok(TextPreviewResult {
        content,
        encoding: encoding_name,
        total_bytes,
        truncated: total_bytes > MAX_TEXT_BYTES as u64,
        line_count,
    })
}

/// Read binary file (PDF / DOCX) as Base64 for zero-CORS in-webview rendering.
pub fn read_binary_base64(path: &Path) -> Result<BinaryPreviewResult, String> {
    let meta = fs::metadata(path).map_err(|e| format!("无法读取文件信息: {e}"))?;
    let size = meta.len();
    if size > MAX_BINARY_BYTES {
        return Err(format!(
            "文件体积过大 ({:.1} MB)，超出快速预览上限 (45 MB)，请使用默认应用打开",
            size as f64 / (1024.0 * 1024.0)
        ));
    }
    let bytes = fs::read(path).map_err(|e| format!("读取文件失败: {e}"))?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(BinaryPreviewResult {
        base64: encoded,
        size,
    })
}

/// Inspect a folder rapidly for macOS-style Quick Look folder preview card.
pub fn inspect_folder_preview(path: &Path) -> Result<FolderPreviewResult, String> {
    let meta = fs::metadata(path).map_err(|e| format!("无法读取文件夹信息: {e}"))?;
    if !meta.is_dir() {
        return Err("目标不是文件夹".to_string());
    }

    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string());

    let modified_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let mut file_count = 0usize;
    let mut folder_count = 0usize;
    let mut media_count = 0usize;
    let mut children: Vec<FolderChildPreview> = Vec::new();

    if let Ok(entries) = fs::read_dir(path) {
        let mut raw_entries: Vec<_> = entries.flatten().collect();
        raw_entries.sort_by(|a, b| {
            let ad = a.path().is_dir();
            let bd = b.path().is_dir();
            if ad != bd {
                return bd.cmp(&ad);
            }
            let an = a.file_name();
            let bn = b.file_name();
            natord::compare_ignore_case(&an.to_string_lossy(), &bn.to_string_lossy())
        });

        for entry in raw_entries {
            let p = entry.path();
            let Ok(m) = entry.metadata() else {
                continue;
            };
            let is_dir = m.is_dir();
            let kind = if is_dir {
                folder_count += 1;
                MediaKind::Folder
            } else {
                file_count += 1;
                let ext = p
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                let k = classify_extension(&ext);
                if is_visual_media_kind(&k) {
                    media_count += 1;
                }
                k
            };

            if children.len() < 18 {
                children.push(FolderChildPreview {
                    name: entry.file_name().to_string_lossy().to_string(),
                    path: p.to_string_lossy().to_string(),
                    is_dir,
                    kind,
                    size: if is_dir { 0 } else { m.len() },
                });
            }
        }
    }

    // Bounded fast recursive size calculation (max 4000 nodes so huge drives never stall Quick Look)
    let mut total_size = 0u64;
    let mut visited = 0usize;
    let mut size_truncated = false;
    let mut stack = vec![path.to_path_buf()];
    while let Some(dir) = stack.pop() {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                visited += 1;
                if visited > 4000 {
                    size_truncated = true;
                    break;
                }
                if let Ok(m) = entry.metadata() {
                    if m.is_file() {
                        total_size = total_size.saturating_add(m.len());
                    } else if m.is_dir() {
                        stack.push(entry.path());
                    }
                }
            }
        }
        if size_truncated {
            break;
        }
    }

    Ok(FolderPreviewResult {
        path: path.to_string_lossy().to_string(),
        name,
        file_count,
        folder_count,
        media_count,
        total_size,
        size_truncated,
        modified_ms,
        children,
    })
}

fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Pure-Rust native `.docx` to clean HTML converter (reads `word/document.xml` from ZIP).
/// Supports paragraphs, headings, bold, italic, line breaks, and tables with zero JS/Node dependencies.
pub fn read_docx_html(path: &Path) -> Result<String, String> {
    use quick_xml::events::Event;
    use quick_xml::Reader;

    let file = File::open(path).map_err(|e| format!("无法打开 Word 文档: {e}"))?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("不是有效的 .docx 压缩文档: {e}"))?;
    let mut doc_xml = archive
        .by_name("word/document.xml")
        .map_err(|_| "文档中缺少 word/document.xml".to_string())?;

    let mut xml_str = String::new();
    doc_xml
        .read_to_string(&mut xml_str)
        .map_err(|e| format!("读取 Word 内容失败: {e}"))?;

    let mut reader = Reader::from_str(&xml_str);
    reader.config_mut().trim_text(false);

    let mut html = String::with_capacity(xml_str.len() / 2);
    let mut in_text = false;
    let mut in_para = false;
    let mut para_buf = String::new();
    let mut para_tag = "p";
    let mut run_bold = false;
    let mut run_italic = false;
    let mut in_rpr = false;

    loop {
        match reader.read_event() {
            Ok(Event::Start(ref e)) => match e.local_name().as_ref() {
                b"tbl" => html.push_str("<table><tbody>"),
                b"tr" => html.push_str("<tr>"),
                b"tc" => html.push_str("<td>"),
                b"p" => {
                    in_para = true;
                    para_buf.clear();
                    para_tag = "p";
                }
                b"r" => {
                    run_bold = false;
                    run_italic = false;
                }
                b"rPr" => in_rpr = true,
                b"b" if in_rpr => run_bold = true,
                b"i" if in_rpr => run_italic = true,
                b"t" => in_text = true,
                _ => {}
            },
            Ok(Event::Empty(ref e)) => match e.local_name().as_ref() {
                b"b" if in_rpr => run_bold = true,
                b"i" if in_rpr => run_italic = true,
                b"br" if in_para => para_buf.push_str("<br/>"),
                b"tab" if in_para => para_buf.push_str("&emsp;"),
                b"pStyle" if in_para => {
                    for attr in e.attributes().flatten() {
                        if attr.key.local_name().as_ref() == b"val" {
                            let val = String::from_utf8_lossy(&attr.value).to_ascii_lowercase();
                            if val.contains("heading1") || val == "1" || val == "title" {
                                para_tag = "h1";
                            } else if val.contains("heading2") || val == "2" {
                                para_tag = "h2";
                            } else if val.contains("heading3") || val == "3" {
                                para_tag = "h3";
                            }
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Text(e)) if in_text && in_para => {
                if let Ok(txt) = e.unescape() {
                    let escaped = escape_html(&txt);
                    if run_bold && run_italic {
                        para_buf.push_str("<strong><em>");
                        para_buf.push_str(&escaped);
                        para_buf.push_str("</em></strong>");
                    } else if run_bold {
                        para_buf.push_str("<strong>");
                        para_buf.push_str(&escaped);
                        para_buf.push_str("</strong>");
                    } else if run_italic {
                        para_buf.push_str("<em>");
                        para_buf.push_str(&escaped);
                        para_buf.push_str("</em>");
                    } else {
                        para_buf.push_str(&escaped);
                    }
                }
            }
            Ok(Event::End(ref e)) => match e.local_name().as_ref() {
                b"t" => in_text = false,
                b"rPr" => in_rpr = false,
                b"p" => {
                    in_para = false;
                    if !para_buf.trim().is_empty() {
                        html.push('<');
                        html.push_str(para_tag);
                        html.push('>');
                        html.push_str(&para_buf);
                        html.push_str("</");
                        html.push_str(para_tag);
                        html.push('>');
                    }
                    para_buf.clear();
                }
                b"tc" => html.push_str("</td>"),
                b"tr" => html.push_str("</tr>"),
                b"tbl" => html.push_str("</tbody></table>"),
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(e) => return Err(format!("解析 Word XML 失败: {e}")),
            _ => {}
        }
    }

    Ok(html)
}

/// Open any file or folder using Windows default associated application.
pub fn open_with_default_app(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        let normalized = path.to_string_lossy().replace('/', "\\");
        Command::new("cmd.exe")
            .args(["/C", "start", "", &normalized])
            .creation_flags(0x08000000)
            .spawn()
            .map_err(|e| format!("无法用默认应用打开: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Ok(())
    }
}
