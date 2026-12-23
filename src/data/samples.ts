import JSZip from 'jszip';
import type { LibraryEntry, ParsedDocument } from '../types/document';
import { parseEpubBuffer } from '../parsers/epubParser';
import { parsePdfBuffer } from '../parsers/pdfParser';
import { parseTextLikeDocument } from '../parsers/textParser';

export const COVER_LIGHTHOUSE = '/src/assets/images/cover_epub_lighthouses_1798055379989.jpg';
export const COVER_DESIGN_SYSTEMS = '/src/assets/images/cover_pdf_design_systems_1798055379651.jpg';
export const COVER_RUST_GUIDE = '/src/assets/images/cover_rust_systems_guide_1798055382001.jpg';

const SAMPLE_MARKDOWN = `# Building BookMe in Rust

BookMe is a modern Windows 11 document reader designed around two quiet goals: open almost any text-based file in milliseconds, and keep long-form reading and high-resolution cover inspection calm, legible, and free of visual clutter.

![Precision-machined aluminum and copper geometry](${COVER_RUST_GUIDE} "Inline high-resolution artwork — click to inspect, zoom, and pan at full resolution.")

## Core Architecture

Rather than embedding a heavyweight browser runtime, the native Windows build pairs **eframe / egui** on DirectX 12 with **memory-mapped file I/O** and incremental background parsers. Large logs, source trees, novels, high-res covers, and multi-hundred-page PDFs stay responsive at high refresh rates.

- **Document Ingestion**: Extension sniffing plus content-header verification dispatches EPUB, PDF, Markdown, high-resolution images, CSV, JSON, plain text, and source files into specialized workers.
- **Virtualized Viewport**: Only paragraphs, code lines, or rasterized PDF page tiles visible in the current scroll window are laid out and uploaded to GPU memory.
- **High-Res Pictures & Covers**: Native texture decoding displays full-resolution book covers, embedded illustrations, and standalone PNG, JPEG, WebP, GIF, BMP, and TIFF images with smooth zoom and pan.
- **Live Dictionary Panel**: Double-clicking any word queries free open-source dictionaries (Free Dictionary API & Wiktionary) and Google Gemini in parallel, surfacing phonetics, audio, examples, synonyms, and context-aware notes.
- **Fluent Window Chrome**: On Windows 11, \`DwmSetWindowAttribute\` aligns the title bar theme with dark or light mode and enables native Mica translucency.

## Format Support Matrix

| Format | Native Rust Crate | Rendering Strategy | Search Strategy |
| --- | --- | --- | --- |
| EPUB 2 & 3 | \`epub\` + \`roxmltree\` | Reflowable semantic block layout | Normalized chapter index |
| PDF | \`pdfium-render\` | Lazy rasterized tile cache (LRU) | Per-page text extraction |
| Markdown | \`pulldown-cmark\` | Native typography with code fences | Block-level match scan |
| Source Code | \`syntect\` | Tokenized line-window renderer | Streaming line search |
| Plain Text & Logs | \`memmap2\` | Zero-copy virtualized lines | Incremental byte scan |
| CSV & TSV | \`csv\` | Aligned tabular grid or raw text | Cell & line matching |

## Rendering Pipeline

When a user drops a file onto the window, parsing executes off the UI thread so animations and keyboard input never stall:

\`\`\`rust
pub fn open_document(path: &Path) -> Result<Document, ReaderError> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    match ext.as_str() {
        "epub" => parsers::epub_parser::load_epub(path),
        "pdf" => parsers::pdf_parser::load_pdf(path),
        "md" | "markdown" => parsers::text_parser::load_markdown(path),
        "csv" | "tsv" => parsers::text_parser::load_csv(path),
        _ => parsers::text_parser::load_text_or_code(path),
    }
}
\`\`\`

## Windows 11 Design Principles

Modern Windows software rewards restraint. Elevated surfaces rely on subtle brightness steps and crisp single-pixel hairlines rather than heavy shadows. Primary typography stays readable at extended sitting distances, and dark mode slightly softens pure white text to reduce halation.

> A well-crafted reader disappears behind the author's prose. Every control should earn its pixels by serving comprehension, navigation, or comfort.

### Keyboard Ergonomics

1. Press **Ctrl + O** to open any local document from Explorer.
2. Press **Ctrl + F** to jump between highlighted search matches inside the current book or file.
3. Press **Ctrl + D** or double-click any unfamiliar word to open the live dictionary lookup.
4. Press **F11** to toggle distraction-free focus reading across the entire display.
`;

