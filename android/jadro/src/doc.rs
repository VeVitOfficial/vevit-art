//! Dokument kresby: typy, nový dokument, kontrola načtených dat a zápis.
//!
//! Soubor je stejný jako na webu (`lib/studio/draw/doc.ts`), kresba se proto dá otevřít v obou.
//! Prvky jsou neměnné a sdílené přes `Arc`: krok zpět je jen odkaz na předchozí stav a vykreslovač
//! pozná nezměněné tahy podle totožnosti.

use crate::color::{parse_hex, to_hex, Rgb};
use crate::geometry::*;
use crate::image_data::Picture;
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fmt::Write;
use std::sync::{Arc, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Brush {
    Pen,
    Pencil,
    Ink,
    Marker,
    Water,
    Air,
    Fill,
    Eraser,
}
impl Brush {
    pub fn name(self) -> &'static str {
        match self {
            Brush::Pen => "pen",
            Brush::Pencil => "pencil",
            Brush::Ink => "ink",
            Brush::Marker => "marker",
            Brush::Water => "water",
            Brush::Air => "air",
            Brush::Fill => "fill",
            Brush::Eraser => "eraser",
        }
    }
    /// Kolikrát může být tah širší než jeho velikost (náklon tužky, měkký okraj).
    pub fn spread(self) -> f64 {
        match self {
            Brush::Pencil => 3.2,
            Brush::Air => 1.1,
            Brush::Fill => 0.0,
            _ => 1.0,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Blend {
    SourceOver,
    Multiply,
    Screen,
    Overlay,
    SoftLight,
    ColorDodge,
    Luminosity,
    Color,
}
impl Blend {
    pub fn css(self) -> &'static str {
        match self {
            Blend::SourceOver => "source-over",
            Blend::Multiply => "multiply",
            Blend::Screen => "screen",
            Blend::Overlay => "overlay",
            Blend::SoftLight => "soft-light",
            Blend::ColorDodge => "color-dodge",
            Blend::Luminosity => "luminosity",
            Blend::Color => "color",
        }
    }
}

#[derive(Debug)]
pub struct Stroke {
    pub brush: Brush,
    pub color: Rgb,
    /// Průměr v jednotkách plátna.
    pub size: f64,
    pub points: Vec<f64>,
}
#[derive(Debug)]
pub enum Kind {
    Stroke(Stroke),
    Picture { data: Arc<Picture>, w: f64, h: f64, m: Mat },
}
#[derive(Debug)]
pub struct Item {
    pub id: Arc<str>,
    pub layer: Arc<str>,
    /// Krytí 0–1.
    pub opacity: f64,
    /// Čas vzniku (ms), určuje pořadí v časosběru.
    pub time: f64,
    pub kind: Kind,
    /// Body připravené pro štětec (vyhlazené), spočítají se jednou. Plní `brush.rs`.
    pub prepared: OnceLock<Vec<f64>>,
    bounds: OnceLock<Rect>,
    paint_box: OnceLock<Rect>,
}

impl Item {
    pub fn new(id: Arc<str>, layer: Arc<str>, opacity: f64, time: f64, kind: Kind) -> Self {
        Item { id, layer, opacity, time, kind, prepared: OnceLock::new(), bounds: OnceLock::new(), paint_box: OnceLock::new() }
    }
    pub fn stroke(&self) -> Option<&Stroke> {
        match &self.kind {
            Kind::Stroke(s) => Some(s),
            _ => None,
        }
    }
    pub fn is(&self, b: Brush) -> bool {
        self.stroke().is_some_and(|s| s.brush == b)
    }
    /// Kopie s jiným obsahem, pod stejným id a ve stejné vrstvě.
    pub fn with(&self, kind: Kind) -> Item {
        Item::new(self.id.clone(), self.layer.clone(), self.opacity, self.time, kind)
    }
    pub fn with_points(&self, points: Vec<f64>) -> Item {
        let s = self.stroke().expect("jen tah má body");
        self.with(Kind::Stroke(Stroke { brush: s.brush, color: s.color, size: s.size, points }))
    }
    pub fn copy(&self) -> Item {
        self.transformed(&IDENTITY)
    }
    pub fn transformed(&self, m: &Mat) -> Item {
        self.with(match &self.kind {
            Kind::Stroke(s) => Kind::Stroke(Stroke {
                brush: s.brush,
                color: s.color,
                size: s.size * scale_of(m),
                points: transform_points(&s.points, m),
            }),
            Kind::Picture { data, w, h, m: old } => Kind::Picture { data: data.clone(), w: *w, h: *h, m: mul(m, old) },
        })
    }
    /// Kam všude prvek kreslí. Hladká čára přesahuje své uložené body, ze kterých je `bounds` (stejné jako na webu).
    pub fn paint_box(&self) -> Rect {
        *self.paint_box.get_or_init(|| match &self.kind {
            Kind::Stroke(s) => curve_box(&s.points, s.size / 2.0 * s.brush.spread() + 0.5),
            Kind::Picture { .. } => self.bounds(),
        })
    }
    pub fn bounds(&self) -> Rect {
        *self.bounds.get_or_init(|| match &self.kind {
            Kind::Stroke(s) => points_box(&s.points, s.size / 2.0 * s.brush.spread() + 0.5),
            Kind::Picture { w, h, m, .. } => Rect::new(0.0, 0.0, *w, *h).transform(m),
        })
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Layer {
    pub id: Arc<str>,
    pub name: String,
    pub visible: bool,
    pub locked: bool,
    pub opacity: f64,
    pub blend: Blend,
}
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Guide {
    pub kind: GuideKind,
    pub snap: bool,
    pub vps: Vec<Pt>,
    pub step: f64,
}

pub type Items = Arc<Vec<Arc<Item>>>;

#[derive(Clone, Debug)]
pub struct Doc {
    pub id: Arc<str>,
    pub title: String,
    pub bg: Rgb,
    pub layers: Vec<Layer>,
    pub items: Items,
    pub guide: Guide,
    pub symmetry: Symmetry,
    pub palette: Vec<Rgb>,
    pub created: f64,
    pub updated: f64,
}

pub const MAX_LAYERS: usize = 12;
pub const MAX_TITLE: usize = 120;
pub const MAX_LAYER_NAME: usize = 60;
pub const MAX_PALETTE: usize = 48;

pub fn now_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_millis() as f64)
}
/// UUID verze 4, stejné jako `crypto.randomUUID()` na webu (server jiný tvar id nepřijme).
pub fn new_id() -> Arc<str> {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).expect("systém má zdroj náhody");
    b[6] = b[6] & 0x0f | 0x40;
    b[8] = b[8] & 0x3f | 0x80;
    let mut s = String::with_capacity(36);
    for (i, v) in b.iter().enumerate() {
        if matches!(i, 4 | 6 | 8 | 10) {
            s.push('-');
        }
        let _ = write!(s, "{v:02x}");
    }
    s.into()
}
pub fn clip(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}
pub fn new_layer(name: &str) -> Layer {
    Layer { id: new_id(), name: name.into(), visible: true, locked: false, opacity: 1.0, blend: Blend::SourceOver }
}

impl Doc {
    pub fn new(title: &str) -> Doc {
        let now = now_ms();
        Doc {
            id: new_id(),
            title: if title.trim().is_empty() { "Nová kresba".into() } else { clip(title.trim(), MAX_TITLE) },
            bg: [255; 3],
            layers: vec![new_layer("Skica"), new_layer("Linky")],
            items: Arc::new(vec![]),
            guide: Guide { kind: GuideKind::None, snap: true, vps: vec![], step: 64.0 },
            symmetry: Symmetry { kind: SymmetryKind::None, n: 6, x: 0.0, y: 0.0 },
            palette: vec![],
            created: now,
            updated: now,
        }
    }

    /// Co je vidět: bez skrytých vrstev a bez gumy. `None` = prázdné plátno.
    pub fn content_box(&self) -> Option<Rect> {
        let shown: HashSet<&str> = self.layers.iter().filter(|l| l.visible).map(|l| &*l.id).collect();
        let b = self
            .items
            .iter()
            .filter(|i| shown.contains(&*i.layer) && !i.is(Brush::Eraser))
            .fold(EMPTY, |b, i| b.unite(&i.bounds()));
        (!b.is_empty()).then_some(b)
    }

    /// Zkontroluje a načte soubor. Vadné části vynechá; když nejde zachránit nic, vrátí `None`.
    pub fn parse(json: &str) -> Option<Doc> {
        // Prvky se rozebírají po jednom: strom celé velké kresby by zabral stovky MB.
        let o: HashMap<&str, &RawValue> = serde_json::from_str(json).ok()?;
        let value = |k: &str| o.get(k).and_then(|r| serde_json::from_str::<Value>(r.get()).ok()).unwrap_or(Value::Null);
        if value("v").as_f64() != Some(1.0) {
            return None;
        }
        let id = value("id").as_str()?.to_owned();
        let raw: Vec<&RawValue> = serde_json::from_str(o.get("items")?.get()).ok()?;
        let layers: Vec<Layer> = value("layers")
            .as_array()?
            .iter()
            .filter_map(|l| {
                Some(Layer {
                    id: l.get("id")?.as_str()?.into(),
                    name: text(l.get("name"), MAX_LAYER_NAME, "Vrstva"),
                    visible: l.get("visible") != Some(&Value::Bool(false)),
                    locked: l.get("locked") == Some(&Value::Bool(true)),
                    opacity: num(l.get("opacity"), 0.0, 1.0, 1.0),
                    blend: pick(l.get("blend")).unwrap_or(Blend::SourceOver),
                })
            })
            .collect();
        if layers.is_empty() {
            return None;
        }
        let ids: HashMap<&str, Arc<str>> = layers.iter().map(|l| (&*l.id, l.id.clone())).collect();
        let (g, s) = (value("guide"), value("symmetry"));
        let now = now_ms();
        let coord = |v: Option<&Value>| num(v, -1e7, 1e7, 0.0);
        Some(Doc {
            id: id.into(),
            title: text(Some(&value("title")), MAX_TITLE, "Bez názvu"),
            bg: value("bg").as_str().and_then(parse_hex).unwrap_or([255; 3]),
            items: Arc::new(
                raw.iter().filter_map(|r| parse_item(&serde_json::from_str(r.get()).ok()?, &ids)).map(Arc::new).collect(),
            ),
            guide: Guide {
                kind: pick(g.get("kind")).unwrap_or(GuideKind::None),
                snap: g.get("snap") != Some(&Value::Bool(false)),
                step: num(g.get("step"), 8.0, 1000.0, 64.0),
                vps: list(g.get("vps")).iter().take(3).map(|p| pt(coord(p.get("x")), coord(p.get("y")))).collect(),
            },
            symmetry: Symmetry {
                kind: pick(s.get("kind")).unwrap_or(SymmetryKind::None),
                n: js_round(num(s.get("n"), 2.0, 24.0, 6.0)) as u32,
                x: coord(s.get("x")),
                y: coord(s.get("y")),
            },
            palette: list(Some(&value("palette"))).iter().filter_map(|c| parse_hex(c.as_str()?)).take(MAX_PALETTE).collect(),
            created: num(Some(&value("created")), 0.0, 1e15, now),
            updated: num(Some(&value("updated")), 0.0, 1e15, now),
            layers,
        })
    }

    /// Zápis: souřadnice na setiny, tlak na tisíciny. Detail malých tahů (ve velkém přiblížení) zůstane.
    pub fn serialize(&self) -> String {
        let q = |s: &str| json(&s);
        let mut o = String::with_capacity(self.items.len() * 600 + 1000);
        let _ = write!(
            o,
            r#"{{"v":1,"id":{},"title":{},"bg":"{}","layers":{},"items":["#,
            q(&self.id), q(&self.title), to_hex(self.bg), json(&self.layers)
        );
        for (i, it) in self.items.iter().enumerate() {
            if i > 0 {
                o.push(',');
            }
            match &it.kind {
                Kind::Stroke(s) => {
                    let _ = write!(
                        o,
                        r#"{{"k":"s","id":{},"l":{},"b":"{}","c":"{}","s":{},"o":{},"t":{},"p":["#,
                        q(&it.id), q(&it.layer), s.brush.name(), to_hex(s.color), s.size, it.opacity, it.time
                    );
                    let f = 10f64.powf(((-s.size.log10()).ceil() + 3.0).max(2.0));
                    for (i, v) in s.points.iter().enumerate() {
                        let f = if i % 4 < 2 { f } else { 1000.0 };
                        let v = js_round(v * f) / f;
                        // „-0“ by prošlo, ale zbytečně zabírá místo.
                        let _ = write!(o, "{}{}", if i > 0 { "," } else { "" }, if v == 0.0 { 0.0 } else { v });
                    }
                    o.push_str("]}");
                }
                Kind::Picture { data, w, h, m } => {
                    let _ = write!(
                        o,
                        r#"{{"k":"i","id":{},"l":{},"src":{},"w":{w},"h":{h},"o":{},"t":{},"m":[{},{},{},{},{},{}]}}"#,
                        q(&it.id), q(&it.layer), q(&data.src), it.opacity, it.time, m[0], m[1], m[2], m[3], m[4], m[5]
                    );
                }
            }
        }
        let palette: Vec<String> = self.palette.iter().map(|c| to_hex(*c)).collect();
        let _ = write!(
            o,
            r#"],"guide":{},"symmetry":{},"palette":{},"created":{},"updated":{}}}"#,
            json(&self.guide), json(&self.symmetry), json(&palette), self.created, self.updated
        );
        o
    }
}

fn json<T: Serialize>(v: &T) -> String {
    serde_json::to_string(v).unwrap_or_else(|_| "null".into())
}

// ---------- Kontrola hodnot ----------
fn num(v: Option<&Value>, lo: f64, hi: f64, dflt: f64) -> f64 {
    v.and_then(Value::as_f64).filter(|n| n.is_finite()).map_or(dflt, |n| n.clamp(lo, hi))
}
fn text(v: Option<&Value>, max: usize, dflt: &str) -> String {
    v.and_then(Value::as_str).filter(|s| !s.is_empty()).map_or_else(|| dflt.into(), |s| clip(s, max))
}
fn list(v: Option<&Value>) -> &[Value] {
    v.and_then(Value::as_array).map_or(&[], |a| a)
}
fn pick<T: for<'a> Deserialize<'a>>(v: Option<&Value>) -> Option<T> {
    T::deserialize(v?).ok()
}
fn numbers(v: Option<&Value>) -> Option<Vec<f64>> {
    v?.as_array()?.iter().map(|x| x.as_f64().filter(|n| n.is_finite())).collect()
}

fn parse_item(o: &Value, layers: &HashMap<&str, Arc<str>>) -> Option<Item> {
    let layer = layers.get(o.get("l")?.as_str()?)?.clone();
    let id = o.get("id")?.as_str()?.into();
    let kind = match o.get("k")?.as_str()? {
        "s" => {
            let points = numbers(o.get("p"))?;
            if points.len() < STRIDE || points.len() % STRIDE != 0 {
                return None;
            }
            Kind::Stroke(Stroke { brush: pick(o.get("b"))?, color: parse_hex(o.get("c")?.as_str()?)?, size: num(o.get("s"), 0.001, 1e5, 4.0), points })
        }
        "i" => Kind::Picture {
            data: Arc::new(Picture::new(o.get("src")?.as_str()?)?),
            w: num(o.get("w"), 1.0, 1e5, 1.0),
            h: num(o.get("h"), 1.0, 1e5, 1.0),
            m: numbers(o.get("m"))?.try_into().ok()?,
        },
        _ => return None,
    };
    Some(Item::new(id, layer, num(o.get("o"), 0.0, 1.0, 1.0), num(o.get("t"), 0.0, 1e15, 0.0), kind))
}
