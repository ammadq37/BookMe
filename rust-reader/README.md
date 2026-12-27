# BookMe Reader (Rust desktop app)

A native desktop EPUB and PDF reader built with Rust and [iced](https://github.com/iced-rs/iced).
Dark, modern UI with a personal library, chapter-based EPUB reading, and page-by-page PDF rendering.

## Features

- **EPUB support** — opens `.epub` files, shows cover, title and author, and reads chapter by chapter.
- **PDF support** — renders PDF pages as images using [PDFium](https://pdfium.io), with previous/next page navigation.
- **Library** — recently opened books appear as cards; click a card to reopen the book.
- **Modern dark UI** — custom theme, responsive layout, scrollable reading views.

## Requirements

- [Rust](https://rustup.rs/) (stable toolchain). On Windows, the MSVC toolchain is used;
  install the **Visual Studio 2022 Build Tools** with the "Desktop development with C++" workload
  if `cargo build` reports a missing linker.

## Build from source

```sh
cd rust-reader
cargo build --release
```

The executable is written to `target/release/bookme-reader.exe` (`.exe` on Windows).

## PDF support (PDFium)

EPUB reading works out of the box. PDF rendering needs the PDFium dynamic library:

- **Windows:** download PDFium for Windows x64 and place `pdfium.dll` in the same folder as
  `bookme-reader.exe`. The included script does this automatically after a release build:

  ```sh
  powershell -ExecutionPolicy Bypass -File rust-reader/scripts/fetch_pdfium.ps1
  ```

- **Linux/macOS:** place `libpdfium.so` / `libpdfium.dylib` next to the executable or make it
  discoverable through the system library path.

If PDFium is missing, the app shows an error banner when you try to open a PDF; EPUB files still work.

## Run

```sh
cargo run --release
```

Or run the built executable directly: `target/release/bookme-reader.exe`.

## Install on Windows

1. Build with `cargo build --release` (see above).
2. Run `scripts/fetch_pdfium.ps1` to fetch `pdfium.dll`.
3. Copy `bookme-reader.exe` and `pdfium.dll` from `target/release/` to any folder you like
   (for example `C:\Apps\BookMe Reader`). No installation step is required — the app is
   self-contained.

Alternatively, download a prebuilt package from the **GitHub Actions** tab of this repository:
open the latest successful **rust-reader-windows** workflow run and download the
`bookme-reader-windows` artifact (a zip containing the `.exe` and `pdfium.dll`).

## Develop

```sh
cargo run          # run the app
cargo test         # unit tests (EPUB parsing) — PDF render test is ignored by default
cargo clippy       # lint
```

The PDF rendering test requires the PDFium library and is skipped by default. To run it:

```sh
# Linux
PDFIUM_PATH=/path/to/libpdfium.so cargo test -- --ignored
```