const SAMPLE_RUST_CODE = `//! BookMe native reader viewport and theme coordination.
use std::path::PathBuf;
use eframe::egui::{self, Color32, RichText, ScrollArea};

/// Supported document formats in BookMe's unified pipeline.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DocumentKind {
    Epub,
    Pdf,
    Markdown,
    Code,
    Csv,
    PlainText,
}

/// Visual tokens aligned with Windows 11 Fluent Design guidelines.
#[derive(Debug, Clone, Copy)]
pub struct ThemeTokens {
    pub mica_base: Color32,
    pub surface: Color32,
    pub card: Color32,
    pub stroke: Color32,
    pub text_primary: Color32,
    pub text_secondary: Color32,
    pub accent: Color32,
}

impl ThemeTokens {
    pub fn dark() -> Self {
        Self {
            mica_base: Color32::from_rgb(28, 29, 32),
            surface: Color32::from_rgb(39, 40, 43),
            card: Color32::from_rgb(43, 44, 48),
            stroke: Color32::from_rgba_unmultiplied(255, 255, 255, 18),
            text_primary: Color32::from_rgb(245, 245, 247),
            text_secondary: Color32::from_rgb(180, 183, 190),
            accent: Color32::from_rgb(96, 205, 255),
        }
    }

    pub fn light() -> Self {
        Self {
            mica_base: Color32::from_rgb(238, 242, 246),
            surface: Color32::from_rgb(249, 250, 251),
            card: Color32::from_rgb(255, 255, 255),
            stroke: Color32::from_rgba_unmultiplied(15, 23, 42, 20),
            text_primary: Color32::from_rgb(26, 26, 26),
            text_secondary: Color32::from_rgb(92, 96, 102),
            accent: Color32::from_rgb(0, 103, 192),
        }
    }
}

/// Renders a memory-mapped slice of text lines using egui's virtual row layout.
pub fn render_virtualized_lines(
    ui: &mut egui::Ui,
    lines: &[String],
    tokens: ThemeTokens,
    font_size: f32,
    show_line_numbers: bool,
) {
    let row_height = font_size * 1.55;
    ScrollArea::vertical()
        .auto_shrink([false, false])
        .show_rows(ui, row_height, lines.len(), |ui, row_range| {
            for idx in row_range {
                ui.horizontal(|ui| {
                    if show_line_numbers {
                        ui.label(
                            RichText::new(format!("{:>5}", idx + 1))
                                .monospace()
                                .size(font_size * 0.85)
                                .color(tokens.text_secondary),
                        );
                        ui.add_space(12.0);
                    }
                    ui.label(
                        RichText::new(&lines[idx])
                            .monospace()
                            .size(font_size)
                            .color(tokens.text_primary),
                    );
                });
            }
        });
}

/// Resolves a safe local bookmark storage path under %APPDATA%\\BookMe.
pub fn bookmarks_path() -> Option<PathBuf> {
    directories::ProjectDirs::from("dev", "bookme", "BookMe")
        .map(|dirs| dirs.data_dir().join("bookmarks.json"))
}
`;

