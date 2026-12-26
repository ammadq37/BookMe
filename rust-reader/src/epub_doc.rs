use std::path::Path;

use anyhow::{anyhow, Result};
use epub::doc::EpubDoc;

pub struct ChapterText {
    pub title: String,
    pub text: String,
}

pub struct EpubBook {
    pub title: String,
    pub author: String,
    pub cover: Option<Vec<u8>>,
    pub chapters: Vec<ChapterText>,
}

pub fn load_epub(path: &Path) -> Result<EpubBook> {
    let mut doc = EpubDoc::new(path).map_err(|e| anyhow!("Failed to open EPUB file: {e:?}"))?;

    let fallback_title = path
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Untitled".to_string());

    let title = doc.get_title().unwrap_or(fallback_title);
    let author = doc
        .mdata("creator")
        .or_else(|| doc.mdata("author"))
        .map(|m| m.value.clone())
        .unwrap_or_default();
    let cover = doc.get_cover().map(|(bytes, _mime)| bytes);

    let chapter_count = doc.get_num_chapters();
    let mut chapters = Vec::with_capacity(chapter_count);
    for index in 0..chapter_count {
        if !doc.set_current_chapter(index) {
            continue;
        }
        if let Some((html, _mime)) = doc.get_current_str() {
            let text = html_to_text(&html);
            if text.trim().is_empty() {
                continue;
            }
            let title = first_line(&text)
                .map(str::to_string)
                .unwrap_or_else(|| format!("Chapter {}", index + 1));
            chapters.push(ChapterText { title, text });
        }
    }

    if chapters.is_empty() {
        return Err(anyhow!("This EPUB contains no readable text chapters"));
    }

    Ok(EpubBook {
        title,
        author,
        cover,
        chapters,
    })
}

fn first_line(text: &str) -> Option<&str> {
    text.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .filter(|line| line.len() <= 120)
}

/// Converts EPUB XHTML chapter content to plain readable text.
pub fn html_to_text(html: &str) -> String {
    let cleaned = strip_raw_blocks(html);

    let mut out = String::with_capacity(cleaned.len());
    let mut rest = cleaned.as_str();
    while let Some(pos) = rest.find('<') {
        out.push_str(&rest[..pos]);
        rest = &rest[pos..];
        let Some(end) = rest.find('>') else {
            break;
        };
        let tag = &rest[1..end];
        let name = tag
            .trim_start_matches('/')
            .split(|c: char| c.is_whitespace() || c == '/')
            .next()
            .unwrap_or("")
            .to_ascii_lowercase();
        if is_block_tag(&name) {
            out.push('\n');
        }
        rest = &rest[end + 1..];
    }
    out.push_str(rest);

    normalize(&decode_entities(&out))
}

fn is_block_tag(name: &str) -> bool {
    matches!(
        name,
        "p" | "div" | "br" | "hr" | "li" | "ul" | "ol" | "h1" | "h2" | "h3" | "h4" | "h5"
            | "h6" | "tr" | "table" | "section" | "article" | "header" | "footer"
            | "blockquote" | "pre" | "body" | "html" | "head"
    )
}

/// Removes `<script>...</script>` and `<style>...</style>` blocks entirely.
fn strip_raw_blocks(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    loop {
        let Some(pos) = rest.find('<') else {
            out.push_str(rest);
            break;
        };
        out.push_str(&rest[..pos]);
        rest = &rest[pos..];
        let Some(end) = rest.find('>') else {
            out.push_str(rest);
            break;
        };
        let tag = &rest[1..end];
        let name = tag
            .trim_start_matches('/')
            .split(|c: char| c.is_whitespace() || c == '/')
            .next()
            .unwrap_or("")
            .to_ascii_lowercase();
        if (name == "script" || name == "style") && !tag.starts_with('/') {
            let close = format!("</{name}>");
            let after = &rest[end + 1..];
            match after.to_ascii_lowercase().find(&close) {
                Some(close_pos) => rest = &after[close_pos + close.len()..],
                None => break,
            }
        } else {
            out.push('<');
            out.push_str(tag);
            out.push('>');
            rest = &rest[end + 1..];
        }
    }
    out
}

