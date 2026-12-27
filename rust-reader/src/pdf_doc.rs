use std::path::Path;

use anyhow::{anyhow, Result};
use pdfium_render::prelude::*;

/// Target pixel width when rendering PDF pages for display.
pub const RENDER_WIDTH: i32 = 1100;

/// Wraps the PDFium dynamic library. The library is leaked to `'static` so
/// loaded documents can be stored in the application state without
/// self-referential lifetimes.
pub struct PdfEngine {
    pdfium: &'static Pdfium,
}

impl PdfEngine {
    pub fn load() -> Result<PdfEngine> {
        let bindings = Pdfium::bind_to_system_library().or_else(|system_err| {
            // Fall back to a library placed next to the executable (the
            // recommended deployment layout on Windows: pdfium.dll beside the .exe).
            let candidate = std::env::current_exe()
                .ok()
                .and_then(|exe| exe.parent().map(|dir| dir.join(pdfium_library_name())));
            match candidate {
                Some(path) if path.exists() => Pdfium::bind_to_library(&path),
                _ => Err(system_err),
            }
        })
        .map_err(|e| {
            anyhow!(
                "Could not load the PDFium library: {e}.\n\
                 Place pdfium.dll next to the bookme-reader executable."
            )
        })?;

        Self::from_bindings(bindings)
    }

    /// Loads PDFium from an explicit library path.
    pub fn load_from(path: &Path) -> Result<PdfEngine> {
        let bindings = Pdfium::bind_to_library(path).map_err(|e| {
            anyhow!(
                "Could not load the PDFium library at {}: {e}",
                path.display()
            )
        })?;

        Self::from_bindings(bindings)
    }

    fn from_bindings(bindings: Box<dyn PdfiumLibraryBindings>) -> Result<PdfEngine> {
        let pdfium: &'static Pdfium = Box::leak(Box::new(Pdfium::new(bindings)));
        Ok(PdfEngine { pdfium })
    }
}

#[cfg(windows)]
fn pdfium_library_name() -> &'static str {
    "pdfium.dll"
}

#[cfg(not(windows))]
fn pdfium_library_name() -> &'static str {
    "libpdfium.so"
}

pub struct PdfBook {
    doc: PdfDocument<'static>,
    pub page_count: usize,
}

impl PdfBook {
    pub fn open(engine: &PdfEngine, path: &Path) -> Result<PdfBook> {
        let doc = engine
            .pdfium
            .load_pdf_from_file(path, None)
            .map_err(|e| anyhow!("Failed to open PDF file: {e}"))?;
        let page_count = doc.pages().len() as usize;
        if page_count == 0 {
            return Err(anyhow!("This PDF has no pages"));
        }
        Ok(PdfBook { doc, page_count })
    }

    /// Renders a page to PNG-encoded bytes at the given target width.
    pub fn render_page_png(&self, page_index: usize) -> Result<Vec<u8>> {
        let page = self
            .doc
            .pages()
            .get(page_index as _)
            .map_err(|e| anyhow!("Failed to access page {}: {e}", page_index + 1))?;

        let config = PdfRenderConfig::new().set_target_width(RENDER_WIDTH);
        let bitmap = page
            .render_with_config(&config)
            .map_err(|e| anyhow!("Failed to render page {}: {e}", page_index + 1))?;

        let width = bitmap.width() as u32;
        let height = bitmap.height() as u32;
        let rgba = bitmap.as_rgba_bytes();
        let buffer = image::RgbaImage::from_raw(width, height, rgba)
            .ok_or_else(|| anyhow!("Unexpected bitmap layout"))?;

        let mut png = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(buffer)
            .write_to(&mut png, image::ImageFormat::Png)
            .map_err(|e| anyhow!("Failed to encode page image: {e}"))?;
        Ok(png.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::{PdfBook, PdfEngine};

    /// Builds a minimal one-page PDF with a correct xref table.
    fn minimal_pdf() -> Vec<u8> {
        let content = "BT /F1 24 Tf 72 720 Td (Hello PDF) Tj ET";
        let objects = [
            "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_string(),
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R \
              /Resources << /Font << /F1 5 0 R >> >> >>"
                .to_string(),
            format!("<< /Length {} >>\nstream\n{content}\nendstream", content.len()),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
        ];

        let mut pdf = b"%PDF-1.4\n".to_vec();
        let mut offsets = Vec::new();
        for (index, body) in objects.iter().enumerate() {
            offsets.push(pdf.len());
            pdf.extend_from_slice(format!("{} 0 obj\n{body}\nendobj\n", index + 1).as_bytes());
        }

        let xref_pos = pdf.len();
        pdf.extend_from_slice(format!("xref\n0 {}\n", objects.len() + 1).as_bytes());
        pdf.extend_from_slice(b"0000000000 65535 f \n");
        for offset in offsets {
            pdf.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
        }
        pdf.extend_from_slice(
            format!(
                "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF",
                objects.len() + 1
            )
            .as_bytes(),
        );
        pdf
    }

    /// Requires the PDFium dynamic library; set PDFIUM_PATH to its location and
    /// run with `cargo test -- --ignored`.
    #[test]
    #[ignore = "requires the PDFium dynamic library (set PDFIUM_PATH)"]
    fn renders_pdf_page_to_png() {
        let library = std::env::var("PDFIUM_PATH").expect("set PDFIUM_PATH");
        let engine = PdfEngine::load_from(std::path::Path::new(&library)).unwrap();

        let dir = std::env::temp_dir().join(format!("bookme-pdf-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("test.pdf");
        std::fs::write(&path, minimal_pdf()).unwrap();

        let book = PdfBook::open(&engine, &path).unwrap();
        assert_eq!(book.page_count, 1);

        let png = book.render_page_png(0).unwrap();
        assert!(png.starts_with(b"\x89PNG\r\n\x1a\n"), "expected a PNG image");
        assert!(png.len() > 1000, "rendered page should not be blank");

        std::fs::remove_dir_all(&dir).ok();
    }
}
