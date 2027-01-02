//! Plátno na obrazovce: každá vrstva má hotový obraz a překresluje se jen to, co se změnilo.

use crate::brush::{draw_item, prepare, Target};
use crate::color::Rgb;
use crate::doc::{Blend, Doc, Item, Items, Layer};
use crate::geometry::*;
use std::collections::HashSet;
use std::ops::Range;
use std::sync::Arc;
use std::time::Instant;
use tiny_skia::{BlendMode, PixmapMut, PixmapPaint, PixmapRef, Transform};

/// Co se na obrazovce mění, ale v dokumentu to ještě není.
#[derive(Clone, Debug)]
pub struct Live {
    /// Právě kreslené tahy (i kopie ze symetrie).
    pub strokes: Vec<Arc<Item>>,
    /// Vybrané prvky během přesouvání: z vrstvy zmizí a kreslí se zvlášť s maticí.
    pub lifted: Arc<HashSet<Arc<str>>>,
    pub lift: Mat,
}
impl Default for Live {
    fn default() -> Self {
        Live { strokes: vec![], lifted: Arc::default(), lift: IDENTITY }
    }
}

/// Obdélník v celých bodech obrazovky.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Area {
    pub x0: usize,
    pub y0: usize,
    pub x1: usize,
    pub y1: usize,
}
impl Area {
    pub fn w(&self) -> usize {
        self.x1 - self.x0
    }
    pub fn h(&self) -> usize {
        self.y1 - self.y0
    }
}

/// Víc bodů obrazovky by na tabletu s dvanácti vrstvami zabralo stovky MB.
const MAX_PIXELS: f64 = 4_200_000.0;
/// Menší plochu se nevyplatí dělit mezi vlákna.
const PARALLEL_PIXELS: usize = 120_000;

struct Cache {
    layer: Arc<str>,
    buf: Vec<u8>,
    items: Vec<Arc<Item>>,
}

pub struct Renderer {
    pub w: usize,
    pub h: usize,
    /// Kolik bodů obrazu je na jednu jednotku rozhraní (dp).
    pub ratio: f64,
    /// Hotový obraz, neprůhledný.
    pub frame: Vec<u8>,
    /// Pohled, pro který je obraz nakreslený.
    pub shown: Option<Mat>,
    /// Jak dlouho trvalo poslední plné překreslení (ms).
    pub cost: f64,
    caches: Vec<Cache>,
    items: Option<(Items, Arc<HashSet<Arc<str>>>)>,
    look: (Rgb, Vec<Layer>),
    strokes: Vec<Arc<Item>>,
    lifted_at: Rect,
    lift: Mat,
}

impl Renderer {
    pub fn new() -> Self {
        Renderer {
            w: 0, h: 0, ratio: 1.0, frame: vec![], shown: None, cost: 0.0, caches: vec![], items: None,
            look: ([0; 3], vec![]), strokes: vec![], lifted_at: EMPTY, lift: IDENTITY,
        }
    }

    /// Velikost v dp a hustota displeje. Vrací, jestli se velikost obrazu změnila.
    pub fn resize(&mut self, w: f64, h: f64, density: f64) -> bool {
        self.ratio = density.min((MAX_PIXELS / (w * h).max(1.0)).sqrt());
        let size = |v: f64| (v * self.ratio).round().max(1.0) as usize;
        let (pw, ph) = (size(w), size(h));
        if (self.w, self.h) == (pw, ph) {
            return false;
        }
        (self.w, self.h) = (pw, ph);
        self.frame = vec![255; pw * ph * 4];
        self.forget();
        true
    }
    /// Zahodí hotové obrazy vrstev (jiná kresba, jiná velikost, málo paměti).
    pub fn forget(&mut self) {
        self.caches.clear();
        self.items = None;
        self.shown = None;
    }

    pub fn matrix(&self, view: &Mat) -> Mat {
        mul(&[self.ratio, 0.0, 0.0, self.ratio, 0.0, 0.0], view)
    }
    fn area(&self, r: &Rect) -> Option<Area> {
        if r.is_empty() {
            return None;
        }
        let clip = |v: f64, max: usize| v.clamp(0.0, max as f64) as usize;
        let a = Area {
            x0: clip(r.x0.floor() - 1.0, self.w), y0: clip(r.y0.floor() - 1.0, self.h),
            x1: clip(r.x1.ceil() + 1.0, self.w), y1: clip(r.y1.ceil() + 1.0, self.h),
        };
        (a.x0 < a.x1 && a.y0 < a.y1).then_some(a)
    }

