use iced::widget::{button, container};
use iced::{Background, Border, Color, Shadow, Theme};

pub mod colors {
    use iced::Color;

    pub const BACKGROUND: Color = Color::from_rgb(0.055, 0.063, 0.086);
    pub const SURFACE: Color = Color::from_rgb(0.102, 0.114, 0.153);
    pub const SURFACE_HOVER: Color = Color::from_rgb(0.149, 0.165, 0.216);
    pub const ACCENT: Color = Color::from_rgb(0.549, 0.486, 1.0);
    pub const ACCENT_HOVER: Color = Color::from_rgb(0.647, 0.596, 1.0);
    pub const TEXT: Color = Color::from_rgb(0.902, 0.910, 0.941);
    pub const TEXT_MUTED: Color = Color::from_rgb(0.604, 0.627, 0.706);
    pub const DANGER: Color = Color::from_rgb(0.965, 0.451, 0.451);
    pub const DIVIDER: Color = Color::from_rgb(0.169, 0.188, 0.247);
}

pub fn page(_theme: &Theme) -> container::Style {
    container::Style {
        background: Some(Background::Color(colors::BACKGROUND)),
        ..container::Style::default()
    }
}

pub fn card(_theme: &Theme) -> container::Style {
    container::Style {
        text_color: Some(colors::TEXT),
        background: Some(Background::Color(colors::SURFACE)),
        border: Border {
            radius: 12.0.into(),
            ..Border::default()
        },
        shadow: Shadow::default(),
    }
}

pub fn card_button(_theme: &Theme, status: button::Status) -> button::Style {
    let background = match status {
        button::Status::Hovered | button::Status::Pressed => colors::SURFACE_HOVER,
        _ => colors::SURFACE,
    };
    button::Style {
        background: Some(Background::Color(background)),
        text_color: colors::TEXT,
        border: Border {
            radius: 12.0.into(),
            ..Border::default()
        },
        shadow: Shadow::default(),
    }
}

pub fn primary_button(_theme: &Theme, status: button::Status) -> button::Style {
    let background = match status {
        button::Status::Hovered | button::Status::Pressed => colors::ACCENT_HOVER,
        button::Status::Disabled => colors::SURFACE_HOVER,
        _ => colors::ACCENT,
    };
    button::Style {
        background: Some(Background::Color(background)),
        text_color: Color::WHITE,
        border: Border {
            radius: 8.0.into(),
            ..Border::default()
        },
        shadow: Shadow::default(),
    }
}

pub fn ghost_button(_theme: &Theme, status: button::Status) -> button::Style {
    let (background, text_color) = match status {
        button::Status::Hovered | button::Status::Pressed => {
            (Some(Background::Color(colors::SURFACE_HOVER)), colors::TEXT)
        }
        button::Status::Disabled => (None, colors::TEXT_MUTED),
        _ => (None, colors::TEXT_MUTED),
    };
    button::Style {
        background,
        text_color,
        border: Border {
            radius: 8.0.into(),
            width: 1.0,
            color: colors::DIVIDER,
        },
        shadow: Shadow::default(),
    }
}

pub fn banner(_theme: &Theme) -> container::Style {
    container::Style {
        background: Some(Background::Color(colors::SURFACE)),
        border: Border {
            radius: 8.0.into(),
            ..Border::default()
        },
        ..container::Style::default()
    }
}

pub fn divider(_theme: &Theme) -> iced::widget::rule::Style {
    iced::widget::rule::Style {
        color: colors::DIVIDER,
        width: 1,
        radius: 0.0.into(),
        fill_mode: iced::widget::rule::FillMode::Full,
    }
}