const SAMPLE_CSV = `Format,Extension,Primary Crate,Avg Open Time (ms),Memory Profile,TOC Support,Search Scope
EPUB Book,.epub,epub + roxmltree,24,Reflowable DOM,NCX & NAV,All chapters
PDF Document,.pdf,pdfium-render,38,LRU Page Cache,PDF Outline,Extracted pages
Markdown,.md,pulldown-cmark,6,Structured Blocks,Headings H1-H3,All blocks
Rust Source,.rs,syntect,4,Memory-mapped,Functions & Types,All lines
TypeScript,.ts,syntect,5,Memory-mapped,Declarations,All lines
Plain Text,.txt,memmap2,2,Zero-copy slice,Section markers,All lines
Structured JSON,.json,serde_json,7,Pretty AST,Top-level keys,Formatted text
Tabular CSV,.csv,csv,9,Streaming rows,Column headers,All cells
Application Log,.log,memmap2,3,Ring window,None,All lines`;

// Build a genuine EPUB 3 zip archive in memory so the real EPUB parser exercises it!
async function createSampleEpubBuffer(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:bookme-sample-coastal-notes</dc:identifier>
    <dc:title>Notes from the Northern Coast</dc:title>
    <dc:creator>Clara Lindholm</dc:creator>
    <dc:language>en</dc:language>
    <dc:publisher>Meridian Press</dc:publisher>
    <dc:description>Four quiet essays on maritime lighthouses, winter fog, granite architecture, and slow reading.</dc:description>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="chapter2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="chapter3.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch4" href="chapter4.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
    <itemref idref="ch4"/>
  </spine>
</package>`
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>Contents</title></head>
  <body>
    <nav epub:type="toc">
      <ol>
        <li><a href="chapter1.xhtml">1. The Interval of Light</a></li>
        <li><a href="chapter2.xhtml">2. Granite and Salt</a></li>
        <li><a href="chapter3.xhtml">3. Reading in Fog</a></li>
        <li><a href="chapter4.xhtml">4. Charts Without Roads</a></li>
      </ol>
    </nav>
  </body>
</html>`
  );

  zip.file(
    'OEBPS/chapter1.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>The Interval of Light</title></head>
  <body>
    <h1>1. The Interval of Light</h1>
    <p>Every working lighthouse has a distinct signature, measured not in brilliance but in cadence. Along the archipelago north of Bergen, mariners rarely look for the brightest tower first; they count the dark seconds between flashes. Two quick pulses followed by nine seconds of quiet identify the outer granite reef long before the shoreline becomes legible.</p>
    <p>In an era of continuous notification, that discipline feels startlingly humane. The lantern does not clamor for attention. It simply turns with austere precision, offering an unambiguous reference to anyone patient enough to observe two full revolutions.</p>
    <blockquote><p>Silence is not the absence of signal; it is the frame that makes a signal unmistakable.</p></blockquote>
    <p>When I spent six autumn weeks inside the decommissioned keeper's cottage at Skarven, I learned to time my reading by the distant beam from the headland. Whenever the pale silver arc brushed the mullioned window, I paused at the end of a paragraph and listened to the swell receding across the shingle.</p>
  </body>
</html>`
  );

  zip.file(
    'OEBPS/chapter2.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Granite and Salt</title></head>
  <body>
    <h1>2. Granite and Salt</h1>
    <p>Nineteenth-century engineers who raised wave-swept towers learned quickly that brute mass alone could not defeat winter storms. Vertical walls invited the ocean to strike straight up, hurling tons of brine onto the gallery glass. Instead, masons borrowed the curved profile of a mature oak trunk, flaring the base broadly into dovetailed granite courses.</p>
    <p>Inside the watch room, nothing was wasted. Every shelf followed the radius of the cylinder. Brass oil measures hung in neat graduated sequence, and logbooks sat flat inside cedar drawers that resisted dampness even during November gales.</p>
    <ul>
      <li><strong>Outer cladding:</strong> Interlocking coastal gneiss pinned with bronze dowels.</li>
      <li><strong>Optic assembly:</strong> Concentric Fresnel prisms floating on a bath of mercury.</li>
      <li><strong>Thermal vent:</strong> Vertical brass flue drawing humid air up past the lantern dome.</li>
    </ul>
    <p>Good tools—whether buildings, instruments, or software—share that economy. They anticipate harsh weather without decorating themselves in fear of it.</p>
  </body>
</html>`
  );

  zip.file(
    'OEBPS/chapter3.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Reading in Fog</title></head>
  <body>
    <h1>3. Reading in Fog</h1>
    <p>On mornings when advection fog rolled in from the North Sea, the entire horizon collapsed into uniform slate. Colors disappeared first, followed by depth perception, until the boulder fifty yards away looked identical to a distant freighter. In that suspended quiet, prose behaved differently on the page.</p>
    <p>I began noticing unfamiliar maritime nouns—<em>spindrift</em>, <em>bight</em>, <em>leeward</em>, <em>shoal</em>—and writing them in pencil along the flyleaf. Language born alongside real weather carries remarkable compactness. A single word holds wind direction, water depth, and sailor's caution all at once.</p>
    <p>Double-click any unfamiliar word in this passage to inspect its full-sentence definition and contextual nuance using the live dictionary panel.</p>
    <blockquote><p>To read attentively is to walk at low tide, turning stones lightly and noticing what stays anchored underneath.</p></blockquote>
  </body>
</html>`
  );

  zip.file(
    'OEBPS/chapter4.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Charts Without Roads</title></head>
  <body>
    <h1>4. Charts Without Roads</h1>
    <p>On a coastal chart, land is deliberately muted—just a calm wash of pale ochre or gray. All visual richness belongs to the water: contour soundings, tidal arrows, submerged ledges, and compass roses. Cartographers invert the conventions of road maps because the sailor's true medium is invisible.</p>
    <p>A thoughtful book operates the same way. Typography, margin width, and surface contrast stay understated so the reader's imagination supplies the terrain. When the frame is too loud, the voyage shrinks into an inspection of the instrument panel.</p>
    <p>By late November, ferry schedules thinned to twice weekly. Before packing my notebooks and returning south, I walked the stone breakwater one final evening. Across the channel, the headland lantern resumed its quiet measure: two silver pulses, nine steady seconds of dark.</p>
  </body>
</html>`
  );

  return zip.generateAsync({ type: 'arraybuffer' });
}