fn decode_entities(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(pos) = rest.find('&') {
        out.push_str(&rest[..pos]);
        rest = &rest[pos..];
        let Some(end) = rest.find(';') else {
            out.push_str(rest);
            return out;
        };
        let entity = &rest[1..end];
        let decoded = match entity {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            "nbsp" => Some(' '),
            _ => entity
                .strip_prefix("#x")
                .or_else(|| entity.strip_prefix("#X"))
                .and_then(|hex| u32::from_str_radix(hex, 16).ok())
                .or_else(|| {
                    entity
                        .strip_prefix('#')
                        .and_then(|dec| dec.parse::<u32>().ok())
                })
                .and_then(char::from_u32),
        };
        match decoded {
            Some(c) => out.push(c),
            None => out.push_str(&rest[..=end]),
        }
        rest = &rest[end + 1..];
    }
    out.push_str(rest);
    out
}

/// Collapses runs of blank lines and trims each line.
fn normalize(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut pending_breaks = 0usize;
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() {
            pending_breaks += 1;
            continue;
        }
        if !result.is_empty() {
            let breaks = if pending_breaks == 0 { 1 } else { 2 };
            for _ in 0..breaks {
                result.push('\n');
            }
        }
        result.push_str(line);
        pending_breaks = 0;
    }
    result
}

#[cfg(test)]
mod tests {
    use super::html_to_text;

    #[test]
    fn strips_tags_and_decodes_entities() {
        let html = "<html><body><h1>Hello &amp; Welcome</h1><p>Some <b>bold</b> text&nbsp;here.</p><script>var x = 1;</script></body></html>";
        let text = html_to_text(html);
        assert!(text.contains("Hello & Welcome"));
        assert!(text.contains("Some bold text here."));
        assert!(!text.contains("var x"));
        assert!(!text.contains('<'));
    }

    #[test]
    fn block_tags_create_paragraph_breaks() {
        let html = "<h1>Title</h1><p>First paragraph.</p><p>Second<br>line.</p>";
        let text = html_to_text(html);
        assert_eq!(text, "Title\n\nFirst paragraph.\n\nSecond\nline.");
    }

    #[test]
    fn numeric_entities() {
        assert_eq!(html_to_text("a &#65; b &#x42; c"), "a A b B c");
    }

    #[test]
    fn style_blocks_removed_case_insensitive() {
        let html = "<STYLE>body { color: red; }</STYLE><p>Visible</p>";
        assert_eq!(html_to_text(html), "Visible");
    }
}

#[cfg(test)]
mod integration {
    use std::io::Write;
    use std::path::{Path, PathBuf};

    use super::load_epub;

    const CONTAINER_XML: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"#;

    const CONTENT_OPF: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="book-id" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Test Book</dc:title>
    <dc:creator>Test Author</dc:creator>
    <dc:identifier id="book-id">test-book-id</dc:identifier>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>"#;

    const CH1_XHTML: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Chapter One</title></head>
<body><h1>Chapter One</h1><p>Hello &amp; welcome to the first chapter.</p></body>
</html>"#;

    const CH2_XHTML: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Chapter Two</title></head>
<body><h1>Chapter Two</h1><p>Second chapter body text.</p></body>
</html>"#;

    fn write_test_epub(dir: &Path) -> PathBuf {
        let path = dir.join("test-book.epub");
        let file = std::fs::File::create(&path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);

        // The mimetype entry must be first and uncompressed per the EPUB spec.
        zip.start_file(
            "mimetype",
            zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Stored),
        )
        .unwrap();
        zip.write_all(b"application/epub+zip").unwrap();

        for (name, content) in [
            ("META-INF/container.xml", CONTAINER_XML),
            ("OEBPS/content.opf", CONTENT_OPF),
            ("OEBPS/ch1.xhtml", CH1_XHTML),
            ("OEBPS/ch2.xhtml", CH2_XHTML),
        ] {
            zip.start_file(name, options).unwrap();
            zip.write_all(content.as_bytes()).unwrap();
        }

        zip.finish().unwrap();
        path
    }

    #[test]
    fn loads_epub_book_with_chapters() {
        let dir = std::env::temp_dir().join(format!("bookme-epub-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = write_test_epub(&dir);

        let book = load_epub(&path).expect("test EPUB should load");

        assert_eq!(book.title, "Test Book");
        assert_eq!(book.author, "Test Author");
        assert_eq!(book.chapters.len(), 2);
        assert_eq!(book.chapters[0].title, "Chapter One");
        assert!(book.chapters[0].text.contains("Hello & welcome"));
        assert_eq!(book.chapters[1].title, "Chapter Two");
        assert!(book.chapters[1].text.contains("Second chapter body text."));

        std::fs::remove_dir_all(&dir).ok();
    }
}
