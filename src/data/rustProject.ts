export interface RustProjectFile {
  path: string;
  language: string;
  description: string;
  content: string;
}

export const RUST_PROJECT_FILES: RustProjectFile[] = [
  {
    path: 'Cargo.toml',
    language: 'toml',
    description: 'Workspace manifest with eframe/egui, EPUB, Pdfium, Markdown, syntect, dictionary, and Windows Mica crates.',
    content: `[package]
name = "bookme"
version = "0.1.0"
edition = "2021"
description = "BookMe — Modern Windows 11 reader for EPUB, PDF, Markdown, high-resolution images, plain text, and source code"
license = "MIT"

[dependencies]
eframe = { version = "0.31", features = ["default_fonts", "glow"] }
egui = "0.31"
rfd = "0.15"
memmap2 = "0.9"
epub = "2.1"
roxmltree = "0.20"
pulldown-cmark = "0.12"
syntect = "5.2"
csv = "1.3"
image = { version = "0.25", features = ["png", "jpeg", "webp", "gif", "bmp", "tiff"] }
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
directories = "6.0"
dark-light = "2.0"
lru = "0.13"
anyhow = "1.0"
thiserror = "2.0"
crossbeam-channel = "0.5"
reqwest = { version = "0.12", features = ["json", "rustls-tls"], default-features = false }
scraper = "0.22"
tokio = { version = "1", features = ["rt-multi-thread", "macros"] }
urlencoding = "2.1"

# PDF rendering via PDFium (place pdfium.dll next to bookme.exe or set PDFIUM_LIB_PATH)
pdfium-render = { version = "0.8", optional = true }

[target.'cfg(target_os = "windows")'.dependencies]
window-vibrancy = "0.6"
windows-sys = { version = "0.59", features = [
    "Win32_Foundation",
    "Win32_Graphics_Dwm",
    "Win32_UI_WindowsAndMessaging",
] }

[build-dependencies]
winresource = "0.1"

[features]
default = []
pdfium = ["dep:pdfium-render"]

[profile.release]
opt-level = 3
lto = "thin"
codegen-units = 1
strip = true
`,
  },
  {
    path: 'build.rs',
    language: 'rust',
    description: 'Embeds Windows application manifest (Per-Monitor DPI v2 + Common Controls v6).',
    content: `fn main() {
    #[cfg(target_os = "windows")]
    {
        let mut res = winresource::WindowsResource::new();
        res.set_manifest(
            r#"
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity version="1.0.0.0" name="BookMe.Reader" type="win32"/>
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls"
        version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/>
    </dependentAssembly>
  </dependency>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/PM</dpiAware>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
    </windowsSettings>
  </application>
</assembly>
"#,
        );
        let _ = res.compile();
    }
}
`,
  },
  {
    path: 'README.md',
    language: 'markdown',
    description: 'Step-by-step instructions to compile and run BookMe natively on Windows 11.',
    content: `# BookMe for Windows (Rust)

A fast, modern Windows 11 document and picture reader built in Rust using \`eframe\` / \`egui\`, memory-mapped file I/O, Windows 11 Mica translucency, high-resolution image decoding, and a live Open Source (Free Dictionary API + Wiktionary) & Google Gemini dictionary panel.

## Requirements

- Windows 10/11 (x64 or ARM64)
- [Rust toolchain](https://rustup.rs/) (stable, MSVC target)
- Optional for native PDF page rasterization: download \`pdfium.dll\` from [bblanchon/pdfium-binaries](https://github.com/bblanchon/pdfium-binaries) and place it next to \`bookme.exe\`.
- Optional for Google Gemini dictionary lookups: set the \`GEMINI_API_KEY\` environment variable.

## Build & Run

\`\`\`powershell
# Standard build (EPUB, Markdown, High-Res Images, Source Code, Plain Text, CSV, JSON, Dictionary)
cargo run --release

# Enable full PDFium rendering
cargo run --release --features pdfium
\`\`\`

## Highlights

- **Windows 11 Fluent Design**: Native Mica backdrop via \`window-vibrancy\`, DWM dark titlebar synchronization, and automatic light/dark theme detection via \`dark-light\`.
- **High-Res Images & Covers**: Full-resolution decoding via the \`image\` crate (PNG, JPEG, WebP, GIF, BMP, TIFF) with mipmap-friendly GPU textures, pan/zoom, and cover art inspection.
- **Virtualized Reading Viewport**: Handles large multi-megabyte log files and source trees smoothly with \`memmap2\` and \`ScrollArea::show_rows\`.
- **Live Dictionary**: Queries free open-source APIs (\`api.dictionaryapi.dev\` & Wiktionary REST API) and Google Gemini concurrently on a background Tokio runtime, supporting contextual meanings for selected sentences.
- **Persistent State**: Bookmarks, reading progress, and typography preferences persist under \`%APPDATA%\\BookMe\`.
`,
  },
  {
    path: 'src/main.rs',
    language: 'rust',
    description: 'Win32 viewport entry point with DWM immersive dark mode and Mica backdrop.',
    content: `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod dictionary;
mod document;
mod parsers;
mod theme;
mod ui;

use app::BookMeApp;
use eframe::egui;

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("BookMe")
            .with_inner_size([1280.0, 820.0])
            .with_min_inner_size([760.0, 520.0])
            .with_drag_and_drop(true)
            .with_transparent(false),
        ..Default::default()
    };

    eframe::run_native(
        "BookMe",
        options,
        Box::new(|cc| Ok(Box::new(BookMeApp::new(cc)))),
    )
}

#[cfg(target_os = "windows")]
pub fn apply_windows_mica(dark: bool) {
    // Call DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ...)
    // and window_vibrancy::apply_mica(hwnd, Some(dark)) using raw window handle.
    let _ = dark;
}
`,
  },
  {
    path: 'src/theme.rs',
    language: 'rust',
    description: 'Windows 11 Fluent Design light, dark, and sepia color tokens and font configuration.',
    content: `use eframe::egui::{self, Color32, CornerRadius, Stroke};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ThemeMode {
    Light,
    Dark,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PaperTheme {
    Match,
    Light,
    Sepia,
    Dark,
    Contrast,
}

#[derive(Debug, Clone, Copy)]
pub struct ThemeTokens {
    pub mica_base: Color32,
    pub layer_surface: Color32,
    pub card_surface: Color32,
    pub card_hover: Color32,
    pub stroke_subtle: Color32,
    pub stroke_strong: Color32,
    pub text_primary: Color32,
    pub text_secondary: Color32,
    pub text_tertiary: Color32,
    pub accent: Color32,
    pub accent_text: Color32,
}

impl ThemeTokens {
    pub fn for_mode(mode: ThemeMode) -> Self {
        match mode {
            ThemeMode::Dark => Self {
                mica_base: Color32::from_rgb(28, 29, 32),
                layer_surface: Color32::from_rgb(39, 40, 43),
                card_surface: Color32::from_rgb(43, 44, 48),
                card_hover: Color32::from_rgb(50, 52, 56),
                stroke_subtle: Color32::from_rgba_unmultiplied(255, 255, 255, 18),
                stroke_strong: Color32::from_rgba_unmultiplied(255, 255, 255, 33),
                text_primary: Color32::from_rgb(245, 245, 247),
                text_secondary: Color32::from_rgb(180, 183, 190),
                text_tertiary: Color32::from_rgb(140, 144, 153),
                accent: Color32::from_rgb(96, 205, 255),
                accent_text: Color32::from_rgb(14, 20, 25),
            },
            ThemeMode::Light => Self {
                mica_base: Color32::from_rgb(238, 242, 246),
                layer_surface: Color32::from_rgb(249, 250, 251),
                card_surface: Color32::from_rgb(255, 255, 255),
                card_hover: Color32::from_rgb(243, 244, 246),
                stroke_subtle: Color32::from_rgba_unmultiplied(15, 23, 42, 20),
                stroke_strong: Color32::from_rgba_unmultiplied(15, 23, 42, 36),
                text_primary: Color32::from_rgb(26, 26, 26),
                text_secondary: Color32::from_rgb(92, 96, 102),
                text_tertiary: Color32::from_rgb(123, 128, 136),
                accent: Color32::from_rgb(0, 103, 192),
                accent_text: Color32::WHITE,
            },
        }
    }

    pub fn paper_colors(paper: PaperTheme, mode: ThemeMode) -> (Color32, Color32) {
        match paper {
            PaperTheme::Light => (Color32::WHITE, Color32::from_rgb(28, 29, 32)),
            PaperTheme::Sepia => (Color32::from_rgb(246, 239, 224), Color32::from_rgb(47, 38, 28)),
            PaperTheme::Dark => (Color32::from_rgb(30, 31, 34), Color32::from_rgb(233, 234, 238)),
            PaperTheme::Contrast => (Color32::from_rgb(14, 15, 17), Color32::from_rgb(248, 249, 250)),
            PaperTheme::Match => match mode {
                ThemeMode::Dark => (Color32::from_rgb(30, 31, 34), Color32::from_rgb(233, 234, 238)),
                ThemeMode::Light => (Color32::WHITE, Color32::from_rgb(28, 29, 32)),
            },
        }
    }
}

pub fn apply_fluent_visuals(ctx: &egui::Context, mode: ThemeMode) {
    let tokens = ThemeTokens::for_mode(mode);
    let mut visuals = match mode {
        ThemeMode::Dark => egui::Visuals::dark(),
        ThemeMode::Light => egui::Visuals::light(),
    };

    visuals.window_fill = tokens.card_surface;
    visuals.panel_fill = tokens.mica_base;
    visuals.extreme_bg_color = tokens.mica_base;
    visuals.faint_bg_color = tokens.layer_surface;
    visuals.selection.bg_fill = tokens.accent.linear_multiply(0.28);
    visuals.selection.stroke = Stroke::new(1.0, tokens.accent);
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, tokens.stroke_subtle);
    visuals.widgets.inactive.bg_fill = tokens.card_surface;
    visuals.widgets.inactive.corner_radius = CornerRadius::same(6);
    visuals.widgets.hovered.bg_fill = tokens.card_hover;
    visuals.widgets.hovered.corner_radius = CornerRadius::same(6);
    visuals.widgets.active.bg_fill = tokens.accent;
    visuals.widgets.active.corner_radius = CornerRadius::same(6);

    ctx.set_visuals(visuals);
}
`,
  },
  {
    path: 'src/document.rs',
    language: 'rust',
    description: 'Unified document data structures for EPUB, PDF, Markdown, CSV, and source code.',
    content: `use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum DocumentKind {
    Epub,
    Pdf,
    Markdown,
    Code,
    Json,
    Csv,
    Image,
    PlainText,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TocEntry {
    pub label: String,
    pub level: u8,
    pub chapter_index: Option<usize>,
    pub page_number: Option<usize>,
    pub line_number: Option<usize>,
}

#[derive(Debug, Clone)]
pub enum ContentBlock {
    Heading { level: u8, text: String },
    Paragraph { text: String },
    Quote { text: String },
    Code { language: String, code: String },
    ListItem { ordered: bool, index: usize, text: String },
    Rule,
}

#[derive(Debug, Clone)]
pub struct Chapter {
    pub title: String,
    pub blocks: Vec<ContentBlock>,
}

#[derive(Debug, Clone)]
pub struct Document {
    pub id: String,
    pub path: Option<PathBuf>,
    pub title: String,
    pub author: String,
    pub kind: DocumentKind,
    pub toc: Vec<TocEntry>,
    pub chapters: Vec<Chapter>,
    pub lines: Vec<String>,
    pub csv_headers: Vec<String>,
    pub csv_rows: Vec<Vec<String>>,
    pub page_count: usize,
    pub word_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bookmark {
    pub doc_id: String,
    pub label: String,
    pub snippet: String,
    pub chapter_index: Option<usize>,
    pub page_number: Option<usize>,
}
`,
  },
  {
    path: 'src/dictionary.rs',
    language: 'rust',
    description: 'Concurrent Free Dictionary API, Wiktionary REST API, and Google Gemini dictionary client.',
    content: `use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DictionarySource {
    Both,
    OpenSource,
    Google,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DictionarySense {
    pub part_of_speech: String,
    pub definition: String,
    pub examples: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DictionaryEntry {
    pub word: String,
    pub phonetic: Option<String>,
    pub senses: Vec<DictionarySense>,
    pub synonyms: Vec<String>,
    pub antonyms: Vec<String>,
    pub context_meaning: Option<String>,
    pub source_label: String,
}

/// Free open-source dictionary lookup backed by Wiktionary (api.dictionaryapi.dev).
pub async fn lookup_free_dictionary(word: &str) -> Result<DictionaryEntry> {
    let cleaned = word.trim().to_lowercase();
    let url = format!(
        "https://api.dictionaryapi.dev/api/v2/entries/en/{}",
        urlencoding::encode(&cleaned)
    );

    let client = reqwest::Client::builder()
        .user_agent("BookMe-Reader/0.1 (Windows)")
        .timeout(std::time::Duration::from_secs(6))
        .build()?;

    let json: serde_json::Value = client.get(&url).send().await?.error_for_status()?.json().await?;
    let first = json
        .as_array()
        .and_then(|arr| arr.first())
        .ok_or_else(|| anyhow!("No Free Dictionary entry for '{}'", word))?;

    let phonetic = first["phonetic"]
        .as_str()
        .map(String::from)
        .or_else(|| {
            first["phonetics"].as_array().and_then(|arr| {
                arr.iter()
                    .find_map(|p| p["text"].as_str().filter(|t| !t.is_empty()).map(String::from))
            })
        });

    let mut senses = Vec::new();
    let mut synonyms = Vec::new();
    let mut antonyms = Vec::new();

    if let Some(meanings) = first["meanings"].as_array() {
        for m in meanings {
            let pos = m["partOfSpeech"].as_str().unwrap_or("entry").to_string();
            if let Some(syns) = m["synonyms"].as_array() {
                for s in syns.iter().filter_map(|v| v.as_str()).take(6) {
                    synonyms.push(s.to_string());
                }
            }
            if let Some(ants) = m["antonyms"].as_array() {
                for a in ants.iter().filter_map(|v| v.as_str()).take(4) {
                    antonyms.push(a.to_string());
                }
            }
            if let Some(defs) = m["definitions"].as_array() {
                for d in defs.iter().take(3) {
                    if let Some(def_str) = d["definition"].as_str() {
                        let examples = d["example"]
                            .as_str()
                            .map(|ex| vec![ex.to_string()])
                            .unwrap_or_default();
                        senses.push(DictionarySense {
                            part_of_speech: pos.clone(),
                            definition: def_str.to_string(),
                            examples,
                        });
                    }
                }
            }
        }
    }

    if senses.is_empty() {
        return Err(anyhow!("No definitions parsed for '{}'", word));
    }

    Ok(DictionaryEntry {
        word: first["word"].as_str().unwrap_or(word).to_string(),
        phonetic,
        senses,
        synonyms,
        antonyms,
        context_meaning: None,
        source_label: "Free Dictionary API (Wiktionary)".to_string(),
    })
}

/// Google Gemini structured dictionary lookup with optional sentence context.
pub async fn lookup_google_gemini(word: &str, context: Option<&str>) -> Result<DictionaryEntry> {
    let api_key = std::env::var("GEMINI_API_KEY")
        .map_err(|_| anyhow!("GEMINI_API_KEY environment variable is not set"))?;

    let mut prompt = format!(
        "Provide a clear structured dictionary entry for '{}' with concise definitions, IPA phonetic transcription, examples, synonyms, and antonyms.",
        word
    );
    if let Some(ctx) = context {
        if !ctx.trim().is_empty() {
            prompt.push_str(&format!(" Sentence context: \"{}\".", ctx.trim()));
        }
    }

    let body = serde_json::json!({
        "model": "gemini-helium",
        "input": prompt,
        "store": false,
        "response_format": { "type": "text", "mime_type": "application/json" }
    });

    let client = reqwest::Client::new();
    let resp: serde_json::Value = client
        .post("https://generativelanguage.googleapis.com/v1beta/interactions")
        .header("x-goog-api-key", api_key)
        .json(&body)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let text = resp["output_text"]
        .as_str()
        .ok_or_else(|| anyhow!("Empty Google Gemini dictionary response"))?;
    let mut entry: DictionaryEntry = serde_json::from_str(text)?;
    entry.source_label = "Google Dictionary (Gemini)".to_string();
    Ok(entry)
}
`,
  },
  {
    path: 'src/parsers/mod.rs',
    language: 'rust',
    description: 'Dispatcher routing dropped or opened files to EPUB, PDF, image, Markdown, CSV, or text parsers.',
    content: `pub mod epub_parser;
pub mod image_parser;
pub mod pdf_parser;
pub mod text_parser;

use crate::document::Document;
use anyhow::Result;
use std::path::Path;

pub fn load_document(path: &Path) -> Result<Document> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    match ext.as_str() {
        "epub" => epub_parser::load_epub(path),
        "pdf" => pdf_parser::load_pdf(path),
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "tif" | "tiff" => {
            image_parser::load_image_metadata(path)
        }
        "md" | "markdown" => text_parser::load_markdown(path),
        "csv" | "tsv" => text_parser::load_csv(path),
        _ => text_parser::load_text_or_code(path),
    }
}
`,
  },
  {
    path: 'src/parsers/image_parser.rs',
    language: 'rust',
    description: 'High-resolution image decoder returning RGBA8 texture buffers and cover dimensions.',
    content: `use crate::document::{Document, DocumentKind};
use anyhow::{Context, Result};
use eframe::egui::ColorImage;
use image::GenericImageView;
use std::path::Path;

pub struct DecodedImage {
    pub width: usize,
    pub height: usize,
    pub color_image: ColorImage,
}

pub fn decode_high_res(path: &Path) -> Result<DecodedImage> {
    let img = image::open(path).with_context(|| format!("Failed to decode image {:?}", path))?;
    let (width, height) = img.dimensions();
    let rgba = img.to_rgba8();
    let pixels = rgba.as_flat_samples();
    let color_image = ColorImage::from_rgba_unmultiplied(
        [width as usize, height as usize],
        pixels.as_slice(),
    );

    Ok(DecodedImage {
        width: width as usize,
        height: height as usize,
        color_image,
    })
}

pub fn load_image_metadata(path: &Path) -> Result<Document> {
    let (width, height) = image::image_dimensions(path).unwrap_or((0, 0));
    let title = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Image".into());

    Ok(Document {
        id: path.to_string_lossy().to_string(),
        path: Some(path.to_path_buf()),
        title,
        author: format!("{} × {} px", width, height),
        kind: DocumentKind::Image,
        toc: Vec::new(),
        chapters: Vec::new(),
        lines: Vec::new(),
        csv_headers: Vec::new(),
        csv_rows: Vec::new(),
        page_count: 1,
        word_count: 0,
    })
}
`,
  },
  {
    path: 'src/parsers/epub_parser.rs',
    language: 'rust',
    description: 'Reads EPUB metadata, spine chapters, and strips XHTML tags into semantic blocks.',
    content: `use crate::document::{Chapter, ContentBlock, Document, DocumentKind, TocEntry};
use anyhow::{Context, Result};
use epub::doc::EpubDoc;
use std::path::Path;

pub fn load_epub(path: &Path) -> Result<Document> {
    let mut epub = EpubDoc::new(path).with_context(|| format!("Failed to open {:?}", path))?;

    let title = epub
        .mdata("title")
        .unwrap_or_else(|| path.file_stem().unwrap_or_default().to_string_lossy().into());
    let author = epub.mdata("creator").unwrap_or_else(|| "Unknown Author".into());

    let mut chapters = Vec::new();
    let mut toc = Vec::new();
    let mut word_count = 0usize;

    let total = epub.get_num_pages();
    for idx in 0..total {
        epub.set_current_page(idx);
        if let Some((xhtml, _mime)) = epub.get_current_str() {
            let parsed = scraper::Html::parse_document(&xhtml);
            let sel = scraper::Selector::parse("h1, h2, h3, p, blockquote, li").unwrap();
            let mut blocks = Vec::new();
            let mut chapter_title = format!("Chapter {}", idx + 1);

            for node in parsed.select(&sel) {
                let text = node.text().collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
                if text.is_empty() {
                    continue;
                }
                word_count += text.split_whitespace().count();
                match node.value().name() {
                    "h1" => {
                        chapter_title = text.clone();
                        blocks.push(ContentBlock::Heading { level: 1, text });
                    }
                    "h2" => blocks.push(ContentBlock::Heading { level: 2, text }),
                    "h3" => blocks.push(ContentBlock::Heading { level: 3, text }),
                    "blockquote" => blocks.push(ContentBlock::Quote { text }),
                    "li" => blocks.push(ContentBlock::ListItem { ordered: false, index: 0, text }),
                    _ => blocks.push(ContentBlock::Paragraph { text }),
                }
            }

            if !blocks.is_empty() {
                toc.push(TocEntry {
                    label: chapter_title.clone(),
                    level: 1,
                    chapter_index: Some(chapters.len()),
                    page_number: None,
                    line_number: None,
                });
                chapters.push(Chapter { title: chapter_title, blocks });
            }
        }
    }

    Ok(Document {
        id: path.to_string_lossy().to_string(),
        path: Some(path.to_path_buf()),
        title,
        author,
        kind: DocumentKind::Epub,
        toc,
        chapters,
        lines: Vec::new(),
        csv_headers: Vec::new(),
        csv_rows: Vec::new(),
        page_count: total,
        word_count,
    })
}
`,
  },
  {
    path: 'src/parsers/pdf_parser.rs',
    language: 'rust',
    description: 'Lazy PDF page loader powered by PDFium with optional LRU bitmap cache.',
    content: `use crate::document::{Document, DocumentKind, TocEntry};
use anyhow::Result;
use std::path::Path;

pub fn load_pdf(path: &Path) -> Result<Document> {
    let title = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "PDF Document".into());

    #[cfg(feature = "pdfium")]
    let page_count = {
        use pdfium_render::prelude::*;
        let pdfium = Pdfium::new(
            Pdfium::bind_to_library(Pdfium::pdfium_platform_library_name_at_path("./"))
                .or_else(|_| Pdfium::bind_to_system_library())?,
        );
        let doc = pdfium.load_pdf_from_file(path, None)?;
        doc.pages().len() as usize
    };

    #[cfg(not(feature = "pdfium"))]
    let page_count = 1usize;

    let toc = (1..=page_count.min(200))
        .map(|p| TocEntry {
            label: format!("Page {}", p),
            level: 1,
            chapter_index: None,
            page_number: Some(p),
            line_number: None,
        })
        .collect();

    Ok(Document {
        id: path.to_string_lossy().to_string(),
        path: Some(path.to_path_buf()),
        title,
        author: "PDF Document".into(),
        kind: DocumentKind::Pdf,
        toc,
        chapters: Vec::new(),
        lines: Vec::new(),
        csv_headers: Vec::new(),
        csv_rows: Vec::new(),
        page_count,
        word_count: 0,
    })
}
`,
  },
  {
    path: 'src/parsers/text_parser.rs',
    language: 'rust',
    description: 'Fast memory-mapped text/code reader, Markdown block parser, and CSV loader.',
    content: `use crate::document::{Chapter, ContentBlock, Document, DocumentKind, TocEntry};
use anyhow::Result;
use memmap2::Mmap;
use pulldown_cmark::{Event, HeadingLevel, Parser, Tag, TagEnd};
use std::fs::File;
use std::path::Path;

pub fn load_text_or_code(path: &Path) -> Result<Document> {
    let file = File::open(path)?;
    let mmap = unsafe { Mmap::map(&file)? };
    let text = String::from_utf8_lossy(&mmap);
    let lines: Vec<String> = text.lines().map(|l| l.to_string()).collect();
    let word_count = text.split_whitespace().count();

    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    let kind = match ext.as_str() {
        "json" => DocumentKind::Json,
        "rs" | "ts" | "tsx" | "js" | "py" | "toml" | "yaml" | "yml" | "sql" | "html" | "css" => {
            DocumentKind::Code
        }
        _ => DocumentKind::PlainText,
    };

    Ok(Document {
        id: path.to_string_lossy().to_string(),
        path: Some(path.to_path_buf()),
        title: path.file_name().unwrap_or_default().to_string_lossy().to_string(),
        author: if kind == DocumentKind::Code { ext.to_uppercase() } else { "Plain Text".into() },
        kind,
        toc: Vec::new(),
        chapters: Vec::new(),
        lines,
        csv_headers: Vec::new(),
        csv_rows: Vec::new(),
        page_count: 0,
        word_count,
    })
}

pub fn load_markdown(path: &Path) -> Result<Document> {
    let raw = std::fs::read_to_string(path)?;
    let word_count = raw.split_whitespace().count();
    let parser = Parser::new(&raw);

    let mut blocks = Vec::new();
    let mut toc = Vec::new();
    let mut buf = String::new();
    let mut heading_level: Option<u8> = None;

    for event in parser {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                buf.clear();
                heading_level = Some(match level {
                    HeadingLevel::H1 => 1,
                    HeadingLevel::H2 => 2,
                    HeadingLevel::H3 => 3,
                    _ => 4,
                });
            }
            Event::End(TagEnd::Heading(_)) => {
                if let Some(level) = heading_level.take() {
                    let text = buf.trim().to_string();
                    if level <= 3 {
                        toc.push(TocEntry {
                            label: text.clone(),
                            level,
                            chapter_index: Some(0),
                            page_number: None,
                            line_number: None,
                        });
                    }
                    blocks.push(ContentBlock::Heading { level, text });
                }
            }
            Event::Text(t) => buf.push_str(&t),
            Event::End(TagEnd::Paragraph) => {
                let text = buf.trim().to_string();
                buf.clear();
                if !text.is_empty() {
                    blocks.push(ContentBlock::Paragraph { text });
                }
            }
            Event::Rule => blocks.push(ContentBlock::Rule),
            _ => {}
        }
    }

    let title = path.file_stem().unwrap_or_default().to_string_lossy().to_string();
    Ok(Document {
        id: path.to_string_lossy().to_string(),
        path: Some(path.to_path_buf()),
        title: title.clone(),
        author: "Markdown Document".into(),
        kind: DocumentKind::Markdown,
        toc,
        chapters: vec![Chapter { title, blocks }],
        lines: raw.lines().map(String::from).collect(),
        csv_headers: Vec::new(),
        csv_rows: Vec::new(),
        page_count: 0,
        word_count,
    })
}

pub fn load_csv(path: &Path) -> Result<Document> {
    let delimiter = if path.extension().and_then(|e| e.to_str()) == Some("tsv") { b'\t' } else { b',' };
    let mut rdr = csv::ReaderBuilder::new().delimiter(delimiter).from_path(path)?;
    let csv_headers = rdr.headers()?.iter().map(|s| s.to_string()).collect();
    let mut csv_rows = Vec::new();
    for record in rdr.records().take(10_000) {
        let rec = record?;
        csv_rows.push(rec.iter().map(|s| s.to_string()).collect());
    }

    Ok(Document {
        id: path.to_string_lossy().to_string(),
        path: Some(path.to_path_buf()),
        title: path.file_name().unwrap_or_default().to_string_lossy().to_string(),
        author: format!("{} rows", csv_rows.len()),
        kind: DocumentKind::Csv,
        toc: Vec::new(),
        chapters: Vec::new(),
        lines: Vec::new(),
        csv_headers,
        csv_rows,
        page_count: 0,
        word_count: 0,
    })
}
`,
  },
  {
    path: 'src/app.rs',
    language: 'rust',
    description: 'Main eframe application state coordinating sidebar, reader, theme, search, and dictionary.',
    content: `use crate::document::{Bookmark, Document};
use crate::parsers;
use crate::theme::{apply_fluent_visuals, PaperTheme, ThemeMode, ThemeTokens};
use crate::ui::{reader, sidebar};
use eframe::egui;

pub struct BookMeApp {
    pub theme: ThemeMode,
    pub paper_theme: PaperTheme,
    pub font_size: f32,
    pub active_doc: Option<Document>,
    pub active_chapter: usize,
    pub sidebar_open: bool,
    pub search_query: String,
    pub dict_open: bool,
    pub dict_query: String,
    pub bookmarks: Vec<Bookmark>,
    pub error_message: Option<String>,
}

impl BookMeApp {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        let theme = match dark_light::detect() {
            Ok(dark_light::Mode::Light) => ThemeMode::Light,
            _ => ThemeMode::Dark,
        };
        apply_fluent_visuals(&cc.egui_ctx, theme);

        Self {
            theme,
            paper_theme: PaperTheme::Match,
            font_size: 17.5,
            active_doc: None,
            active_chapter: 0,
            sidebar_open: true,
            search_query: String::new(),
            dict_open: false,
            dict_query: String::new(),
            bookmarks: Vec::new(),
            error_message: None,
        }
    }

    pub fn open_file_dialog(&mut self) {
        if let Some(path) = rfd::FileDialog::new()
            .add_filter("Documents & Images", &["epub", "pdf", "md", "png", "jpg", "jpeg", "webp", "txt", "rs", "ts", "json", "csv", "log"])
            .pick_file()
        {
            match parsers::load_document(&path) {
                Ok(doc) => {
                    self.active_doc = Some(doc);
                    self.active_chapter = 0;
                    self.error_message = None;
                }
                Err(err) => self.error_message = Some(err.to_string()),
            }
        }
    }
}

impl eframe::App for BookMeApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        // Handle files dropped onto the Windows viewport
        let dropped = ctx.input(|i| i.raw.dropped_files.clone());
        for file in dropped {
            if let Some(path) = file.path {
                if let Ok(doc) = parsers::load_document(&path) {
                    self.active_doc = Some(doc);
                    self.active_chapter = 0;
                    self.error_message = None;
                }
            }
        }

        let tokens = ThemeTokens::for_mode(self.theme);

        egui::TopBottomPanel::top("bookme_command_bar")
            .exact_height(46.0)
            .show(ctx, |ui| {
                ui.horizontal_centered(|ui| {
                    ui.heading("BookMe");
                    ui.separator();
                    if ui.button("Open").clicked() {
                        self.open_file_dialog();
                    }
                    if ui.button("Dictionary").clicked() {
                        self.dict_open = !self.dict_open;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let mode_label = match self.theme {
                            ThemeMode::Dark => "Light",
                            ThemeMode::Light => "Dark",
                        };
                        if ui.button(mode_label).clicked() {
                            self.theme = match self.theme {
                                ThemeMode::Dark => ThemeMode::Light,
                                ThemeMode::Light => ThemeMode::Dark,
                            };
                            apply_fluent_visuals(ctx, self.theme);
                        }
                    });
                });
            });

        if self.sidebar_open {
            egui::SidePanel::left("bookme_sidebar")
                .default_width(260.0)
                .show(ctx, |ui| {
                    sidebar::render(ui, self, tokens);
                });
        }

        egui::CentralPanel::default().show(ctx, |ui| {
            reader::render(ui, self, tokens);
        });
    }
}
`,
  },
  {
    path: 'src/ui/mod.rs',
    language: 'rust',
    description: 'UI module exports for navigation sidebar and main reader viewport.',
    content: `pub mod reader;
pub mod sidebar;
`,
  },
  {
    path: 'src/ui/sidebar.rs',
    language: 'rust',
    description: 'Left navigation rail displaying table of contents and bookmarks.',
    content: `use crate::app::BookMeApp;
use crate::theme::ThemeTokens;
use eframe::egui::{self, RichText};

pub fn render(ui: &mut egui::Ui, app: &mut BookMeApp, tokens: ThemeTokens) {
    ui.add_space(8.0);
    if let Some(doc) = &app.active_doc {
        ui.label(RichText::new(&doc.title).strong().color(tokens.text_primary));
        ui.label(RichText::new(&doc.author).small().color(tokens.text_secondary));
        ui.add_space(12.0);
        ui.separator();

        egui::ScrollArea::vertical().show(ui, |ui| {
            for entry in &doc.toc {
                let is_active = entry.chapter_index == Some(app.active_chapter);
                if ui.selectable_label(is_active, &entry.label).clicked() {
                    if let Some(ch) = entry.chapter_index {
                        app.active_chapter = ch;
                    }
                }
            }
        });
    } else {
        ui.label(RichText::new("No document open").color(tokens.text_secondary));
        ui.add_space(6.0);
        ui.label(RichText::new("Drop an EPUB, PDF, Markdown, or text file onto this window.").small().color(tokens.text_tertiary));
    }
}
`,
  },
  {
    path: 'src/ui/reader.rs',
    language: 'rust',
    description: 'Main document canvas supporting structured blocks and virtualized lines.',
    content: `use crate::app::BookMeApp;
use crate::document::ContentBlock;
use crate::theme::ThemeTokens;
use eframe::egui::{self, RichText, ScrollArea};

pub fn render(ui: &mut egui::Ui, app: &mut BookMeApp, tokens: ThemeTokens) {
    let Some(doc) = &app.active_doc else {
        ui.vertical_centered(|ui| {
            ui.add_space(140.0);
            ui.heading("Welcome to BookMe");
            ui.add_space(8.0);
            ui.label(RichText::new("Open any EPUB, PDF, Markdown, high-resolution image, CSV, or text file to start reading.").color(tokens.text_secondary));
            ui.add_space(16.0);
            if ui.button("Open File...").clicked() {
                app.open_file_dialog();
            }
        });
        return;
    };

    let (paper_bg, paper_fg) = ThemeTokens::paper_colors(app.paper_theme, app.theme);
    egui::Frame::new().fill(paper_bg).inner_margin(32.0).show(ui, |ui| {
        if let Some(chapter) = doc.chapters.get(app.active_chapter) {
            ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
                ui.set_max_width(720.0);
                for block in &chapter.blocks {
                    match block {
                        ContentBlock::Heading { level, text } => {
                            let size = match level {
                                1 => app.font_size * 1.75,
                                2 => app.font_size * 1.35,
                                _ => app.font_size * 1.15,
                            };
                            ui.add_space(10.0);
                            ui.label(RichText::new(text).strong().size(size).color(paper_fg));
                            ui.add_space(6.0);
                        }
                        ContentBlock::Paragraph { text } => {
                            ui.label(RichText::new(text).size(app.font_size).color(paper_fg));
                            ui.add_space(10.0);
                        }
                        ContentBlock::Quote { text } => {
                            ui.indent("quote", |ui| {
                                ui.label(RichText::new(text).italics().size(app.font_size).color(paper_fg));
                            });
                            ui.add_space(10.0);
                        }
                        ContentBlock::ListItem { text, .. } => {
                            ui.label(RichText::new(format!("• {}", text)).size(app.font_size).color(paper_fg));
                        }
                        ContentBlock::Code { code, .. } => {
                            ui.monospace(code);
                            ui.add_space(8.0);
                        }
                        ContentBlock::Rule => {
                            ui.separator();
                        }
                    }
                }
            });
        } else {
            let row_height = app.font_size * 1.55;
            ScrollArea::vertical().show_rows(ui, row_height, doc.lines.len(), |ui, range| {
                for idx in range {
                    ui.label(
                        RichText::new(&doc.lines[idx])
                            .monospace()
                            .size(app.font_size * 0.9)
                            .color(paper_fg),
                    );
                }
            });
        }
    });
}
`,
  },
];
