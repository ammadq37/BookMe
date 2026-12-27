use iced::widget::image::Handle;
use iced::widget::{
    button, column, container, horizontal_space, image, row, scrollable, text, Column, Rule, Space,
};
use iced::{Alignment, Background, Element, Length};

use crate::epub_doc::EpubBook;
use crate::pdf_doc::PdfBook;
use crate::theme::{self, colors};
use crate::{LibraryItem, Message, Screen, Session, State};

pub fn view(state: &State) -> Element<'_, Message> {
    let content = match state.screen {
        Screen::Library => library_view(state),
        Screen::Reader => reader_view(state),
    };

    let mut root = Column::new().width(Length::Fill).height(Length::Fill);
    if let Some(notice) = &state.notice {
        root = root.push(notice_banner(notice));
    }
    root = root.push(content);

    container(root)
        .width(Length::Fill)
        .height(Length::Fill)
        .style(theme::page)
        .into()
}

fn notice_banner(notice: &str) -> Element<'_, Message> {
    container(
        row![
            text(notice.to_string())
                .size(13)
                .color(colors::DANGER)
                .width(Length::Fill),
            button("Dismiss")
                .style(theme::ghost_button)
                .on_press(Message::DismissNotice),
        ]
        .align_y(Alignment::Center)
        .spacing(12),
    )
    .style(theme::banner)
    .width(Length::Fill)
    .padding([10, 16])
    .into()
}

fn library_view(state: &State) -> Element<'_, Message> {
    let header = row![
        text("BookMe Reader").size(26).color(colors::TEXT),
        horizontal_space(),
        primary_action("Open EPUB", Message::OpenEpub),
        Space::with_width(12),
        ghost_action("Open PDF", Message::OpenPdf),
    ]
    .align_y(Alignment::Center);

    let shelf: Element<'_, Message> = if state.items.is_empty() {
        empty_shelf()
    } else {
        books_grid(state)
    };

    column![
        header,
        Rule::horizontal(1).style(theme::divider),
        scrollable(shelf).width(Length::Fill).height(Length::Fill),
    ]
    .spacing(20)
    .padding(28)
    .width(Length::Fill)
    .height(Length::Fill)
    .into()
}

fn books_grid(state: &State) -> Element<'_, Message> {
    const COLUMNS: usize = 3;

    let mut grid = column![].spacing(16);
    let mut start = 0;
    while start < state.items.len() {
        let end = (start + COLUMNS).min(state.items.len());
        let mut current = row![].spacing(16);
        for (offset, item) in state.items[start..end].iter().enumerate() {
            current = current.push(book_card(item, start + offset));
        }
        grid = grid.push(current);
        start = end;
    }
    grid.into()
}

fn book_card(item: &LibraryItem, index: usize) -> Element<'_, Message> {
    let cover: Element<'_, Message> = match &item.cover {
        Some(handle) => image(handle.clone())
            .width(Length::Fill)
            .height(Length::Fixed(190.0))
            .content_fit(iced::ContentFit::Cover)
            .into(),
        None => container(
            text(if item.is_pdf { "PDF" } else { "EPUB" })
                .size(28)
                .color(colors::ACCENT),
        )
        .width(Length::Fill)
        .height(Length::Fixed(190.0))
        .center(Length::Fill)
        .style(|_theme| container::Style {
            background: Some(Background::Color(colors::SURFACE_HOVER)),
            ..container::Style::default()
        })
        .into(),
    };

    let content = column![
        cover,
        text(item.title.as_str()).size(15).color(colors::TEXT),
        text(item.subtitle.as_str()).size(12).color(colors::TEXT_MUTED),
    ]
    .spacing(8)
    .padding(12);

    button(content)
        .style(theme::card_button)
        .on_press(Message::OpenItem(index))
        .width(Length::Fill)
        .into()
}

fn empty_shelf() -> Element<'static, Message> {
    container(
        column![
            text("Your library is empty").size(20).color(colors::TEXT),
            text("Open an EPUB or PDF file to start reading.")
                .size(14)
                .color(colors::TEXT_MUTED),
        ]
        .spacing(8)
        .align_x(Alignment::Center),
    )
    .width(Length::Fill)
    .height(Length::Fixed(260.0))
    .center(Length::Fill)
    .style(theme::card)
    .into()
}

fn reader_view(state: &State) -> Element<'_, Message> {
    match &state.session {
        Some(Session::Epub { book, chapter, .. }) => epub_reader_view(book, *chapter),
        Some(Session::Pdf {
            item,
            book,
            page,
            rendered,
        }) => {
            let title = state
                .items
                .get(*item)
                .map(|i| i.title.as_str())
                .unwrap_or("PDF document");
            pdf_reader_view(title, book, *page, rendered.as_ref())
        }
        None => library_view(state),
    }
}