    /// Dokreslí změny a vrátí, která část obrazu je jiná než minule.
    pub fn paint(&mut self, doc: &Doc, view: &Mat, live: &Live) -> Option<Area> {
        let m = self.matrix(view);
        let same = self.shown.is_some_and(|s| s.iter().zip(&m).all(|(a, b)| (a - b).abs() < 1e-9));
        let mut dirty = if same && self.look.0 == doc.bg && self.look.1 == doc.layers {
            EMPTY
        } else {
            self.look = (doc.bg, doc.layers.clone());
            Rect::new(0.0, 0.0, self.w as f64, self.h as f64)
        };
        let known = self.items.as_ref().is_some_and(|(i, l)| Arc::ptr_eq(i, &doc.items) && (Arc::ptr_eq(l, &live.lifted) || *l == live.lifted));
        if !same || !known || !dirty.is_empty() {
            dirty = dirty.unite(&self.refresh(doc, &m, &live.lifted, same));
            self.items = Some((doc.items.clone(), live.lifted.clone()));
        }

        // Přesouvaný výběr: kde byl a kde je.
        let lifted_at = if live.lifted.is_empty() {
            EMPTY
        } else {
            let b = doc.items.iter().filter(|i| live.lifted.contains(&i.id)).fold(EMPTY, |b, i| b.unite(&i.paint_box()));
            b.transform(&mul(&m, &live.lift))
        };
        if lifted_at != self.lifted_at || live.lift != self.lift {
            dirty = dirty.unite(&self.lifted_at).unite(&lifted_at);
            self.lifted_at = lifted_at;
            self.lift = live.lift;
        }

        // Rozkreslené tahy: stačí konec, který od minula přibyl.
        let strokes = std::mem::take(&mut self.strokes);
        for i in 0..strokes.len().max(live.strokes.len()) {
            dirty = dirty.unite(&changed_part(strokes.get(i), live.strokes.get(i)).transform(&m));
        }
        self.strokes = live.strokes.clone();

        let area = self.area(&dirty);
        if let Some(a) = area {
            self.compose(doc, &m, live, a);
        }
        self.shown = Some(m);
        area
    }

    /// Překreslí vrstvy, kde se něco změnilo, a jen v místě změny. Přidaný tah se jen dokreslí navrch.
    fn refresh(&mut self, doc: &Doc, m: &Mat, lifted: &HashSet<Arc<str>>, same_view: bool) -> Rect {
        let started = Instant::now();
        let mut dirty = EMPTY;
        let mut full = false;
        let mut old = std::mem::take(&mut self.caches);
        for layer in &doc.layers {
            let items: Vec<Arc<Item>> = doc.items.iter().filter(|i| i.layer == layer.id && !lifted.contains(&i.id)).cloned().collect();
            let cache = old.iter().position(|c| c.layer == layer.id).map(|i| old.swap_remove(i));
            if items.is_empty() && cache.is_none() {
                continue;
            }
            if !layer.visible {
                // Skrytá vrstva se dopočítá, až bude vidět; zatím jen drží paměť, kterou potřebují ostatní.
                continue;
            }
            let fresh = cache.is_none();
            let mut c = cache.unwrap_or_else(|| Cache { layer: layer.id.clone(), buf: vec![0; self.w * self.h * 4], items: vec![] });
            let head = c.items.iter().zip(&items).take_while(|(a, b)| Arc::ptr_eq(a, b)).count();
            let tail = c.items[head..].iter().rev().zip(items[head..].iter().rev()).take_while(|(a, b)| Arc::ptr_eq(a, b)).count();
            let (gone, new) = (&c.items[head..c.items.len() - tail], &items[head..items.len() - tail]);
            if !same_view || fresh {
                full = true;
                redraw(&mut c.buf, self.w, Area { x0: 0, y0: 0, x1: self.w, y1: self.h }, &items, m, fresh);
                dirty = Rect::new(0.0, 0.0, self.w as f64, self.h as f64);
            } else if !gone.is_empty() || !new.is_empty() {
                let b = gone.iter().chain(new).fold(EMPTY, |b, i| b.unite(&i.paint_box())).transform(m);
                dirty = dirty.unite(&b);
                if let Some(a) = self.area(&b) {
                    if gone.is_empty() && tail == 0 {
                        append(&mut c.buf, self.w, a, new, m);
                    } else {
                        redraw(&mut c.buf, self.w, a, &items, m, false);
                    }
                }
            }
            c.items = items;
            if !c.items.is_empty() {
                self.caches.push(c);
            }
        }
        if full {
            self.cost = started.elapsed().as_secs_f64() * 1000.0;
        }
        dirty
    }

