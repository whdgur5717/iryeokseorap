use crate::Rule;

pub fn name(input: &str) -> Result<&str, Rule> {
    let name = input.trim();
    if name.is_empty() {
        return Err(Rule::EmptyName);
    }
    let stem = name
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    if name.ends_with('.')
        || name.chars().any(|c| c < ' ' || r#"<>:"/\|?*"#.contains(c))
        || matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || matches!(
            stem.as_bytes(),
            [b'C', b'O', b'M', b'1'..=b'9'] | [b'L', b'P', b'T', b'1'..=b'9']
        )
    {
        return Err(Rule::InvalidName);
    }
    Ok(name)
}

#[test]
fn names_are_a_single_portable_directory_component() {
    assert_eq!(name("  내 이력서  "), Ok("내 이력서"));
    for invalid in [
        "",
        " ",
        ".",
        "..",
        "../outside",
        "a/b",
        "a\\b",
        "a:b",
        "a\0b",
        "CON",
        "nul.txt",
        "name.",
        "com1",
        "lpt9.txt",
    ] {
        assert!(name(invalid).is_err(), "{invalid}");
    }
}