fn epub_reader_view(book: &EpubBook, chapter_index: usize) -> Element<'_, Message> {
    let chapter = &book.chapters[chapter_index];
    let chapter_count = book.chapters.len();
    let position = format!("Chapter {} of {}", chapter_index + 1, chapter_count);

    let top = reader_header(book.title.as_str(), &position);

    let body = scrollable(centered(
        column![
            text(chapter.title.as_str())
                .size(26)
                .color(colors::TEXT)
                .width(Length::Fill),
            Rule::horizontal(1).style(theme::divider),
            text(chapter.text.as_str())
                .size(17)
                .color(colors::TEXT)
                .width(Length::Fill)
                .line_height(1.7),
        ]
        .spacing(18)
        .width(Length::Fill),
        740.0,
    ))
    .width(Length::Fill)
    .height(Length::Fill);

    let bottom = row![
        ghost_action_maybe("← Previous chapter", chapter_index > 0, Message::PrevChapter),
        horizontal_space(),
        ghost_action_maybe(
            "Next chapter →",
            chapter_index + 1 < chapter_count,
            Message::NextChapter
        ),
    ]
    .align_y(Alignment::Center);

    reader_scaffold(top, body, bottom).into()
}

fn pdf_reader_view<'a>(
    title: &'a str,
    book: &'a PdfBook,
    page_index: usize,
    rendered: Option<&'a (usize, Handle)>,
) -> Element<'a, Message> {
    let page_count = book.page_count;
    let position = format!("Page {} of {}", page_index + 1, page_count);

    let top = reader_header(title, &position);

    let page_content: Element<'_, Message> = match rendered {
        Some((rendered_page, handle)) if *rendered_page == page_index => {
            image(handle.clone()).width(Length::Fill).into()
        }
        _ => container(text("Rendering page…").color(colors::TEXT_MUTED))
            .width(Length::Fill)
            .height(Length::Fixed(200.0))
            .center(Length::Fill)
            .into(),
    };

    let body = scrollable(centered(page_content, 1000.0))
        .width(Length::Fill)
        .height(Length::Fill);

    let bottom = row![
        ghost_action_maybe("← Previous page", page_index > 0, Message::PrevPage),
        horizontal_space(),
        text(format!("Page {} of {}", page_index + 1, page_count))
            .size(13)
            .color(colors::TEXT_MUTED),
        horizontal_space(),
        ghost_action_maybe("Next page →", page_index + 1 < page_count, Message::NextPage),
    ]
    .align_y(Alignment::Center);

    reader_scaffold(top, body, bottom).into()
}

fn reader_header(title: &str, subtitle: &str) -> Element<'static, Message> {
    row![
        ghost_action("← Library", Message::BackToLibrary),
        Space::with_width(16),
        column![
            text(title.to_string()).size(16).color(colors::TEXT),
            text(subtitle.to_string()).size(12).color(colors::TEXT_MUTED),
        ]
        .spacing(2),
    ]
    .align_y(Alignment::Center)
    .into()
}

fn reader_scaffold<'a>(
    top: impl Into<Element<'a, Message>>,
    body: impl Into<Element<'a, Message>>,
    bottom: impl Into<Element<'a, Message>>,
) -> Column<'a, Message> {
    column![
        container(top.into()).width(Length::Fill).padding([16, 24]),
        Rule::horizontal(1).style(theme::divider),
        body.into(),
        Rule::horizontal(1).style(theme::divider),
        container(bottom.into()).width(Length::Fill).padding([12, 24]),
    ]
    .width(Length::Fill)
    .height(Length::Fill)
}

/// Centers its content horizontally, capping the content width for readability.
fn centered<'a>(
    content: impl Into<Element<'a, Message>>,
    max_width: f32,
) -> Element<'a, Message> {
    container(container(content.into()).max_width(max_width).width(Length::Fill))
        .width(Length::Fill)
        .align_x(Alignment::Center)
        .into()
}

fn primary_action(label: &str, message: Message) -> Element<'_, Message> {
    button(label)
        .style(theme::primary_button)
        .on_press(message)
        .into()
}

fn ghost_action(label: &str, message: Message) -> Element<'_, Message> {
    button(label)
        .style(theme::ghost_button)
        .on_press(message)
        .into()
}

fn ghost_action_maybe(
    label: &str,
    enabled: bool,
    message: Message,
) -> Element<'_, Message> {
    button(label)
        .style(theme::ghost_button)
        .on_press_maybe(enabled.then_some(message))
        .into()
}