    /// Složí papír, vrstvy a rozkreslené tahy do výsledného obrazu.
    fn compose(&mut self, doc: &Doc, m: &Mat, live: &Live, a: Area) {
        let (w, caches) = (self.w, &self.caches);
        let lift = mul(m, &live.lift);
        bands(&mut self.frame, w, a, |rows, y, n| {
            let size = a.w() * n * 4;
            let mut out = Vec::with_capacity(size);
            let paper = [doc.bg[0], doc.bg[1], doc.bg[2], 255];
            (0..a.w() * n).for_each(|_| out.extend_from_slice(&paper));
            let mut tmp: Vec<u8> = vec![];
            for layer in doc.layers.iter().filter(|l| l.visible) {
                let cache = caches.iter().find(|c| c.layer == layer.id);
                let moved: Vec<&Arc<Item>> = if live.lifted.is_empty() {
                    vec![]
                } else {
                    doc.items.iter().filter(|i| i.layer == layer.id && live.lifted.contains(&i.id)).collect()
                };
                let strokes: Vec<&Arc<Item>> = live.strokes.iter().filter(|s| s.layer == layer.id).collect();
                if cache.is_none() && moved.is_empty() && strokes.is_empty() {
                    continue;
                }
                tmp.clear();
                match cache {
                    Some(c) => (y..y + n).for_each(|r| tmp.extend_from_slice(&c.buf[(r * w + a.x0) * 4..(r * w + a.x1) * 4])),
                    None => tmp.resize(size, 0),
                }
                let mut t = Target { data: &mut tmp, w: a.w(), h: n, ox: a.x0, oy: y };
                moved.iter().for_each(|i| draw_item(&mut t, i, &lift));
                strokes.iter().for_each(|i| draw_item(&mut t, i, m));
                blend(&mut out, &tmp, a.w(), n, layer.opacity, layer.blend);
            }
            for (r, src) in out.chunks_exact(a.w() * 4).enumerate() {
                rows[(r * w + a.x0) * 4..(r * w + a.x1) * 4].copy_from_slice(src);
            }
        });
    }

    /// Barva pod bodem obrazovky v dp (kapátko).
    pub fn pick(&self, x: f64, y: f64) -> Rgb {
        if self.frame.is_empty() {
            return [255; 3];
        }
        let at = |v: f64, max: usize| (v * self.ratio).round().clamp(0.0, (max - 1) as f64) as usize;
        let i = (at(y, self.h) * self.w + at(x, self.w)) * 4;
        [self.frame[i], self.frame[i + 1], self.frame[i + 2]]
    }
}
impl Default for Renderer {
    fn default() -> Self {
        Self::new()
    }
}

/// Část rozkresleného tahu, která se od minulého snímku změnila (v jednotkách plátna).
fn changed_part(old: Option<&Arc<Item>>, new: Option<&Arc<Item>>) -> Rect {
    let whole = |i: &Arc<Item>| i.paint_box().pad(i.stroke().map_or(0.0, |s| s.size * 0.2));
    let (Some(a), Some(b)) = (old, new) else { return old.or(new).map_or(EMPTY, whole) };
    if Arc::ptr_eq(a, b) {
        return EMPTY;
    }
    let (Some(p), Some(q)) = (a.stroke(), b.stroke()) else { return whole(a).unite(&whole(b)) };
    if a.id != b.id || q.brush == crate::doc::Brush::Fill {
        return whole(a).unite(&whole(b));
    }
    let same = p.points.chunks_exact(STRIDE).zip(q.points.chunks_exact(STRIDE)).take_while(|(x, y)| x == y).count();
    // Hladká křivka závisí na dvou sousedech na každé straně.
    let from = same.saturating_sub(3) * STRIDE;
    let part = |s: &crate::doc::Stroke| {
        let rest = &s.points[from.min(s.points.len() - STRIDE)..];
        let b = points_box(rest, 0.0);
        b.pad(s.size / 2.0 * s.brush.spread() + 0.5 + b.w().max(b.h()) * 0.15)
    };
    part(p).unite(&part(q))
}

/// Připraví body rozkresleného tahu tak, aby se jeho začátek už neměnil.
pub fn live_item(it: Item) -> Arc<Item> {
    if let Some(s) = it.stroke() {
        let _ = it.prepared.set(prepare(s, true));
    }
    Arc::new(it)
}

