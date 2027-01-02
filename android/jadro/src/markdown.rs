//! Text návodů v Markdownu na bloky pro rozhraní. Stejná pravidla jako na webu (components/zakulisi/Markdown.tsx):
//! HTML se zahodí, z obrázku zůstane nic a odkaz smí vést jen na web, e-mail nebo jinam v Ateliéru.

use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, Parser, Tag, TagEnd};
use serde_json::{json, Value};

fn safe(url: &str) -> bool {
    let head = url.split(['/', '?', '#']).next().unwrap_or("");
    match head.split_once(':') {
        None => true,
        Some((scheme, _)) => ["http", "https", "mailto"].iter().any(|s| scheme.eq_ignore_ascii_case(s)),
    }
}

/// Přidá prvek. Text mimo odstavec (položka těsného seznamu) dostane odstavec vlastní.
fn push(stack: &mut [(Value, Vec<Value>)], v: Value, inline: bool) {
    let Some((open, kids)) = stack.last_mut() else { return };
    if inline && matches!(open["t"].as_str(), Some("root" | "li" | "quote")) {
        if let Some(c) = kids.last_mut().filter(|l| l["t"] == "p" && l["loose"] == true).and_then(|l| l["c"].as_array_mut()) {
            c.push(v);
        } else {
            kids.push(json!({ "t": "p", "loose": true, "c": [v] }));
        }
    } else {
        kids.push(v);
    }
}

/// Bloky: `h` (level), `p`, `ul`, `ol` (start), `li`, `quote`, `pre`, `hr`. V textu: `text`, `code`, `b`, `i`, `a` (href), `br`.
pub fn parse(source: &str) -> Value {
    let mut stack = vec![(json!({ "t": "root" }), Vec::new())];
    let mut image = 0;
    for e in Parser::new(source) {
        match e {
            Event::Start(Tag::Image { .. }) => image += 1,
            Event::End(TagEnd::Image) => image -= 1,
            _ if image > 0 => {}
            Event::Start(tag) => {
                let open = match tag {
                    Tag::Paragraph => json!({ "t": "p" }),
                    Tag::Heading { level, .. } => json!({ "t": "h", "level": match level { HeadingLevel::H1 | HeadingLevel::H2 => 2, HeadingLevel::H3 => 3, _ => 4 } }),
                    Tag::BlockQuote(_) => json!({ "t": "quote" }),
                    Tag::CodeBlock(CodeBlockKind::Fenced(_) | CodeBlockKind::Indented) => json!({ "t": "pre" }),
                    Tag::List(None) => json!({ "t": "ul" }),
                    Tag::List(Some(n)) => json!({ "t": "ol", "start": n }),
                    Tag::Item => json!({ "t": "li" }),
                    Tag::Strong => json!({ "t": "b" }),
                    Tag::Emphasis => json!({ "t": "i" }),
                    Tag::Link { dest_url, .. } if safe(&dest_url) => json!({ "t": "a", "href": dest_url.as_ref() }),
                    _ => json!({ "t": "span" }),
                };
                stack.push((open, Vec::new()));
            }
            Event::End(_) => {
                let Some((mut v, kids)) = stack.pop() else { break };
                let inline = matches!(v["t"].as_str(), Some("b" | "i" | "a" | "span"));
                if v["t"] == "span" {
                    kids.into_iter().for_each(|k: Value| { let text = k["t"] != "p"; push(&mut stack, k, text) });
                } else {
                    v["c"] = Value::Array(kids);
                    push(&mut stack, v, inline);
                }
            }
            Event::Text(s) => push(&mut stack, json!({ "t": "text", "v": s.as_ref() }), true),
            Event::Code(s) => push(&mut stack, json!({ "t": "code", "v": s.as_ref() }), true),
            Event::SoftBreak => push(&mut stack, json!({ "t": "text", "v": " " }), true),
            Event::HardBreak => push(&mut stack, json!({ "t": "br" }), true),
            Event::Rule => push(&mut stack, json!({ "t": "hr" }), false),
            _ => {}
        }
    }
    Value::Array(stack.swap_remove(0).1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bloky_a_text() {
        let v = parse("## Ceník\n\nPiš **jasně** a *krátce*.\n\n3. první\n4. druhý\n\n> citace\n\n---\n");
        assert_eq!(v[0], json!({ "t": "h", "level": 2, "c": [{ "t": "text", "v": "Ceník" }] }));
        assert_eq!(v[1]["c"][1], json!({ "t": "b", "c": [{ "t": "text", "v": "jasně" }] }));
        assert_eq!((v[2]["t"].as_str(), v[2]["start"].as_u64()), (Some("ol"), Some(3)));
        assert_eq!(v[2]["c"][1]["c"][0]["c"][0]["v"], "druhý");
        assert_eq!((v[3]["t"].as_str(), v[4]["t"].as_str()), (Some("quote"), Some("hr")));
    }

    #[test]
    fn nebezpecne_casti_zmizi() {
        let v = parse("<script>alert(1)</script>\n\nA <b>b</b> ![obr](https://x.cz/a.png) [zlo](javascript:alert) [web](/atelier)");
        let s = v.to_string();
        assert!(!s.contains("script") && !s.contains("x.cz") && !s.contains("obr"), "{s}");
        assert!(s.contains("zlo") && s.contains("\"/atelier\""), "{s}");
    }

    #[test]
    fn vnoreny_seznam_a_formatovani_v_tesne_polozce() {
        let v = parse("- a **b** c\n  - d\n");
        let li = &v[0]["c"][0]["c"];
        assert_eq!(li[0]["c"].as_array().map(Vec::len), Some(3));
        assert_eq!(li[1]["t"], "ul");
    }
}
