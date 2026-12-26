use crate::{version::Change, Document};
use domain::document::{Block, Inline, ListItem, Mark, RichText, SectionKind};
use similar::{capture_diff_slices, Algorithm, DiffTag};

// 비교에는 본문 구조를 사용하고, 표시용 텍스트는 차이가 결정된 뒤 만든다.
#[derive(PartialEq, Eq, PartialOrd, Ord, Hash)]
enum Line<'a> {
    Name(&'a str),
    Email(&'a str),
    Introduction,
    Section(&'a str, &'a SectionKind),
    Item(&'a str, &'a str),
    Block(&'a Block),
}

fn lines(document: &Document) -> Vec<Line<'_>> {
    let mut lines = vec![
        Line::Name(&document.name),
        Line::Email(&document.email),
        Line::Introduction,
    ];
    let RichText::Doc { content } = &document.introduction;
    lines.extend(content.iter().map(Line::Block));
    for section in &document.sections {
        lines.push(Line::Section(&section.section_id, &section.kind));
        for item in &section.items {
            lines.push(Line::Item(&item.item_id, &item.name));
            let RichText::Doc { content } = &item.description;
            lines.extend(content.iter().map(Line::Block));
        }
    }
    lines
}

fn inline(part: &Inline) -> String {
    match part {
        Inline::HardBreak => "\n".into(),
        Inline::Text { text, marks } => {
            let mut escaped = String::with_capacity(text.len());
            for ch in text.chars() {
                if matches!(ch, '\\' | '*' | '~' | '<' | '>') {
                    escaped.push('\\');
                }
                escaped.push(ch);
            }
            marks
                .iter()
                .flatten()
                .fold(escaped, |value, mark| match mark {
                    Mark::Bold => format!("**{value}**"),
                    Mark::Italic => format!("*{value}*"),
                    Mark::Strike => format!("~~{value}~~"),
                    Mark::Underline => format!("<u>{value}</u>"),
                })
        }
    }
}

fn block_text(block: &Block) -> String {
    match block {
        Block::Paragraph { content } => content.iter().flatten().map(inline).collect(),
        Block::OrderedList { content, attrs } | Block::BulletList { content, attrs } => content
            .iter()
            .enumerate()
            .map(|(i, ListItem::ListItem { content })| {
                let prefix = if matches!(block, Block::BulletList { .. }) {
                    "• ".to_owned()
                } else {
                    format!(
                        "{}. ",
                        attrs
                            .as_ref()
                            .and_then(|a| a.start)
                            .unwrap_or(1)
                            .saturating_add(i as i64)
                    )
                };
                prefix
                    + &content
                        .iter()
                        .map(block_text)
                        .collect::<Vec<_>>()
                        .join("\n")
                        .replace('\n', "\n  ")
            })
            .collect::<Vec<_>>()
            .join("\n"),
    }
}

fn render(lines: &[Line<'_>]) -> Vec<String> {
    let mut output = Vec::new();
    for line in lines {
        match line {
            Line::Name(text) | Line::Email(text) | Line::Item(_, text) => {
                output.push((*text).to_owned())
            }
            Line::Introduction => output.push("소개".into()),
            Line::Section(_, SectionKind::Experience) => output.push("경력".into()),
            Line::Section(_, SectionKind::Project) => output.push("프로젝트".into()),
            Line::Block(block) => output.extend(block_text(block).split('\n').map(str::to_owned)),
        }
    }
    output
}

pub(super) fn compare(before: &Document, after: &Document) -> Vec<Change> {
    let before = lines(before);
    let after = lines(after);
    let mut changes = Vec::new();
    for op in capture_diff_slices(Algorithm::Myers, &before, &after) {
        let (tag, old, new) = op.as_tag_tuple();
        if !old.is_empty() {
            changes.push(Change {
                value: render(&before[old]),
                added: false,
                removed: tag != DiffTag::Equal,
            });
        }
        if tag != DiffTag::Equal && !new.is_empty() {
            changes.push(Change {
                value: render(&after[new]),
                added: true,
                removed: false,
            });
        }
    }
    changes
}
