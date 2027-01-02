//! Stav kreslení: nástroje, vstup z pera, prstu a myši, gesta, historie, vrstvy a výběr.
//! Chová se stejně jako web (`lib/studio/draw/engine.ts`). Nezná Android ani čas: obojí dostává zvenku.
//!
//! - Jakmile se ozve pero, prsty jen posouvají plátno a dlaň se během tahu ignoruje.
//! - Souřadnice vstupu jsou v dp od levého horního rohu plochy.

use crate::canvas::{live_item, Area, Live, Renderer};
use crate::color::{contrast, Rgb};
use crate::doc::*;
use crate::geometry::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet, VecDeque};
use std::sync::Arc;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tool {
    Pen,
    Pencil,
    Ink,
    Marker,
    Water,
    Air,
    Fill,
    Eraser,
    Select,
    Nudge,
}
impl Tool {
    fn brush(self) -> Option<Brush> {
        Some(match self {
            Tool::Pen => Brush::Pen,
            Tool::Pencil => Brush::Pencil,
            Tool::Ink => Brush::Ink,
            Tool::Marker => Brush::Marker,
            Tool::Water => Brush::Water,
            Tool::Air => Brush::Air,
            Tool::Fill => Brush::Fill,
            Tool::Eraser => Brush::Eraser,
            Tool::Select | Tool::Nudge => return None,
        })
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EraserMode {
    Soft,
    Slice,
    Stroke,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PenButton {
    Eraser,
    Pick,
    Select,
}
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct ToolSetting {
    pub size: f64,
    pub opacity: f64,
    pub smooth: f64,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub tools: BTreeMap<Tool, ToolSetting>,
    pub eraser: EraserMode,
    /// Tlaková křivka −1 (lehká ruka) až 1 (těžká ruka).
    pub curve: f64,
    /// `None` = prst kreslí, dokud se neozve pero.
    pub finger_draws: Option<bool>,
    pub pen_button: PenButton,
    pub hold_shapes: bool,
    /// Stejná tloušťka na obrazovce při každém přiblížení.
    pub screen_size: bool,
    pub left_handed: bool,
}
impl Default for Settings {
    fn default() -> Self {
        let t = |size, opacity, smooth| ToolSetting { size, opacity, smooth };
        Settings {
            tools: BTreeMap::from([
                (Tool::Pen, t(4.0, 1.0, 0.3)), (Tool::Pencil, t(7.0, 0.85, 0.15)), (Tool::Ink, t(16.0, 1.0, 0.45)),
                (Tool::Marker, t(28.0, 0.55, 0.3)), (Tool::Water, t(60.0, 0.8, 0.3)), (Tool::Air, t(90.0, 0.6, 0.2)),
                (Tool::Fill, t(1.0, 1.0, 0.2)), (Tool::Eraser, t(30.0, 1.0, 0.1)), (Tool::Select, t(1.0, 1.0, 0.0)),
                (Tool::Nudge, t(120.0, 1.0, 0.0)),
            ]),
            eraser: EraserMode::Soft, curve: 0.0, finger_draws: None, pen_button: PenButton::Eraser,
            hold_shapes: true, screen_size: false, left_handed: false,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct View {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
    pub angle: f64,
    pub flip: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pointer {
    Touch,
    Pen,
    Mouse,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    Down,
    Move,
    Up,
    Cancel,
    Hover,
    Leave,
}
/// Tlačítka: guma na konci pera, boční tlačítko pera nebo pravé myši, prostřední tlačítko myši.
pub const ERASER_END: u32 = 1;
pub const SECONDARY: u32 = 2;
pub const MIDDLE: u32 = 4;

#[derive(Clone, Copy, Debug)]
pub struct Sample {
    pub x: f64,
    pub y: f64,
    pub pressure: f64,
    /// Odklon pera od kolmice v radiánech.
    pub tilt: f64,
    pub time: f64,
}
impl Sample {
    fn at(&self) -> Pt {
        pt(self.x, self.y)
    }
}

/// Příkaz z rozhraní. Přichází jako JSON, aby hranice s Kotlinem zůstala úzká.
#[derive(Debug, Deserialize)]
#[serde(tag = "do", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Command {
    Undo,
    Redo,
    Tool { tool: Tool },
    Color { color: String },
    PickMode { on: bool },
    Settings { settings: Settings },
    Title { title: String },
    Identity { id: String, title: String },
    Background { color: String },
    Palette { colors: Vec<String> },
    Layer { id: String },
    AddLayer,
    UpdateLayer { id: String, name: Option<String>, visible: Option<bool>, locked: Option<bool>, opacity: Option<f64>, blend: Option<Blend> },
    MoveLayer { id: String, by: i32 },
    RemoveLayer { id: String },
    DuplicateLayer { id: String },
    Guide { kind: GuideKind },
    GuideSnap { on: bool },
    GuideStep { step: f64 },
    Symmetry { kind: SymmetryKind, n: Option<u32> },
    Flip,
    Fit,
    ResetAngle,
    Wheel { x: f64, y: f64, dx: f64, dy: f64, zoom: bool },
    SelectAll,
    SelectNone,
    SelectSameColor,
    RecolorSelected,
    ScaleSelectedSize { by: f64 },
    DuplicateSelected,
    SelectedToLayer,
    DeleteSelected,
    Picture { src: String },
    PenSeen,
}

/// Oznámení pro rozhraní, vyzvedne si je spolu se stavem.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Notice {
    LayerLocked,
    LayerHidden,
    ShapeSnapped,
    BadPicture,
}

#[derive(Clone)]
struct Snapshot {
    items: Items,
    layers: Vec<Layer>,
    bg: Rgb,
    guide: Guide,
}

const MIN_ZOOM: f64 = 0.02;
const MAX_ZOOM: f64 = 64.0;
const HISTORY: usize = 200;
/// Dosah úchytu výběru v dp, pohodlné i pro prst.
const HANDLE: f64 = 24.0;
const HOLD_SHAPE_MS: f64 = 550.0;
const HOLD_PICK_MS: f64 = 420.0;
const SETTLE_MS: f64 = 140.0;
/// Kresby, které se celé překreslí do tolika ms, se překreslují i při posunu.
const SMOOTH_COST_MS: f64 = 10.0;

struct StrokeDrag {
    brush: Brush,
    smooth: f64,
    raw: Vec<f64>,
    last: Pt,
    last_at: f64,
    last_screen: Pt,
    pressure: f64,
    /// Zařízení opravdu měří tlak.
    real: bool,
    pen: bool,
    origin: Pt,
    angle: Option<f64>,
    snap: bool,
    shaped: bool,
    id: Arc<str>,
    layer: Arc<str>,
    color: Rgb,
    size: f64,
    opacity: f64,
    time: f64,
}
impl StrokeDrag {
    fn item(&self, points: Vec<f64>) -> Item {
        Item::new(self.id.clone(), self.layer.clone(), self.opacity, self.time, Kind::Stroke(Stroke { brush: self.brush, color: self.color, size: self.size, points }))
    }
}
#[derive(Clone, Copy, PartialEq, Eq)]
enum EditMode {
    Slice,
    Stroke,
    Nudge,
}
enum Drag {
    Stroke(Box<StrokeDrag>),
    Edit { mode: EditMode, last: Pt, saved: bool },
    Lasso(Vec<Pt>),
    Move { from: Pt },
    Scale { center: Pt, from: Pt },
    Rotate { center: Pt, from: Pt },
    Vanishing(usize),
    Axis,
    Pick,
    Pan { last: Pt },
}
struct Gesture {
    count: usize,
    at: f64,
    moved: bool,
    a: Pt,
    b: Pt,
}
#[derive(Clone, Copy)]
enum Hold {
    Shape(f64),
    Pick(f64, Pt),
}

/// Co se má objevit na obrazovce.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Output {
    Nothing,
    /// Změnila se jen část obrazu.
    Part(Area),
    /// Pohled se hýbe: ukázat hotový obraz posunutý maticí (body obrazu → body obrazovky).
    Moved(Mat),
}

pub struct Engine {
    pub doc: Doc,
    pub settings: Settings,
    pub tool: Tool,
    pub color: Rgb,
    pub layer: Arc<str>,
    pub view: View,
    pub selection: Arc<HashSet<Arc<str>>>,
    pub pen_seen: bool,
    /// Barva pod kapátkem, dokud ho uživatel drží.
    pub picking: Option<(Pt, Rgb)>,
    pub pick_mode: bool,
    /// Roste s každou změnou stavu, `doc_version` jen se změnou kresby (pro ukládání).
    pub version: u32,
    pub doc_version: u32,
    pub notices: Vec<Notice>,
    pub renderer: Renderer,
    past: VecDeque<Snapshot>,
    future: Vec<Snapshot>,
    w: f64,
    h: f64,
    density: f64,
    fitted: bool,
    live: Live,
    drag: Option<Drag>,
    drag_pointer: i32,
    touches: Vec<(i32, Pt)>,
    gesture: Option<Gesture>,
    hover: Option<(Pt, bool)>,
    hold: Option<Hold>,
    settle_at: Option<f64>,
    redraw: bool,
}

impl Engine {
    pub fn new(doc: Doc, settings: Settings) -> Self {
        // Uložené nastavení ze starší verze nemusí znát všechny nástroje.
        let mut tools = Settings::default().tools;
        tools.extend(settings.tools.clone());
        Engine {
            layer: doc.layers.last().expect("kresba má vrstvu").id.clone(),
            doc, settings: Settings { tools, ..settings }, tool: Tool::Pen, color: [0x16; 3],
            view: View { x: 0.0, y: 0.0, zoom: 1.0, angle: 0.0, flip: false },
            selection: Arc::default(), pen_seen: false, picking: None, pick_mode: false, version: 1, doc_version: 0, notices: vec![],
            renderer: Renderer::new(), past: VecDeque::new(), future: vec![], w: 1.0, h: 1.0, density: 1.0, fitted: false, live: Live::default(),
            drag: None, drag_pointer: -1, touches: vec![], gesture: None, hover: None, hold: None, settle_at: None, redraw: true,
        }
    }

    fn notify(&mut self) {
        self.version += 1;
        self.redraw = true;
    }
    fn changed(&mut self) {
        // Čas musí růst i při dvou změnách v jedné milisekundě, porovnává ho synchronizace.
        self.doc.updated = now_ms().max(self.doc.updated + 1.0);
        self.doc_version += 1;
        self.notify();
    }

    // ---------- Pohled ----------
    pub fn matrix(&self) -> Mat {
        let View { x, y, zoom, angle, flip } = self.view;
        let (c, s) = (angle.cos() * zoom, angle.sin() * zoom);
        let m = [c, s, -s, c, x, y];
        if flip { mul(&[-1.0, 0.0, 0.0, 1.0, self.w, 0.0], &m) } else { m }
    }
    fn to_world(&self, p: Pt) -> Pt {
        apply(&invert(&self.matrix()), p.x, p.y)
    }
    fn to_screen(&self, p: Pt) -> Pt {
        apply(&self.matrix(), p.x, p.y)
    }

    /// Velikost plochy v dp a hustota displeje.
    pub fn resize(&mut self, w: f64, h: f64, density: f64, now: f64) {
        let (old, size) = ((self.w, self.h), (w.max(1.0), h.max(1.0)));
        (self.w, self.h) = size;
        self.density = density;
        self.renderer.resize(self.w, self.h, density);
        if !self.fitted {
            self.fitted = true;
            self.fit(true, now);
        } else if old != size {
            // Otočení displeje: střed obrazovky zůstane nad stejným místem kresby.
            self.view.x += (self.w - old.0) / 2.0;
            self.view.y += (self.h - old.1) / 2.0;
        }
        self.settle_at = None;
        self.redraw = true;
    }

    /// Celá kresba na obrazovku; prázdné plátno začíná ve středu.
    fn fit(&mut self, initial: bool, now: f64) {
        let flip = self.view.flip;
        self.view = match self.doc.content_box() {
            None => View { x: self.w / 2.0, y: self.h / 2.0, zoom: 1.0, angle: 0.0, flip },
            Some(b) => {
                let fill = ((self.w - 48.0) / b.w().max(1.0)).min((self.h - 160.0) / b.h().max(1.0));
                let zoom = fill.min(if initial { 1.0 } else { 8.0 }).clamp(MIN_ZOOM, MAX_ZOOM);
                let c = b.center();
                View { x: self.w / 2.0 - c.x * zoom, y: self.h / 2.0 - c.y * zoom, zoom, angle: 0.0, flip }
            }
        };
        self.view_moved(now);
    }
    fn visible_box(&self) -> Rect {
        Rect::new(0.0, 0.0, self.w, self.h).transform(&invert(&self.matrix()))
    }
    fn reset_angle(&mut self, now: f64) {
        let turn = if self.view.flip { self.view.angle } else { -self.view.angle };
        self.zoom_by(pt(self.w / 2.0, self.h / 2.0), 1.0, turn, pt(0.0, 0.0), now);
    }
    /// Přiblížení, otočení a posun kolem bodu obrazovky.
    fn zoom_by(&mut self, at: Pt, k: f64, turn: f64, shift: Pt, now: f64) {
        // Uvnitř zrcadleného pohledu je osa x opačně.
        let f = self.view.flip;
        let p = if f { pt(self.w - at.x, at.y) } else { at };
        let zoom = (self.view.zoom * k).clamp(MIN_ZOOM, MAX_ZOOM);
        let t = if f { -turn } else { turn };
        let o = apply(&around(p, zoom / self.view.zoom, t), self.view.x, self.view.y);
        self.view = View { zoom, angle: self.view.angle + t, x: o.x + if f { -shift.x } else { shift.x }, y: o.y + shift.y, flip: f };
        self.view_moved(now);
    }
    fn view_moved(&mut self, now: f64) {
        // Malé kresby se překreslí při každém snímku, velké až když se plátno zastaví.
        self.settle_at = (self.renderer.cost > SMOOTH_COST_MS).then_some(now + SETTLE_MS);
        self.notify();
    }

    // ---------- Snímek ----------
    /// Kdy se má jádro samo ozvat (podržení pera, zastavení pohybu).
    pub fn deadline(&self) -> Option<f64> {
        let hold = self.hold.map(|h| match h {
            Hold::Shape(t) | Hold::Pick(t, _) => t,
        });
        [hold, self.settle_at].into_iter().flatten().reduce(f64::min)
    }
    pub fn wants_frame(&self) -> bool {
        self.redraw
    }
    pub fn tick(&mut self, now: f64) {
        match self.hold {
            Some(Hold::Shape(t)) if now >= t => {
                self.hold = None;
                self.snap_shape();
            }
            Some(Hold::Pick(t, p)) if now >= t => {
                self.hold = None;
                if matches!(self.drag, Some(Drag::Pan { .. })) {
                    self.drag = Some(Drag::Pick);
                    self.pick_at(p);
                }
            }
            _ => {}
        }
        if self.settle_at.is_some_and(|t| now >= t) {
            self.settle_at = None;
            self.redraw = true;
        }
    }

    pub fn render(&mut self) -> Output {
        self.redraw = false;
        let view = self.matrix();
        let drawing = self.drag.as_ref().is_some_and(|d| !matches!(d, Drag::Pan { .. }));
        if self.settle_at.is_some() && !drawing {
            if let Some(shown) = self.renderer.shown {
                return Output::Moved(mul(&self.renderer.matrix(&view), &invert(&shown)));
            }
        }
        if drawing {
            self.settle_at = None;
        }
        let strokes = match &self.drag {
            Some(Drag::Stroke(d)) => {
                let it = d.item(d.raw.clone());
                let copies: Vec<Item> = symmetry_copies(&self.doc.symmetry).iter().enumerate().map(|(i, m)| {
                    let c = it.transformed(m);
                    Item::new(format!("{}/{i}", d.id).into(), c.layer.clone(), c.opacity, c.time, c.kind)
                }).collect();
                std::iter::once(it).chain(copies).map(live_item).collect()
            }
            _ => vec![],
        };
        let live = Live { strokes, ..self.live.clone() };
        self.renderer.paint(&self.doc, &view, &live).map_or(Output::Nothing, Output::Part)
    }

    // ---------- Historie ----------
    fn snapshot(&self) -> Snapshot {
        Snapshot { items: self.doc.items.clone(), layers: self.doc.layers.clone(), bg: self.doc.bg, guide: self.doc.guide.clone() }
    }
    fn remember(&mut self) {
        self.past.push_back(self.snapshot());
        if self.past.len() > HISTORY {
            self.past.pop_front();
        }
        self.future.clear();
    }
    pub fn can_undo(&self) -> bool {
        !self.past.is_empty()
    }
    pub fn can_redo(&self) -> bool {
        !self.future.is_empty()
    }
    fn travel(&mut self, back: bool) {
        self.cancel_drag();
        let Some(s) = (if back { self.past.pop_back() } else { self.future.pop() }) else { return };
        let now = self.snapshot();
        if back { self.future.push(now) } else { self.past.push_back(now) }
        self.doc.items = s.items;
        self.doc.layers = s.layers;
        self.doc.bg = s.bg;
        self.doc.guide = s.guide;
        self.fix_refs();
        self.changed();
    }
    fn fix_refs(&mut self) {
        if !self.doc.layers.iter().any(|l| l.id == self.layer) {
            self.layer = self.doc.layers.last().expect("kresba má vrstvu").id.clone();
        }
        if !self.selection.is_empty() {
            let kept: HashSet<Arc<str>> = self.doc.items.iter().filter(|i| self.selection.contains(&i.id)).map(|i| i.id.clone()).collect();
            self.selection = Arc::new(kept);
        }
    }
    /// Jedna vratná úprava dokumentu.
    fn edit(&mut self, f: impl FnOnce(&mut Doc)) {
        self.remember();
        f(&mut self.doc);
        self.fix_refs();
        self.changed();
    }
    fn edit_items(&mut self, items: Vec<Arc<Item>>) {
        self.edit(|d| d.items = Arc::new(items));
    }

    // ---------- Příkazy ----------
    pub fn run(&mut self, c: Command, now: f64) {
        match c {
            Command::Undo => self.travel(true),
            Command::Redo => self.travel(false),
            Command::Tool { tool } => self.set_tool(tool),
            Command::Color { color } => {
                if let Some(c) = crate::color::parse_hex(&color) {
                    self.color = c;
                    self.notify();
                }
            }
            Command::PickMode { on } => {
                self.pick_mode = on;
                self.notify();
            }
            Command::Settings { settings } => {
                self.settings = settings;
                self.notify();
            }
            Command::Title { title } => {
                self.doc.title = clip(&title, MAX_TITLE);
                self.changed();
            }
            // Kopie po střetu s jiným zařízením: stejná kresba pod novým id.
            Command::Identity { id, title } => {
                self.doc.id = id.into();
                self.doc.title = clip(&title, MAX_TITLE);
                self.changed();
            }
            Command::Background { color } => {
                if let Some(c) = crate::color::parse_hex(&color) {
                    self.doc.bg = c;
                    self.changed();
                }
            }
            Command::Palette { colors } => {
                self.doc.palette = colors.iter().filter_map(|c| crate::color::parse_hex(c)).take(MAX_PALETTE).collect();
                self.changed();
            }
            Command::Layer { id } => {
                if let Some(l) = self.doc.layers.iter().find(|l| *l.id == *id) {
                    self.layer = l.id.clone();
                    self.notify();
                }
            }
            Command::AddLayer => {
                if self.doc.layers.len() < MAX_LAYERS {
                    let l = new_layer(&format!("Vrstva {}", self.doc.layers.len() + 1));
                    let (id, at) = (l.id.clone(), self.layer_index(&self.layer).map_or(0, |i| i + 1));
                    self.edit(|d| d.layers.insert(at, l));
                    self.layer = id;
                }
            }
            Command::UpdateLayer { id, name, visible, locked, opacity, blend } => {
                let Some(i) = self.layer_index(&id) else { return };
                self.edit(|d| {
                    let l = &mut d.layers[i];
                    if let Some(n) = name.map(|n| clip(n.trim(), MAX_LAYER_NAME)).filter(|n| !n.is_empty()) {
                        l.name = n;
                    }
                    l.visible = visible.unwrap_or(l.visible);
                    l.locked = locked.unwrap_or(l.locked);
                    l.opacity = opacity.unwrap_or(l.opacity).clamp(0.0, 1.0);
                    l.blend = blend.unwrap_or(l.blend);
                });
            }
            Command::MoveLayer { id, by } => {
                let Some(i) = self.layer_index(&id) else { return };
                let j = i as i64 + by.signum() as i64;
                if j >= 0 && (j as usize) < self.doc.layers.len() {
                    self.edit(|d| d.layers.swap(i, j as usize));
                }
            }
            Command::RemoveLayer { id } => {
                if self.doc.layers.len() > 1 && self.layer_index(&id).is_some() {
                    self.edit(|d| {
                        d.layers.retain(|l| *l.id != *id);
                        d.items = Arc::new(d.items.iter().filter(|i| *i.layer != *id).cloned().collect());
                    });
                }
            }
            Command::DuplicateLayer { id } => {
                let Some(i) = self.layer_index(&id).filter(|_| self.doc.layers.len() < MAX_LAYERS) else { return };
                let src = self.doc.layers[i].clone();
                let copy = Layer { id: new_id(), name: clip(&format!("{} (kopie)", src.name), MAX_LAYER_NAME), ..src };
                let new = copy.id.clone();
                let mut items = self.doc.items.to_vec();
                items.extend(self.doc.items.iter().filter(|i| *i.layer == *id).map(|i| {
                    let c = i.copy();
                    Arc::new(Item::new(new_id(), new.clone(), c.opacity, c.time, c.kind))
                }));
                self.edit(|d| {
                    d.layers.insert(i + 1, copy);
                    d.items = Arc::new(items);
                });
                self.layer = new;
            }
            Command::Guide { kind } => self.set_guide(kind),
            Command::GuideSnap { on } => self.edit(|d| d.guide.snap = on),
            Command::GuideStep { step } => {
                self.doc.guide.step = step.clamp(8.0, 1000.0);
                self.changed();
            }
            Command::Symmetry { kind, n } => {
                let c = self.visible_box().center();
                let s = &mut self.doc.symmetry;
                if s.kind == SymmetryKind::None {
                    (s.x, s.y) = (c.x, c.y);
                }
                s.kind = kind;
                s.n = n.unwrap_or(s.n).clamp(2, 24);
                self.changed();
            }
            Command::Flip => {
                self.view.flip = !self.view.flip;
                self.view_moved(now);
            }
            Command::Fit => self.fit(false, now),
            Command::ResetAngle => self.reset_angle(now),
            Command::Wheel { x, y, dx, dy, zoom } => {
                let p = pt(x, y);
                if zoom { self.zoom_by(p, (dy * 0.16).exp(), 0.0, pt(0.0, 0.0), now) } else { self.zoom_by(p, 1.0, 0.0, pt(dx * 48.0, dy * 48.0), now) }
            }
            Command::SelectAll => {
                self.set_tool(Tool::Select);
                let ids = self.editable().filter(|i| i.layer == self.layer).map(|i| i.id.clone()).collect();
                self.select(ids);
            }
            Command::SelectNone => {
                self.cancel_drag();
                self.select(HashSet::new());
            }
            Command::SelectSameColor => {
                let mut colors: HashSet<Rgb> = self.selected().filter_map(|i| i.stroke()).map(|s| s.color).collect();
                if colors.is_empty() {
                    colors.insert(self.color);
                }
                let ids = self.editable().filter(|i| i.stroke().is_some_and(|s| s.brush != Brush::Eraser && colors.contains(&s.color))).map(|i| i.id.clone()).collect();
                self.select(ids);
            }
            Command::RecolorSelected => {
                let color = self.color;
                self.update_selected(|i| match &i.kind {
                    Kind::Stroke(s) => Some(i.with(Kind::Stroke(Stroke { brush: s.brush, color, size: s.size, points: s.points.clone() }))),
                    _ => None,
                });
            }
            Command::ScaleSelectedSize { by } => self.update_selected(|i| match &i.kind {
                Kind::Stroke(s) => Some(i.with(Kind::Stroke(Stroke { brush: s.brush, color: s.color, size: (s.size * by).clamp(0.001, 1e5), points: s.points.clone() }))),
                _ => None,
            }),
            Command::SelectedToLayer => {
                let layer = self.layer.clone();
                self.update_selected(|i| {
                    let c = i.copy();
                    Some(Item::new(c.id, layer.clone(), c.opacity, c.time, c.kind))
                });
            }
            Command::DuplicateSelected => {
                let d = 24.0 / self.view.zoom;
                let now = now_ms();
                let copies: Vec<Arc<Item>> = self.selected().map(|i| {
                    let c = i.transformed(&[1.0, 0.0, 0.0, 1.0, d, d]);
                    Arc::new(Item::new(new_id(), c.layer, c.opacity, now, c.kind))
                }).collect();
                self.add_items(copies);
            }
            Command::DeleteSelected => {
                if !self.selection.is_empty() {
                    self.edit_items(self.doc.items.iter().filter(|i| !self.selection.contains(&i.id)).cloned().collect());
                }
            }
            Command::Picture { src } => self.add_picture(&src),
            Command::PenSeen => self.pen_seen = true,
        }
    }

    /// Vrátí obsah starší verze jako jeden krok, který jde vzít zpět.
    pub fn restore(&mut self, old: &Doc) {
        self.edit(|doc| {
            doc.items = old.items.clone();
            doc.layers = old.layers.clone();
            doc.bg = old.bg;
            doc.guide = old.guide.clone();
        });
    }

    fn set_tool(&mut self, t: Tool) {
        self.tool = t;
        self.pick_mode = false;
        if t != Tool::Select {
            self.selection = Arc::default();
        }
        self.notify();
    }
    fn layer_index(&self, id: &str) -> Option<usize> {
        self.doc.layers.iter().position(|l| *l.id == *id)
    }
    /// Průměr nástroje v jednotkách plátna.
    fn world_size(&self, t: Tool) -> f64 {
        self.settings.tools[&t].size / if self.settings.screen_size || t == Tool::Nudge { self.view.zoom } else { 1.0 }
    }

    // ---------- Výběr ----------
    fn selected(&self) -> impl Iterator<Item = &Arc<Item>> {
        self.doc.items.iter().filter(|i| self.selection.contains(&i.id))
    }
    fn select(&mut self, ids: HashSet<Arc<str>>) {
        self.selection = Arc::new(ids);
        self.notify();
    }
    /// Upraví vybrané prvky jako jeden krok; `None` prvek nechá být.
    fn update_selected(&mut self, f: impl Fn(&Item) -> Option<Item>) {
        if !self.selection.is_empty() {
            self.edit_items(self.doc.items.iter().map(|i| if self.selection.contains(&i.id) { f(i).map_or_else(|| i.clone(), Arc::new) } else { i.clone() }).collect());
        }
    }
    fn add_items(&mut self, new: Vec<Arc<Item>>) {
        if new.is_empty() {
            return;
        }
        let ids = new.iter().map(|i| i.id.clone()).collect();
        self.edit_items(self.doc.items.iter().cloned().chain(new).collect());
        self.tool = Tool::Select;
        self.select(ids);
    }
    fn add_picture(&mut self, src: &str) {
        let data = crate::image_data::Picture::new(src).map(Arc::new);
        let Some((data, (pw, ph))) = data.and_then(|d| d.size().map(|s| (d, s))) else {
            self.notices.push(Notice::BadPicture);
            return self.notify();
        };
        let (w, h, b) = (pw as f64, ph as f64, self.visible_box());
        let k = (b.w() * 0.6 / w).min(b.h() * 0.6 / h);
        let c = b.center();
        let m = [k, 0.0, 0.0, k, c.x - w * k / 2.0, c.y - h * k / 2.0];
        self.add_items(vec![Arc::new(Item::new(new_id(), self.layer.clone(), 1.0, now_ms(), Kind::Picture { data, w, h, m }))]);
    }
    /// Prvky ve viditelných a odemčených vrstvách.
    fn editable(&self) -> impl Iterator<Item = &Arc<Item>> {
        let ok: HashSet<&str> = self.doc.layers.iter().filter(|l| l.visible && !l.locked).map(|l| &*l.id).collect();
        self.doc.items.iter().filter(move |i| ok.contains(&*i.layer))
    }
    fn hit_test(&self, w: Pt, reach: f64) -> Option<Arc<str>> {
        let hit = |it: &Item| {
            it.bounds().pad(reach).contains(w)
                && match &it.kind {
                    Kind::Picture { w: pw, h: ph, m, .. } => {
                        let q = apply(&invert(m), w.x, w.y);
                        q.x >= 0.0 && q.y >= 0.0 && q.x <= *pw && q.y <= *ph
                    }
                    Kind::Stroke(s) => match s.brush {
                        Brush::Fill => in_polygon(w.x, w.y, &corners(&s.points)),
                        Brush::Eraser => false,
                        _ => hits_stroke(&s.points, w.x, w.y, s.size / 2.0 + reach),
                    },
                }
        };
        self.editable().filter(|i| hit(i)).last().map(|i| i.id.clone())
    }
    fn selection_box(&self) -> Option<Rect> {
        if self.selection.is_empty() {
            return None;
        }
        let b = self.selected().fold(EMPTY, |b, i| b.unite(&i.bounds()));
        (!b.is_empty()).then_some(b)
    }
    /// Rohy výběru na obrazovce (i během tažení) a úchyt otáčení.
    fn handles(&self) -> Option<([Pt; 4], Pt)> {
        let b = self.selection_box()?;
        let m = mul(&self.matrix(), &self.live.lift);
        let c = b.corners().map(|p| apply(&m, p.x, p.y));
        let mid = pt((c[0].x + c[1].x) / 2.0, (c[0].y + c[1].y) / 2.0);
        let center = pt((c[0].x + c[2].x) / 2.0, (c[0].y + c[2].y) / 2.0);
        let d = mid.dist(center).max(1e-9);
        Some((c, pt(mid.x + (mid.x - center.x) / d * 36.0, mid.y + (mid.y - center.y) / d * 36.0)))
    }

    fn set_guide(&mut self, kind: GuideKind) {
        let b = self.visible_box();
        let (c, w, h) = (b.center(), b.w(), b.h());
        let vps = match kind {
            GuideKind::Persp1 => vec![c],
            GuideKind::Persp2 => vec![pt(c.x - w * 0.42, c.y), pt(c.x + w * 0.42, c.y)],
            GuideKind::Persp3 => vec![pt(c.x - w * 0.42, c.y - h * 0.15), pt(c.x + w * 0.42, c.y - h * 0.15), pt(c.x, c.y + h * 0.38)],
            _ => vec![],
        };
        self.edit(|d| {
            d.guide.kind = kind;
            d.guide.vps = vps;
        });
    }

    // ---------- Vstup ----------
    /// Událost ukazatele. `samples` = všechny body od minulé události, poslední je nejnovější.
    pub fn pointer(&mut self, phase: Phase, kind: Pointer, id: i32, buttons: u32, samples: &[Sample]) {
        let Some(s) = samples.last().copied() else { return };
        let p = s.at();
        match phase {
            Phase::Down => self.down(kind, id, buttons, &s),
            Phase::Move => self.moved(kind, id, samples),
            Phase::Up => self.up(kind, id, &s),
            Phase::Cancel => {
                self.touches.retain(|t| t.0 != id);
                if self.touches.is_empty() {
                    self.gesture = None;
                }
                if id == self.drag_pointer {
                    self.cancel_drag();
                }
            }
            Phase::Hover => self.hover = Some((p, kind == Pointer::Pen)),
            Phase::Leave => self.hover = None,
        }
        self.redraw = true;
    }

    fn down(&mut self, kind: Pointer, id: i32, buttons: u32, s: &Sample) {
        if kind == Pointer::Touch {
            return self.touch_down(id, s);
        }
        if self.drag.is_some() && self.drag_pointer != id {
            self.cancel_drag();
        }
        self.gesture = None;
        self.touches.clear();
        self.drag_pointer = id;
        if kind == Pointer::Pen {
            if !self.pen_seen {
                self.pen_seen = true;
                self.notify();
            }
            let button = if buttons & ERASER_END != 0 { Some(PenButton::Eraser) } else { (buttons & SECONDARY != 0).then_some(self.settings.pen_button) };
            return match button {
                Some(PenButton::Pick) => self.begin(kind, s, None),
                Some(PenButton::Eraser) => self.begin(kind, s, Some(Tool::Eraser)),
                Some(PenButton::Select) => self.begin(kind, s, Some(Tool::Select)),
                None => self.begin(kind, s, Some(self.tool)),
            };
        }
        if buttons & MIDDLE != 0 {
            self.drag = Some(Drag::Pan { last: s.at() });
            return;
        }
        self.begin(kind, s, (buttons & SECONDARY == 0).then_some(self.tool));
    }

    fn touch_down(&mut self, id: i32, s: &Sample) {
        // Dlaň na displeji: dokud pero kreslí, dotyky nic nedělají.
        if self.drag.is_some() && !self.touches.iter().any(|t| t.0 == self.drag_pointer) {
            return;
        }
        let p = s.at();
        self.touches.retain(|t| t.0 != id);
        self.touches.push((id, p));
        if self.touches.len() == 1 {
            self.gesture = Some(Gesture { count: 1, at: s.time, moved: false, a: p, b: p });
            self.drag_pointer = id;
            if self.pick_mode {
                self.begin(Pointer::Touch, s, None);
            } else if self.settings.finger_draws.unwrap_or(!self.pen_seen) {
                self.begin(Pointer::Touch, s, Some(self.tool));
            } else {
                self.drag = Some(Drag::Pan { last: p });
                self.hold = Some(Hold::Pick(s.time + HOLD_PICK_MS, p));
            }
            return;
        }
        // Druhý prst mění kreslení na gesto; rozkreslený tah prstem se zahodí.
        self.cancel_drag();
        let (a, b) = (self.touches[0].1, self.touches[1].1);
        let old = self.gesture.take();
        self.gesture = Some(Gesture {
            count: self.touches.len().max(old.as_ref().map_or(0, |g| g.count)),
            at: old.as_ref().map_or(s.time, |g| g.at),
            moved: old.is_some_and(|g| g.moved),
            a,
            b,
        });
    }

    fn moved(&mut self, kind: Pointer, id: i32, samples: &[Sample]) {
        let p = samples[samples.len() - 1].at();
        if kind == Pointer::Touch {
            let Some(t) = self.touches.iter_mut().find(|t| t.0 == id) else { return };
            t.1 = p;
            if self.touches.len() >= 2 {
                return self.pinch(samples[samples.len() - 1].time);
            }
            if let Some(g) = &mut self.gesture {
                g.moved |= p.dist(g.a) > 8.0;
                if matches!(self.drag, Some(Drag::Pan { .. })) && !g.moved {
                    return;
                }
            }
        } else {
            self.hover = Some((p, kind == Pointer::Pen));
        }
        if self.drag.is_some() && id == self.drag_pointer {
            self.drag_to(samples);
        }
    }

    fn pinch(&mut self, now: f64) {
        let Some(g) = &mut self.gesture else { return };
        let (a, b) = (self.touches[0].1, self.touches[1].1);
        // Krátké ťuknutí dvěma prsty je krok zpět, proto se plátno hne až po 6 dp.
        if !g.moved && g.a.dist(a).max(g.b.dist(b)) < 6.0 {
            return;
        }
        g.moved = true;
        let mid = |u: Pt, v: Pt| pt((u.x + v.x) / 2.0, (u.y + v.y) / 2.0);
        let angle = |u: Pt, v: Pt| (v.y - u.y).atan2(v.x - u.x);
        let (m0, m1) = (mid(g.a, g.b), mid(a, b));
        let turn = angle(a, b) - angle(g.a, g.b);
        let k = a.dist(b).max(1.0) / g.a.dist(g.b).max(1.0);
        (g.a, g.b) = (a, b);
        self.zoom_by(m0, k, turn.sin().atan2(turn.cos()), pt(m1.x - m0.x, m1.y - m0.y), now);
    }

    fn up(&mut self, kind: Pointer, id: i32, s: &Sample) {
        if kind == Pointer::Touch {
            let before = self.touches.len();
            self.touches.retain(|t| t.0 != id);
            if self.touches.len() == before {
                return;
            }
            if let Some((count, at, moved)) = self.gesture.as_ref().filter(|g| g.count >= 2).map(|g| (g.count, g.at, g.moved)) {
                if self.touches.is_empty() {
                    self.gesture = None;
                    if !moved && s.time - at < 350.0 {
                        match count {
                            2 => self.travel(true),
                            3 => self.travel(false),
                            _ => {}
                        }
                    }
                    // Malé natočení při zoomu se srovná na vodorovno.
                    let a = self.view.angle.sin().atan2(self.view.angle.cos());
                    if moved && a != 0.0 && a.abs() < 0.07 {
                        self.view.angle = a;
                        self.reset_angle(s.time);
                    }
                } else if self.touches.len() >= 2 {
                    if let Some(g) = &mut self.gesture {
                        (g.a, g.b) = (self.touches[0].1, self.touches[1].1);
                    }
                }
                return;
            }
            self.gesture = None;
        }
        if self.drag.is_some() && id == self.drag_pointer {
            self.end(s);
        }
    }

    // ---------- Tažení ----------
    /// Začátek tažení; `tool` `None` = kapátko.
    fn begin(&mut self, kind: Pointer, s: &Sample, tool: Option<Tool>) {
        self.hold = None;
        let p = s.at();
        let w = self.to_world(p);
        let Some(tool) = tool.filter(|_| !self.pick_mode) else {
            self.drag = Some(Drag::Pick);
            return self.pick_at(p);
        };
        if let Some(d) = self.grab_guide(p) {
            self.drag = Some(d);
            return;
        }
        let brush = match (tool, self.settings.eraser) {
            (Tool::Select, _) => return self.begin_select(p, w),
            (Tool::Nudge, _) => {
                self.drag = Some(Drag::Edit { mode: EditMode::Nudge, last: w, saved: false });
                return;
            }
            (Tool::Eraser, mode @ (EraserMode::Slice | EraserMode::Stroke)) => {
                let mode = if mode == EraserMode::Slice { EditMode::Slice } else { EditMode::Stroke };
                self.drag = Some(Drag::Edit { mode, last: w, saved: false });
                return self.edit_at(w, w);
            }
            (t, _) => t.brush().expect("výběr a postrčení jsou vyřešené výš"),
        };
        let l = &self.doc.layers[self.layer_index(&self.layer).expect("aktuální vrstva existuje")];
        if l.locked || !l.visible {
            self.notices.push(if l.locked { Notice::LayerLocked } else { Notice::LayerHidden });
            self.drag = None;
            return self.notify();
        }
        let set = self.settings.tools[&tool];
        let pen = kind == Pointer::Pen;
        let real = pen && measured(s.pressure);
        let pressure = if real { pressure_curve(s.pressure, self.settings.curve) } else if brush == Brush::Ink { 0.3 } else { 0.55 };
        self.drag = Some(Drag::Stroke(Box::new(StrokeDrag {
            brush, smooth: set.smooth, raw: vec![w.x, w.y, pressure, if pen { tilt_amount(s.tilt) } else { 0.0 }],
            last: w, last_at: s.time, last_screen: p, pressure, real, pen, origin: w, angle: None,
            snap: self.doc.guide.snap && self.doc.guide.kind != GuideKind::None && !matches!(brush, Brush::Fill | Brush::Eraser),
            shaped: false, id: new_id(), layer: self.layer.clone(), color: self.color, size: self.world_size(tool), opacity: set.opacity, time: now_ms(),
        })));
    }

    fn grab_guide(&mut self, p: Pt) -> Option<Drag> {
        let near = |w: Pt| self.to_screen(w).dist(p) < 20.0;
        if let Some(i) = self.doc.guide.vps.iter().position(|v| near(*v)) {
            self.remember();
            return Some(Drag::Vanishing(i));
        }
        let s = &self.doc.symmetry;
        (s.kind != SymmetryKind::None && near(pt(s.x, s.y))).then_some(Drag::Axis)
    }

    fn begin_select(&mut self, p: Pt, w: Pt) {
        if let (Some((c, turn)), Some(b)) = (self.handles(), self.selection_box()) {
            let near = |q: &Pt| q.dist(p) < HANDLE;
            let drag = if near(&turn) {
                Some(Drag::Rotate { center: b.center(), from: w })
            } else if let Some(i) = c.iter().position(near) {
                Some(Drag::Scale { center: b.corners()[(i + 2) % 4], from: w })
            } else {
                b.contains(w).then_some(Drag::Move { from: w })
            };
            if drag.is_some() {
                self.drag = drag;
                self.live = Live { strokes: vec![], lifted: self.selection.clone(), lift: IDENTITY };
                return;
            }
        }
        self.drag = Some(Drag::Lasso(vec![w]));
    }

    fn pick_at(&mut self, p: Pt) {
        self.picking = Some((p, self.renderer.pick(p.x, p.y)));
        self.notify();
    }

    fn drag_to(&mut self, samples: &[Sample]) {
        let s = samples[samples.len() - 1];
        let p = s.at();
        let w = self.to_world(p);
        let Some(mut drag) = self.drag.take() else { return };
        match &mut drag {
            Drag::Pan { last } => {
                self.hold = None;
                let shift = pt(p.x - last.x, p.y - last.y);
                *last = p;
                self.zoom_by(p, 1.0, 0.0, shift, s.time);
            }
            Drag::Pick => self.pick_at(p),
            Drag::Stroke(d) => samples.iter().for_each(|s| self.add_point(d, s)),
            Drag::Edit { last, .. } => {
                let from = std::mem::replace(last, w);
                self.drag = Some(drag);
                self.edit_at(from, w);
                return;
            }
            Drag::Lasso(poly) => poly.extend(samples.iter().map(|s| self.to_world(s.at()))),
            Drag::Move { from } => self.live.lift = [1.0, 0.0, 0.0, 1.0, w.x - from.x, w.y - from.y],
            Drag::Scale { center, from } => {
                let d = from.dist(*center);
                let k = w.dist(*center) / if d == 0.0 { 1.0 } else { d };
                self.live.lift = around(*center, k.max(0.02), 0.0);
            }
            Drag::Rotate { center, from } => {
                let mut a = (w.y - center.y).atan2(w.x - center.x) - (from.y - center.y).atan2(from.x - center.x);
                let step = std::f64::consts::PI / 12.0;
                let r = js_round(a / step) * step;
                if (a - r).abs() < 0.03 {
                    a = r;
                }
                self.live.lift = around(*center, 1.0, a);
            }
            Drag::Vanishing(i) => {
                if let Some(v) = self.doc.guide.vps.get_mut(*i) {
                    *v = w;
                }
            }
            Drag::Axis => (self.doc.symmetry.x, self.doc.symmetry.y) = (w.x, w.y),
        }
        self.drag = Some(drag);
    }

    fn add_point(&mut self, d: &mut StrokeDrag, s: &Sample) {
        let screen = s.at();
        let dist = screen.dist(d.last_screen);
        if d.shaped || dist < 0.4 {
            return;
        }
        let mut target = self.to_world(screen);
        if d.snap {
            if d.angle.is_none() && screen.dist(self.to_screen(d.origin)) > 10.0 {
                let dir = (target.y - d.origin.y).atan2(target.x - d.origin.x);
                d.angle = pick_angle(&guide_angles(self.doc.guide.kind, &self.doc.guide.vps, d.origin), dir);
                d.raw.truncate(STRIDE);
                d.last = d.origin;
            }
            if let Some(a) = d.angle {
                target = project_on(d.origin, a, target);
            }
        }
        let dt = (s.time - d.last_at).max(1.0);
        // Některá pera pošlou první bod bez tlaku, skutečný tlak přijde až s pohybem.
        d.real |= d.pen && measured(s.pressure);
        let wanted = if d.real { pressure_curve(s.pressure, self.settings.curve) } else { velocity_pressure(dist / dt) };
        d.pressure += (wanted - d.pressure) * if d.real { 0.6 } else { 0.18 };
        let q = stabilize(d.last, target, d.smooth);
        d.raw.extend_from_slice(&[q.x, q.y, d.pressure, if d.pen { tilt_amount(s.tilt) } else { 0.0 }]);
        d.last = q;
        d.last_at = s.time;
        d.last_screen = screen;
        if self.settings.hold_shapes && !matches!(d.brush, Brush::Eraser | Brush::Fill) && d.angle.is_none() {
            self.hold = Some(Hold::Shape(s.time + HOLD_SHAPE_MS));
        }
    }

    /// Podržení pera na konci tahu: z kostrbaté čáry udělá rovnou čáru, elipsu, trojúhelník nebo obdélník.
    fn snap_shape(&mut self) {
        let m = invert(&self.matrix());
        let Some(Drag::Stroke(d)) = &mut self.drag else { return };
        if d.shaped {
            return;
        }
        let end = apply(&m, d.last_screen.x, d.last_screen.y);
        let mut all = d.raw.clone();
        all.extend_from_slice(&[end.x, end.y, d.pressure, 0.0]);
        let length = d.last.dist(pt(d.raw[0], d.raw[1])) * self.view.zoom;
        let Some((kind, points)) = recognize_shape(&all) else { return };
        if kind == ShapeKind::Line && length < 24.0 {
            return;
        }
        d.raw = points;
        d.shaped = true;
        self.notices.push(Notice::ShapeSnapped);
        self.notify();
    }

    /// Řez, mazání celých tahů a postrčení upravují dokument rovnou při pohybu, jako jeden krok historie.
    fn edit_at(&mut self, from: Pt, to: Pt) {
        let Some(Drag::Edit { mode, saved, .. }) = self.drag else { return };
        let r = self.world_size(if mode == EditMode::Nudge { Tool::Nudge } else { Tool::Eraser }) / 2.0;
        let allowed: HashSet<Arc<str>> = self.doc.layers.iter()
            .filter(|l| l.visible && !l.locked && (mode == EditMode::Stroke || l.id == self.layer)).map(|l| l.id.clone()).collect();
        let steps = if mode == EditMode::Nudge { 1 } else { (to.dist(from) / r.max(1e-6)).ceil().clamp(1.0, 32.0) as usize };
        let mut items: Option<Vec<Arc<Item>>> = None;
        for s in 1..=steps {
            let t = s as f64 / steps as f64;
            let (x, y) = (from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
            let reach = Rect::new(x - r, y - r, x + r, y + r);
            let current: &[Arc<Item>] = items.as_deref().unwrap_or(&self.doc.items);
            let mut hit = false;
            let mut next = Vec::with_capacity(current.len());
            for it in current {
                let Some(k) = it.stroke().filter(|_| allowed.contains(&it.layer) && it.bounds().overlaps(&reach)) else {
                    next.push(it.clone());
                    continue;
                };
                match mode {
                    EditMode::Nudge => match nudge(&k.points, from.x, from.y, r, to.x - from.x, to.y - from.y) {
                        Some(p) => {
                            hit = true;
                            next.push(Arc::new(it.with_points(p)));
                        }
                        None => next.push(it.clone()),
                    },
                    EditMode::Stroke => {
                        if k.brush != Brush::Eraser && hits_stroke(&k.points, x, y, r + k.size / 2.0) { hit = true } else { next.push(it.clone()) }
                    }
                    EditMode::Slice => {
                        let parts = if matches!(k.brush, Brush::Fill | Brush::Eraser) { None } else { slice(&k.points, x, y, r) };
                        match parts {
                            Some(parts) => {
                                hit = true;
                                next.extend(parts.into_iter().map(|p| {
                                    let c = it.with_points(p);
                                    Arc::new(Item::new(new_id(), c.layer, c.opacity, c.time, c.kind))
                                }));
                            }
                            None => next.push(it.clone()),
                        }
                    }
                }
            }
            if hit {
                items = Some(next);
            }
        }
        if let Some(items) = items {
            if !saved {
                self.remember();
                if let Some(Drag::Edit { saved, .. }) = &mut self.drag {
                    *saved = true;
                }
            }
            self.doc.items = Arc::new(items);
        }
    }

    fn end(&mut self, s: &Sample) {
        self.hold = None;
        self.drag_pointer = -1;
        match self.drag.take() {
            Some(Drag::Stroke(d)) => {
                let end = self.to_world(s.at());
                return self.commit(*d, end);
            }
            Some(Drag::Pick) => {
                if let Some((_, c)) = self.picking.take() {
                    self.color = c;
                }
                self.pick_mode = false;
            }
            Some(Drag::Edit { saved: true, .. } | Drag::Vanishing(_) | Drag::Axis) => return self.changed(),
            Some(Drag::Lasso(poly)) => self.finish_lasso(&poly),
            Some(Drag::Move { .. } | Drag::Scale { .. } | Drag::Rotate { .. }) => {
                let m = std::mem::take(&mut self.live).lift;
                if m != IDENTITY {
                    return self.update_selected(|i| Some(i.transformed(&m)));
                }
            }
            _ => {}
        }
        self.notify();
    }

    fn commit(&mut self, d: StrokeDrag, end: Pt) {
        let mut p = d.raw.clone();
        if !d.shaped {
            let last = d.angle.map_or(end, |a| project_on(d.origin, a, end));
            // Vyhlazení je pozadu za perem: konec tahu se dotáhne, kam pero opravdu došlo.
            if p.len() > STRIDE && last.dist(d.last) * self.view.zoom > 1.0 {
                p.extend_from_slice(&[last.x, last.y, d.pressure, 0.0]);
            }
            // Štětec bez tlaku: konec tahu se zúží do špičky.
            if d.brush == Brush::Ink && !d.real {
                let n = p.len() / STRIDE;
                let tail = (n / 3).min(10);
                for i in n - tail..n {
                    p[i * 4 + 2] *= (n - 1 - i) as f64 / tail as f64;
                }
            }
            p = simplify(&p, 0.12 / self.view.zoom);
        }
        if d.brush == Brush::Fill && p.len() < STRIDE * 3 {
            self.redraw = true;
            return;
        }
        let it = d.item(p);
        let copies: Vec<Arc<Item>> = symmetry_copies(&self.doc.symmetry).iter().map(|m| {
            let c = it.transformed(m);
            Arc::new(Item::new(new_id(), c.layer, c.opacity, c.time, c.kind))
        }).collect();
        self.edit_items(self.doc.items.iter().cloned().chain([Arc::new(it)]).chain(copies).collect());
    }

    fn finish_lasso(&mut self, poly: &[Pt]) {
        let length: f64 = poly.windows(2).map(|w| w[0].dist(w[1])).sum();
        let ids: HashSet<Arc<str>> = if length * self.view.zoom < 12.0 {
            self.hit_test(poly[0], 10.0 / self.view.zoom).into_iter().collect()
        } else {
            let inside = |it: &Item| {
                let pts: Vec<Pt> = match &it.kind {
                    Kind::Stroke(s) if s.brush == Brush::Eraser => return false,
                    Kind::Stroke(s) => corners(&s.points),
                    Kind::Picture { w, h, m, .. } => {
                        let b = Rect::new(0.0, 0.0, *w, *h);
                        b.corners().into_iter().chain([b.center()]).map(|c| apply(m, c.x, c.y)).collect()
                    }
                };
                pts.iter().filter(|q| in_polygon(q.x, q.y, poly)).count() as f64 >= pts.len() as f64 * 0.6
            };
            self.editable().filter(|i| inside(i)).map(|i| i.id.clone()).collect()
        };
        self.selection = Arc::new(ids);
    }

    fn cancel_drag(&mut self) {
        self.hold = None;
        self.drag_pointer = -1;
        self.live = Live::default();
        self.picking = None;
        if let Some(Drag::Edit { saved: true, .. } | Drag::Vanishing(_) | Drag::Axis) = self.drag.take() {
            self.changed();
        }
        self.redraw = true;
    }

    // ---------- Vrstva nad kresbou ----------
    /// Vodítka, výběr a kurzor jako seznam tvarů v dp pro Kotlin: `[druh, r, g, b, a, šířka, čárkovaně, data…]`.
    /// Druhy: 1 = úsečky (počet, x0 y0 x1 y1 …), 2 = lomená čára (počet bodů, uzavřená, x y …), 3 = kruh (x, y, r, vyplněný).
    pub fn overlay(&self) -> Vec<f32> {
        let mut o = Shapes(vec![]);
        let dark = contrast(self.doc.bg, [255; 3]) > 4.5;
        let ink = if dark { 1.0 } else { 0.0 };
        let line = |a: f32| [ink, ink, ink, a];
        let accent = if dark { [0x6c as f32 / 255.0, 0xc9 as f32 / 255.0, 0x9c as f32 / 255.0, 1.0] } else { [0x1f as f32 / 255.0, 0x6b as f32 / 255.0, 0x4a as f32 / 255.0, 1.0] };
        self.guide_lines(&mut o, line(0.13), line(0.45));

        let sym = &self.doc.symmetry;
        if sym.kind != SymmetryKind::None {
            let (c, far) = (self.to_screen(pt(sym.x, sym.y)), self.w + self.h);
            use std::f64::consts::{FRAC_PI_2, PI};
            let axes: Vec<f64> = match sym.kind {
                SymmetryKind::Radial => (0..sym.n).map(|i| i as f64 * 2.0 * PI / sym.n as f64 - FRAC_PI_2).collect(),
                SymmetryKind::Vertical => vec![FRAC_PI_2, -FRAC_PI_2],
                _ => vec![0.0, PI],
            };
            let rays: Vec<(Pt, Pt)> = axes.iter().map(|a| {
                let q = self.to_screen(pt(sym.x + a.cos(), sym.y + a.sin()));
                let u = (q.y - c.y).atan2(q.x - c.x);
                (c, pt(c.x + u.cos() * far, c.y + u.sin() * far))
            }).collect();
            o.lines([accent[0], accent[1], accent[2], 0.55], 1.0, &rays);
            o.knob(c, accent);
        }
        self.doc.guide.vps.iter().for_each(|v| o.knob(self.to_screen(*v), accent));

        if let Some(Drag::Lasso(poly)) = &self.drag {
            let pts: Vec<Pt> = poly.iter().map(|w| self.to_screen(*w)).collect();
            o.path(accent, 1.5, true, false, &pts);
        }
        if self.tool == Tool::Select {
            if let Some((c, turn)) = self.handles() {
                o.path(accent, 1.5, false, true, &c);
                c.iter().chain([&turn]).for_each(|q| o.knob(*q, accent));
            }
        }
        if let Some((p, c)) = self.picking {
            let at = pt(p.x, p.y - 46.0);
            o.circle([c[0] as f32 / 255.0, c[1] as f32 / 255.0, c[2] as f32 / 255.0, 1.0], 12.0, at, 26.0, false);
            o.circle([1.0; 4], 1.5, at, 33.0, false);
            o.circle([0.0, 0.0, 0.0, 1.0], 1.5, at, 19.0, false);
        } else if let Some((p, pen)) = self.hover {
            if !self.pick_mode && !matches!(self.tool, Tool::Select | Tool::Fill) && !(pen && self.drag.is_some()) {
                let r = (self.world_size(self.tool) / 2.0 * self.view.zoom).max(1.5);
                o.circle([1.0, 1.0, 1.0, 0.9], 1.0, p, r + 1.0, false);
                o.circle([0.0, 0.0, 0.0, 0.7], 1.0, p, r, false);
            }
        }
        o.0
    }

    fn guide_lines(&self, o: &mut Shapes, thin: [f32; 4], horizon: [f32; 4]) {
        let g = &self.doc.guide;
        let far = (self.w + self.h) * 1.5;
        let mut lines: Vec<(Pt, Pt)> = vec![];
        match g.kind {
            GuideKind::None => return,
            GuideKind::Grid | GuideKind::Iso => {
                let mut step = g.step;
                while step * self.view.zoom < 14.0 {
                    step *= 4.0;
                }
                let b = self.visible_box();
                let (c, r) = (b.center(), b.w().hypot(b.h()) / 2.0);
                for a in guide_angles(g.kind, &[], pt(0.0, 0.0)) {
                    // Rovnoběžky směru a, vzdálené o `step` od sebe a přichycené k počátku plátna.
                    let (ux, uy) = (a.cos(), a.sin());
                    let mid = -c.x * uy + c.y * ux;
                    for i in ((mid - r) / step).floor() as i64..=((mid + r) / step).ceil() as i64 {
                        let off = i as f64 * step - mid;
                        let p = pt(c.x - uy * off, c.y + ux * off);
                        lines.push((self.to_screen(pt(p.x - ux * r, p.y - uy * r)), self.to_screen(pt(p.x + ux * r, p.y + uy * r))));
                    }
                }
            }
            _ => {
                for v in &g.vps {
                    let q = self.to_screen(*v);
                    for i in 0..48 {
                        let a = i as f64 / 48.0 * 2.0 * std::f64::consts::PI + self.view.angle;
                        let (c, s) = (a.cos(), a.sin());
                        lines.push((pt(q.x + c * 14.0, q.y + s * 14.0), pt(q.x + c * far, q.y + s * far)));
                    }
                }
            }
        }
        o.lines(thin, 1.0, &lines);
        if let (GuideKind::Persp1 | GuideKind::Persp2 | GuideKind::Persp3, Some(first)) = (g.kind, g.vps.first()) {
            let a = self.to_screen(*first);
            let b = self.to_screen(g.vps.get(1).copied().unwrap_or(pt(first.x + 1.0, first.y)));
            let u = (b.y - a.y).atan2(b.x - a.x);
            let d = pt(u.cos() * far, u.sin() * far);
            o.lines(horizon, 1.0, &[(pt(a.x - d.x, a.y - d.y), pt(a.x + d.x, a.y + d.y))]);
        }
    }

    // ---------- Stav pro rozhraní ----------
    /// Vše, co rozhraní ukazuje, kromě samotných tahů. Vyzvednutím se smažou oznámení.
    pub fn state(&mut self) -> String {
        let counts = |id: &Arc<str>| self.doc.items.iter().filter(|i| i.layer == *id).count();
        let layers: Vec<serde_json::Value> = self.doc.layers.iter().map(|l| {
            let mut v = serde_json::to_value(l).unwrap_or_default();
            v["count"] = counts(&l.id).into();
            v
        }).collect();
        let hex = crate::color::to_hex;
        serde_json::json!({
            "version": self.version, "docVersion": self.doc_version, "id": &*self.doc.id, "title": self.doc.title, "updated": self.doc.updated,
            "empty": self.doc.items.is_empty(), "tool": self.tool, "color": hex(self.color), "layer": &*self.layer, "layers": layers,
            "bg": hex(self.doc.bg), "palette": self.doc.palette.iter().map(|c| hex(*c)).collect::<Vec<_>>(),
            "guide": { "kind": self.doc.guide.kind, "snap": self.doc.guide.snap, "step": self.doc.guide.step, "points": self.doc.guide.vps.len() },
            "symmetry": { "kind": self.doc.symmetry.kind, "n": self.doc.symmetry.n },
            "settings": self.settings, "selected": self.selection.len(), "canUndo": self.can_undo(), "canRedo": self.can_redo(),
            "penSeen": self.pen_seen, "pickMode": self.pick_mode, "flip": self.view.flip, "turned": self.view.angle.sin().abs() > 0.001 || self.view.angle.cos() < 0.0,
            "notices": std::mem::take(&mut self.notices),
        })
        .to_string()
    }
}

/// Pera bez měření tlaku hlásí pořád 0 nebo 1.
fn measured(pressure: f64) -> bool {
    pressure > 0.0 && pressure < 1.0
}
fn corners(p: &[f64]) -> Vec<Pt> {
    p.chunks_exact(STRIDE).map(|q| pt(q[0], q[1])).collect()
}

struct Shapes(Vec<f32>);
impl Shapes {
    fn head(&mut self, kind: f32, c: [f32; 4], width: f32, dashed: bool) {
        self.0.extend_from_slice(&[kind, c[0], c[1], c[2], c[3], width, if dashed { 1.0 } else { 0.0 }]);
    }
    fn lines(&mut self, c: [f32; 4], width: f32, lines: &[(Pt, Pt)]) {
        self.head(1.0, c, width, false);
        self.0.push(lines.len() as f32);
        lines.iter().for_each(|(a, b)| self.0.extend_from_slice(&[a.x as f32, a.y as f32, b.x as f32, b.y as f32]));
    }
    fn path(&mut self, c: [f32; 4], width: f32, dashed: bool, closed: bool, pts: &[Pt]) {
        self.head(2.0, c, width, dashed);
        self.0.extend_from_slice(&[pts.len() as f32, if closed { 1.0 } else { 0.0 }]);
        pts.iter().for_each(|p| self.0.extend_from_slice(&[p.x as f32, p.y as f32]));
    }
    fn circle(&mut self, c: [f32; 4], width: f32, p: Pt, r: f64, filled: bool) {
        self.head(3.0, c, width, false);
        self.0.extend_from_slice(&[p.x as f32, p.y as f32, r as f32, if filled { 1.0 } else { 0.0 }]);
    }
    fn knob(&mut self, p: Pt, color: [f32; 4]) {
        self.circle([1.0; 4], 0.0, p, 7.0, true);
        self.circle(color, 2.0, p, 7.0, false);
    }
}
