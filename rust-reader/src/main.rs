mod epub_doc;
mod pdf_doc;
mod theme;
mod views;

use std::path::{Path, PathBuf};

use iced::widget::image::Handle;
use iced::{Size, Task, Theme};

use epub_doc::EpubBook;
use pdf_doc::{PdfBook, PdfEngine};

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum Screen {
    #[default]
    Library,
    Reader,
}

#[derive(Clone)]
pub struct LibraryItem {
    title: String,
    subtitle: String,
    path: PathBuf,
    is_pdf: bool,
    cover: Option<Handle>,
}

pub enum Session {
    Epub {
        item: usize,
        book: Box<EpubBook>,
        chapter: usize,
    },
    Pdf {
        item: usize,
        book: Box<PdfBook>,
        page: usize,
        rendered: Option<(usize, Handle)>,
    },
}

#[derive(Default)]
pub struct State {
    screen: Screen,
    items: Vec<LibraryItem>,
    session: Option<Session>,
    pdf_engine: Option<PdfEngine>,
    notice: Option<String>,
}

#[derive(Debug, Clone)]
pub enum Message {
    OpenEpub,
    OpenPdf,
    OpenItem(usize),
    BackToLibrary,
    PrevChapter,
    NextChapter,
    PrevPage,
    NextPage,
    DismissNotice,
}

fn main() -> iced::Result {
    iced::application(window_title, update, views::view)
        .theme(|_state| Theme::Dark)
        .window_size(Size::new(1200.0, 800.0))
        .centered()
        .run_with(|| (State::default(), Task::none()))
}

fn window_title(state: &State) -> String {
    match &state.session {
        Some(Session::Epub { book, .. }) => format!("{} · BookMe Reader", book.title),
        Some(Session::Pdf { item, .. }) => match state.items.get(*item) {
            Some(entry) => format!("{} · BookMe Reader", entry.title),
            None => "BookMe Reader".to_string(),
        },
        None => "BookMe Reader".to_string(),
    }
}

fn update(state: &mut State, message: Message) {
    match message {
        Message::OpenEpub => pick_epub(state),
        Message::OpenPdf => pick_pdf(state),
        Message::OpenItem(index) => open_item(state, index),
        Message::BackToLibrary => {
            state.screen = Screen::Library;
            state.session = None;
        }
        Message::PrevChapter => turn_chapter(state, -1),
        Message::NextChapter => turn_chapter(state, 1),
        Message::PrevPage => turn_page(state, -1),
        Message::NextPage => turn_page(state, 1),
        Message::DismissNotice => state.notice = None,
    }
}

fn pick_epub(state: &mut State) {
    let Some(path) = rfd::FileDialog::new()
        .add_filter("EPUB", &["epub"])
        .pick_file()
    else {
        return;
    };
    start_epub(state, &path, None);
}

fn pick_pdf(state: &mut State) {
    let Some(path) = rfd::FileDialog::new()
        .add_filter("PDF", &["pdf"])
        .pick_file()
    else {
        return;
    };
    start_pdf(state, &path, None);
}

fn open_item(state: &mut State, index: usize) {
    let Some(item) = state.items.get(index).cloned() else {
        return;
    };
    if item.is_pdf {
        start_pdf(state, &item.path, Some(index));
    } else {
        start_epub(state, &item.path, Some(index));
    }
}

fn start_epub(state: &mut State, path: &Path, existing: Option<usize>) {
    match epub_doc::load_epub(path) {
        Ok(book) => {
            let item_index = match existing {
                Some(index) => index,
                None => {
                    let subtitle = if book.author.is_empty() {
                        format!("EPUB · {} chapters", book.chapters.len())
                    } else {
                        format!("{} · EPUB", book.author)
                    };
                    let cover = book.cover.clone().map(Handle::from_bytes);
                    state.items.push(LibraryItem {
                        title: book.title.clone(),
                        subtitle,
                        path: path.to_path_buf(),
                        is_pdf: false,
                        cover,
                    });
                    state.items.len() - 1
                }
            };
            state.session = Some(Session::Epub {
                item: item_index,
                book: Box::new(book),
                chapter: 0,
            });
            state.screen = Screen::Reader;
            state.notice = None;
        }
        Err(e) => state.notice = Some(format!("Could not open book: {e}")),
    }
}

fn start_pdf(state: &mut State, path: &Path, existing: Option<usize>) {
    if state.pdf_engine.is_none() {
        match PdfEngine::load() {
            Ok(engine) => state.pdf_engine = Some(engine),
            Err(e) => {
                state.notice = Some(e.to_string());
                return;
            }
        }
    }

    let opened = {
        let engine = state.pdf_engine.as_ref().expect("engine loaded");
        PdfBook::open(engine, path)
    };

    match opened {
        Ok(book) => {
            let page_count = book.page_count;
            let item_index = match existing {
                Some(index) => index,
                None => {
                    state.items.push(LibraryItem {
                        title: file_name(path),
                        subtitle: format!("PDF · {page_count} pages"),
                        path: path.to_path_buf(),
                        is_pdf: true,
                        cover: None,
                    });
                    state.items.len() - 1
                }
            };
            let rendered = book
                .render_page_png(0)
                .ok()
                .map(|png| (0usize, Handle::from_bytes(png)));
            state.session = Some(Session::Pdf {
                item: item_index,
                book: Box::new(book),
                page: 0,
                rendered,
            });
            state.screen = Screen::Reader;
            state.notice = None;
        }
        Err(e) => state.notice = Some(format!("Could not open PDF: {e}")),
    }
}

fn turn_chapter(state: &mut State, delta: i64) {
    if let Some(Session::Epub { book, chapter, .. }) = state.session.as_mut() {
        let last = book.chapters.len() as i64 - 1;
        *chapter = (*chapter as i64 + delta).clamp(0, last) as usize;
    }
}

fn turn_page(state: &mut State, delta: i64) {
    let mut error = None;
    if let Some(Session::Pdf {
        book,
        page,
        rendered,
        ..
    }) = state.session.as_mut()
    {
        let last = book.page_count as i64 - 1;
        let next = (*page as i64 + delta).clamp(0, last) as usize;
        if next != *page {
            *page = next;
            match book.render_page_png(next) {
                Ok(png) => *rendered = Some((next, Handle::from_bytes(png))),
                Err(e) => error = Some(e.to_string()),
            }
        }
    }
    if let Some(e) = error {
        state.notice = Some(e);
    }
}

fn file_name(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Untitled".to_string())
}