// ---------- Pásy a vlákna ----------
/// Rozdělí řádky plochy mezi vlákna. `f` dostane celé řádky obrazu, číslo prvního a jejich počet.
pub fn bands(buf: &mut [u8], w: usize, a: Area, f: impl Fn(&mut [u8], usize, usize) + Sync) {
    let rows = &mut buf[a.y0 * w * 4..a.y1 * w * 4];
    let cpus = if a.w() * a.h() < PARALLEL_PIXELS { 1 } else { std::thread::available_parallelism().map_or(4, |n| n.get().min(8)) };
    let each = a.h().div_ceil(cpus);
    if each == a.h() {
        return f(rows, a.y0, a.h());
    }
    std::thread::scope(|s| {
        for (i, part) in rows.chunks_mut(each * w * 4).enumerate() {
            let f = &f;
            s.spawn(move || f(part, a.y0 + i * each, part.len() / (w * 4)));
        }
    });
}
/// Jako `bands`, ale po tenčích pásech z fronty: kresba bývá hustá jen někde a vlákna by na sebe čekala.
pub fn strips(buf: &mut [u8], w: usize, a: Area, f: impl Fn(&mut [u8], usize, usize) + Sync) {
    let cpus = std::thread::available_parallelism().map_or(4, |n| n.get().min(8));
    if a.w() * a.h() < PARALLEL_PIXELS || cpus == 1 {
        return f(&mut buf[a.y0 * w * 4..a.y1 * w * 4], a.y0, a.h());
    }
    let each = a.h().div_ceil(cpus * 4).max(16);
    let queue = std::sync::Mutex::new(buf[a.y0 * w * 4..a.y1 * w * 4].chunks_mut(each * w * 4).enumerate());
    std::thread::scope(|s| {
        for _ in 0..cpus {
            s.spawn(|| loop {
                let Some((i, part)) = queue.lock().unwrap_or_else(|e| e.into_inner()).next() else { break };
                let n = part.len() / (w * 4);
                f(part, a.y0 + i * each, n);
            });
        }
    });
}

pub fn touching<'a>(items: &'a [Arc<Item>], m: &'a Mat, r: Range<usize>, a: Area) -> impl Iterator<Item = &'a Arc<Item>> {
    let b = Rect::new(a.x0 as f64, r.start as f64, a.x1 as f64, r.end as f64).transform(&invert(m));
    items.iter().filter(move |i| i.paint_box().overlaps(&b))
}

/// Smaže část vrstvy a nakreslí ji znovu. `clean` = plocha je nová a prázdná.
fn redraw(buf: &mut [u8], w: usize, a: Area, items: &[Arc<Item>], m: &Mat, clean: bool) {
    strips(buf, w, a, |rows, y, n| {
        if a.w() == w {
            if !clean {
                rows.fill(0);
            }
            let mut t = Target { data: rows, w, h: n, ox: 0, oy: y };
            touching(items, m, y..y + n, a).for_each(|i| draw_item(&mut t, i, m));
            return;
        }
        // Užší výřez se kreslí stranou, aby tahy nepřetekly mimo něj.
        let mut part = vec![0; a.w() * n * 4];
        let mut t = Target { data: &mut part, w: a.w(), h: n, ox: a.x0, oy: y };
        touching(items, m, y..y + n, a).for_each(|i| draw_item(&mut t, i, m));
        for (r, src) in part.chunks_exact(a.w() * 4).enumerate() {
            rows[(r * w + a.x0) * 4..(r * w + a.x1) * 4].copy_from_slice(src);
        }
    });
}
fn append(buf: &mut [u8], w: usize, a: Area, items: &[Arc<Item>], m: &Mat) {
    strips(buf, w, a, |rows, y, n| {
        let mut t = Target { data: rows, w, h: n, ox: 0, oy: y };
        touching(items, m, y..y + n, a).for_each(|i| draw_item(&mut t, i, m));
    });
}

// ---------- Prolnutí ----------
/// Položí vrstvu na obraz. Běžné krytí se počítá přímo, ostatní režimy umí tiny-skia.
pub fn blend(dst: &mut [u8], src: &[u8], w: usize, h: usize, opacity: f64, mode: Blend) {
    if mode == Blend::SourceOver {
        let o = (opacity * 256.0).round() as u32;
        for (d, s) in dst.chunks_exact_mut(4).zip(src.chunks_exact(4)) {
            if s[3] == 0 {
                continue;
            }
            let rest = 255 - ((s[3] as u32 * o + 128) >> 8);
            for (v, c) in d.iter_mut().zip(s) {
                let under = *v as u32 * rest + 128;
                *v = (((*c as u32 * o + 128) >> 8) + ((under + (under >> 8)) >> 8)).min(255) as u8;
            }
        }
        return;
    }
    let (Some(mut d), Some(s)) = (PixmapMut::from_bytes(dst, w as u32, h as u32), PixmapRef::from_bytes(src, w as u32, h as u32)) else { return };
    let blend_mode = match mode {
        Blend::SourceOver => BlendMode::SourceOver,
        Blend::Multiply => BlendMode::Multiply,
        Blend::Screen => BlendMode::Screen,
        Blend::Overlay => BlendMode::Overlay,
        Blend::SoftLight => BlendMode::SoftLight,
        Blend::ColorDodge => BlendMode::ColorDodge,
        Blend::Luminosity => BlendMode::Luminosity,
        Blend::Color => BlendMode::Color,
    };
    d.draw_pixmap(0, 0, s, &PixmapPaint { opacity: opacity as f32, blend_mode, ..Default::default() }, Transform::identity(), None);
}