// Escape special PDF string characters
function pdfEscape(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

// Construct a clean, valid 4-page PDF 1.4 document with Helvetica typography
function createSamplePdfBuffer(): ArrayBuffer {
  const pagesContent: string[] = [
    // Page 1 — Cover / Title Page
    [
      '0.11 0.12 0.14 rg 0 0 612 792 re f',
      '0.38 0.80 1.00 rg 56 640 48 3 re f',
      '0.96 0.96 0.97 rg BT /F2 30 Tf 56 590 Td (Fluent Surface) Tj ET',
      '0.96 0.96 0.97 rg BT /F2 30 Tf 56 552 Td (Architecture) Tj ET',
      '0.72 0.75 0.79 rg BT /F1 13 Tf 56 510 Td (A practical field guide to layered materials,) Tj ET',
      '0.72 0.75 0.79 rg BT /F1 13 Tf 56 490 Td (typographic rhythm, and dark mode ergonomics) Tj ET',
      '0.55 0.58 0.63 rg BT /F1 11 Tf 56 120 Td (Tomas Rivera) Tj ET',
      '0.55 0.58 0.63 rg BT /F1 10 Tf 56 102 Td (Second Edition  -  4 Pages  -  Rendered natively with PDF.js) Tj ET',
    ].join('\n'),

    // Page 2 — Mica & Material Hierarchy
    [
      '1 1 1 rg 0 0 612 792 re f',
      '0.93 0.95 0.97 rg 0 720 612 72 re f',
      '0.00 0.40 0.75 rg BT /F2 10 Tf 56 750 Td (CHAPTER 1  /  MATERIALS) Tj ET',
      '0.10 0.11 0.12 rg BT /F2 22 Tf 56 668 Td (Layered Surfaces Over Shadows) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 628 Td (Modern Windows 11 applications replace heavy drop shadows with quiet tonal) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 610 Td (elevation. The base window frame absorbs subtle environmental warmth via Mica,) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 592 Td (while active reading panes sit slightly higher in lightness and edge clarity.) Tj ET',
      '0.95 0.96 0.98 rg 56 445 500 112 re f',
      '0.84 0.87 0.90 RG 0.8 w 56 445 500 112 re S',
      '0.10 0.11 0.12 rg BT /F2 12 Tf 74 528 Td (Recommended Luminance Stepping) Tj ET',
      '0.28 0.30 0.34 rg BT /F1 11 Tf 74 504 Td (1. Base Canvas (Mica):     #1C1D20 dark   /   #EEF2F6 light) Tj ET',
      '0.28 0.30 0.34 rg BT /F1 11 Tf 74 484 Td (2. Navigation Surface:     #27282B dark   /   #F9FAFB light) Tj ET',
      '0.28 0.30 0.34 rg BT /F1 11 Tf 74 464 Td (3. Reading Sheet:          #1E1F22 dark   /   #FFFFFF light) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 404 Td (Notice how dark mode keeps adjacent surface deltas modest. Excessively bright) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 386 Td (cards on pitch-black backgrounds cause visual vibration during long reading) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 368 Td (sessions. Soft charcoal planes paired with delicate 7% hairlines preserve) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 350 Td (spatial grouping without fatiguing the eye.) Tj ET',
      '0.50 0.53 0.57 rg BT /F1 9.5 Tf 56 48 Td (Fluent Surface Architecture) Tj ET',
      '0.50 0.53 0.57 rg BT /F1 9.5 Tf 530 48 Td (Page 2) Tj ET',
    ].join('\n'),

    // Page 3 — Typography & Reading Measure
    [
      '1 1 1 rg 0 0 612 792 re f',
      '0.93 0.95 0.97 rg 0 720 612 72 re f',
      '0.00 0.40 0.75 rg BT /F2 10 Tf 56 750 Td (CHAPTER 2  /  TYPOGRAPHY) Tj ET',
      '0.10 0.11 0.12 rg BT /F2 22 Tf 56 668 Td (Measure, Rhythm & Optical Weight) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 628 Td (Eye-tracking research consistently favors line lengths between 60 and 76) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 610 Td (characters for sustained prose. Stretching text edge-to-edge on wide desktop) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 592 Td (monitors makes return sweeps tiring and increases skipped lines.) Tj ET',
      '0.00 0.40 0.75 rg 56 558 500 0.8 re f',
      '0.10 0.11 0.12 rg BT /F2 12.5 Tf 56 530 Td (Practical Defaults for Document Readers) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 72 504 Td (- Body prose: 17px to 19px serif or variable sans at 1.65 to 1.75 line height.) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 72 482 Td (- Source code: 13px to 14px monospace with tabular line numbers and wrap toggle.) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 72 460 Td (- Metadata: unboxed muted text separated by clean middots instead of pill boxes.) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 72 438 Td (- Dark theme: add subtle positive tracking so light glyphs never feel spindly.) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 392 Td (When users switch between crisp paper white, warm sepia, and deep charcoal,) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 374 Td (every accent and divider shifts coherently to maintain WCAG AA contrast.) Tj ET',
      '0.50 0.53 0.57 rg BT /F1 9.5 Tf 56 48 Td (Fluent Surface Architecture) Tj ET',
      '0.50 0.53 0.57 rg BT /F1 9.5 Tf 530 48 Td (Page 3) Tj ET',
    ].join('\n'),

    // Page 4 — Efficient Rendering in Rust
    [
      '1 1 1 rg 0 0 612 792 re f',
      '0.93 0.95 0.97 rg 0 720 612 72 re f',
      '0.00 0.40 0.75 rg BT /F2 10 Tf 56 750 Td (CHAPTER 3  /  PERFORMANCE) Tj ET',
      '0.10 0.11 0.12 rg BT /F2 22 Tf 56 668 Td (Efficient Rendering in Native Rust) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 628 Td (A document reader earns trust through immediacy. Clicking a 400-page PDF or a) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 610 Td (50 MB server log should display the first readable screen almost instantaneously,) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 592 Td (while indexing search text quietly on background worker threads.) Tj ET',
      '0.10 0.11 0.12 rg BT /F2 12.5 Tf 56 544 Td (Three Architectural Pillars) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 516 Td (1. Memory-mapped text slices via memmap2 avoid loading huge files into heap.) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 492 Td (2. LRU texture caching keeps active and adjacent PDF pages crisp without bloat.) Tj ET',
      '0.22 0.24 0.27 rg BT /F1 11.5 Tf 56 468 Td (3. Structured block parsing guarantees safe, consistent typography across EPUBs.) Tj ET',
      '0.95 0.96 0.98 rg 56 360 500 72 re f',
      '0.84 0.87 0.90 RG 0.8 w 56 360 500 72 re S',
      '0.10 0.11 0.12 rg BT /F1 11 Tf 74 402 Td (Explore the Rust Project tab in BookMe to inspect every source module or download) Tj ET',
      '0.10 0.11 0.12 rg BT /F1 11 Tf 74 382 Td (the ready-to-compile Cargo workspace archive directly to Windows 11.) Tj ET',
      '0.50 0.53 0.57 rg BT /F1 9.5 Tf 56 48 Td (Fluent Surface Architecture) Tj ET',
      '0.50 0.53 0.57 rg BT /F1 9.5 Tf 530 48 Td (Page 4) Tj ET',
    ].join('\n'),
  ];

  // Assemble PDF object graph
  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  const pageIds: number[] = [];
  const pagesParentPlaceholderId = objects.length + 1;
  // Reserve ID for Pages node
  addObj('');

  for (const stream of pagesContent) {
    const contentId = addObj(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesParentPlaceholderId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[pagesParentPlaceholderId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const infoId = addObj(
    `<< /Title (${pdfEscape('Fluent Surface Architecture')}) /Author (${pdfEscape('Tomas Rivera')}) /Producer (${pdfEscape('BookMe')}) >>`
  );

  const catalogId = addObj(
    `<< /Type /Catalog /Pages ${pagesParentPlaceholderId} 0 R >>`
  );

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  objects.forEach((body, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\n`;
  pdf += `startxref\n${xrefStart}\n%%EOF`;

  const encoder = new TextEncoder();
  return encoder.encode(pdf).buffer;
}

export const SAMPLE_LIBRARY_ENTRIES: LibraryEntry[] = [
  {
    id: 'sample-epub-coast',
    title: 'Notes from the Northern Coast',
    author: 'Clara Lindholm',
    fileName: 'notes-from-the-northern-coast.epub',
    format: 'epub',
    fileSizeBytes: 8420,
    wordCount: 620,
    chapterCount: 4,
    coverUrl: COVER_LIGHTHOUSE,
    coverScale: true,
    description: 'Four quiet essays on coastal lighthouses, granite masonry, winter fog, and slow reading.',
    isSample: true,
    progressPercent: 0,
  },
  {
    id: 'sample-pdf-fluent',
    title: 'Fluent Surface Architecture',
    author: 'Tomas Rivera',
    fileName: 'fluent-surface-architecture.pdf',
    format: 'pdf',
    fileSizeBytes: 5120,
    wordCount: 480,
    pageCount: 4,
    coverUrl: COVER_DESIGN_SYSTEMS,
    description: 'A practical field guide to Windows 11 Mica layering, typography rhythm, and dark mode ergonomics.',
    isSample: true,
    progressPercent: 0,
  },
  {
    id: 'sample-md-rust',
    title: 'Building BookMe in Rust',
    author: 'Architecture Monograph',
    fileName: 'building-bookme-in-rust.md',
    format: 'markdown',
    fileSizeBytes: new TextEncoder().encode(SAMPLE_MARKDOWN).byteLength,
    wordCount: 455,
    coverUrl: COVER_RUST_GUIDE,
    description: 'How memory-mapped I/O, eframe GPU rendering, high-res image decoding, and Win32 DWM attributes power BookMe.',
    isSample: true,
    progressPercent: 0,
  },
  {
    id: 'sample-rs-renderer',
    title: 'reader_viewport.rs',
    author: 'Rust Source',
    fileName: 'reader_viewport.rs',
    format: 'code',
    fileSizeBytes: new TextEncoder().encode(SAMPLE_RUST_CODE).byteLength,
    wordCount: 245,
    description: 'Virtualized egui text rendering and Fluent light/dark color tokens in native Rust.',
    isSample: true,
    progressPercent: 0,
  },
  {
    id: 'sample-csv-matrix',
    title: 'format_matrix.csv',
    author: 'Reference Dataset',
    fileName: 'format_matrix.csv',
    format: 'csv',
    fileSizeBytes: new TextEncoder().encode(SAMPLE_CSV).byteLength,
    wordCount: 112,
    description: 'Format support breakdown with native Rust crates, indexing strategy, and memory profiles.',
    isSample: true,
    progressPercent: 0,
  },
];

export async function loadSampleDocument(id: string): Promise<ParsedDocument> {
  switch (id) {
    case 'sample-epub-coast': {
      const epubBuf = await createSampleEpubBuffer();
      return parseEpubBuffer(epubBuf, 'notes-from-the-northern-coast.epub', {
        id,
        coverOverride: COVER_LIGHTHOUSE,
        isSample: true,
      });
    }
    case 'sample-pdf-fluent': {
      const pdfBuf = createSamplePdfBuffer();
      return parsePdfBuffer(pdfBuf, 'fluent-surface-architecture.pdf', {
        id,
        titleOverride: 'Fluent Surface Architecture',
        authorOverride: 'Tomas Rivera',
        coverOverride: COVER_DESIGN_SYSTEMS,
        isSample: true,
      });
    }
    case 'sample-md-rust':
      return parseTextLikeDocument(
        'building-bookme-in-rust.md',
        SAMPLE_MARKDOWN,
        new TextEncoder().encode(SAMPLE_MARKDOWN).byteLength,
        {
          id,
          title: 'Building BookMe in Rust',
          author: 'Architecture Monograph',
          coverUrl: COVER_RUST_GUIDE,
          description: 'How memory-mapped I/O, eframe GPU rendering, high-res image decoding, and Win32 DWM attributes power BookMe.',
          isSample: true,
        }
      );
    case 'sample-rs-renderer':
      return parseTextLikeDocument(
        'reader_viewport.rs',
        SAMPLE_RUST_CODE,
        new TextEncoder().encode(SAMPLE_RUST_CODE).byteLength,
        {
          id,
          title: 'reader_viewport.rs',
          author: 'Rust Source',
          isSample: true,
        }
      );
    case 'sample-csv-matrix':
      return parseTextLikeDocument(
        'format_matrix.csv',
        SAMPLE_CSV,
        new TextEncoder().encode(SAMPLE_CSV).byteLength,
        {
          id,
          title: 'format_matrix.csv',
          author: 'Reference Dataset',
          isSample: true,
        }
      );
    default:
      throw new Error(`Unknown sample document: ${id}`);
  }
}
