//! Štětce: nakreslí jeden prvek do připravené plochy. Vzhled odpovídá webu (`lib/studio/draw/render.ts`).

use crate::color::Rgb;
use crate::doc::{Brush, Item, Kind, Stroke};
use crate::geometry::*;
use std::collections::VecDeque;
use std::sync::{Arc, LazyLock, Mutex};
use tiny_skia::{
    BlendMode, Color, FillRule, FilterQuality, Paint, Path, PathBuilder, Pattern, Pixmap, PixmapMut, Shader, SpreadMode, Transform,
};

/// Výřez obrazovky, do kterého se kreslí. Bod (0, 0) plochy leží na obrazovce v (ox, oy).
pub struct Target<'a> {
    pub data: &'a mut [u8],
    pub w: usize,
    pub h: usize,
    pub ox: usize,
    pub oy: usize,
}
impl Target<'_> {
    pub fn pixmap(&mut self) -> PixmapMut<'_> {
        PixmapMut::from_bytes(self.data, self.w as u32, self.h as u32).expect("plocha má velikost w × h")
    }
}

pub fn transform_of(m: &Mat) -> Transform {
    Transform::from_row(m[0] as f32, m[1] as f32, m[2] as f32, m[3] as f32, m[4] as f32, m[5] as f32)
}

/// Poloměr v daném bodě podle tlaku a náklonu.
pub fn radius(s: &Stroke, p: f64, t: f64) -> f64 {
    let r = s.size / 2.0;
    match s.brush {
        Brush::Pencil => r * (0.55 + 0.45 * p) * (1.0 + 2.2 * t),
        Brush::Ink => r * p.powf(1.35).max(0.03),
        Brush::Marker | Brush::Eraser => r,
        Brush::Water => r * (0.7 + 0.3 * p),
        _ => r * (0.35 + 0.65 * p),
    }
}

/// Vyhlazené body, po kterých štětec jde. U rozkresleného tahu (`live`) se nic nezjednodušuje,
/// takže už nakreslený začátek zůstane bod po bodu stejný a stačí překreslit konec.
pub fn prepare(s: &Stroke, live: bool) -> Vec<f64> {
    match s.brush {
        Brush::Fill => vec![],
        Brush::Pencil => resample(&s.points, (s.size * 0.5).max(1e-3)),
        Brush::Air => resample(&s.points, (s.size * 0.12).max(1e-3)),
        _ => {
            let p = resample(&s.points, (s.size * 0.3).max(1e-3));
            if live { p } else { simplify(&p, (s.size * 0.02).max(1e-4)) }
        }
    }
}

// ---------- Obrys ----------
/// Největší odchylka (v bodech obrazovky), kterou si obrys smí dovolit místo kruhu v ohybu.
const JOIN_ERROR: f64 = 0.05;

/// Kam se obrys zapisuje: cesta pro tiny-skia, nebo text pro SVG.
pub trait Sink {
    fn polygon(&mut self, pts: &[(f64, f64)]);
    fn circle(&mut self, x: f64, y: f64, r: f64);
}
impl Sink for PathBuilder {
    fn polygon(&mut self, pts: &[(f64, f64)]) {
        for (i, p) in pts.iter().enumerate() {
            if i == 0 { self.move_to(p.0 as f32, p.1 as f32) } else { self.line_to(p.0 as f32, p.1 as f32) }
        }
        self.close();
    }
    fn circle(&mut self, x: f64, y: f64, r: f64) {
        self.push_circle(x as f32, y as f32, r as f32);
    }
}

struct Dab {
    x: f64,
    y: f64,
    r: f64,
}

/// Obrys tahu jako sjednocení kruhů a čtyřúhelníků mezi nimi. Všechny části mají stejný směr
/// obcházení, takže při výplni nonzero nevzniknou díry ani tmavší místa v poloprůhledném tahu.
/// Kde se čára skoro neohýbá, stačí místo kruhu trojúhelník. Části mimo plochu se vynechají.
fn outline(points: &[f64], s: &Stroke, m: &Mat, w: f64, h: f64) -> Option<Path> {
    let mut pb = PathBuilder::new();
    outline_into(&mut pb, points, s, m, w, h, JOIN_ERROR);
    pb.finish()
}
pub fn outline_into(pb: &mut impl Sink, points: &[f64], s: &Stroke, m: &Mat, w: f64, h: f64, join_error: f64) {
    let k = scale_of(m);
    let dabs: Vec<Dab> = points
        .chunks_exact(STRIDE)
        .map(|q| {
            let c = apply(m, q[0], q[1]);
            Dab { x: c.x, y: c.y, r: radius(s, q[2], q[3]).max(0.01) * k }
        })
        .collect();
    let outside = |x0: f64, y0: f64, x1: f64, y1: f64| x1 < -1.0 || y1 < -1.0 || x0 > w + 1.0 || y0 > h + 1.0;
    let n = dabs.len();
    // Směr úseku a o kolik se na něm mění poloměr.
    let seg = |i: usize| -> Option<(f64, f64, f64)> {
        let (a, b) = (&dabs[i], &dabs[i + 1]);
        let (dx, dy) = (b.x - a.x, b.y - a.y);
        let d = dx.hypot(dy);
        (d > 1e-6).then(|| (dx / d, dy / d, (b.r - a.r) / d))
    };
    let mut before: Option<(f64, f64, f64)> = None;
    for i in 0..n {
        let c = &dabs[i];
        let after = if i + 1 < n { seg(i) } else { None };
        if !outside(c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r) {
            // Skoro rovné pokračování: mezera na vnější straně ohybu je jen tenký trojúhelník.
            let smooth = match (before, after) {
                (Some((ux, uy, ka)), Some((vx, vy, kb))) => {
                    let half = ((1.0 + ux * vx + uy * vy) / 2.0).max(0.0).sqrt();
                    let taper = ka.abs().max(kb.abs()).powi(2) / 2.0;
                    (c.r * (1.0 - half) < join_error && c.r * taper < join_error).then_some((ux, uy, vx, vy))
                }
                _ => None,
            };
            if let Some((ux, uy, vx, vy)) = smooth {
                let side = if ux * vy - uy * vx > 0.0 { -1.0 } else { 1.0 };
                let p = (c.x - uy * c.r * side, c.y + ux * c.r * side);
                let q = (c.x - vy * c.r * side, c.y + vx * c.r * side);
                let cross = (p.0 - c.x) * (q.1 - c.y) - (p.1 - c.y) * (q.0 - c.x);
                let (p, q) = if cross < 0.0 { (q, p) } else { (p, q) };
                pb.polygon(&[(c.x, c.y), p, q]);
            } else {
                pb.circle(c.x, c.y, c.r);
            }
        }
        if let Some((ux, uy, _)) = after {
            let b = &dabs[i + 1];
            let r = c.r.max(b.r);
            if !outside(c.x.min(b.x) - r, c.y.min(b.y) - r, c.x.max(b.x) + r, c.y.max(b.y) + r) {
                pb.polygon(&[
                    (c.x + uy * c.r, c.y - ux * c.r),
                    (b.x + uy * b.r, b.y - ux * b.r),
                    (b.x - uy * b.r, b.y + ux * b.r),
                    (c.x - uy * c.r, c.y + ux * c.r),
                ]);
            }
        }
        before = after;
    }
}

pub fn polygon_into(pb: &mut impl Sink, points: &[f64], m: &Mat) {
    let pts: Vec<(f64, f64)> = points.chunks_exact(STRIDE).map(|q| apply(m, q[0], q[1])).map(|c| (c.x, c.y)).collect();
    pb.polygon(&pts);
}
fn polygon(points: &[f64], m: &Mat) -> Option<Path> {
    let mut pb = PathBuilder::new();
    polygon_into(&mut pb, points, m);
    pb.finish()
}

/// Úseky tužky se stejným tlakem (6 stupňů): přítlak mění i sytost, ne jen šířku.
fn pencil_runs(p: &[f64]) -> Vec<(&[f64], f64)> {
    let level = |i: usize| js_round(p[i + 2] * (1.0 - 0.45 * p[i + 3]) * 5.0);
    let mut runs = vec![];
    let mut start = 0;
    for i in (STRIDE..=p.len()).step_by(STRIDE) {
        if i < p.len() && level(i) == level(start) {
            continue;
        }
        runs.push((&p[start..p.len().min(i + STRIDE)], 0.28 + 0.72 * level(start) / 5.0));
        start = i;
    }
    runs
}

// ---------- Zrno papíru ----------
const GRAIN: usize = 160;
/// Šum ve dvou velikostech, na okrajích navazuje. Vždy stejný, aby tah po načtení vypadal stejně.
static GRAIN_ALPHA: LazyLock<Vec<u8>> = LazyLock::new(|| {
    let mut seed = 7u64;
    let fine: Vec<f32> = (0..GRAIN * GRAIN)
        .map(|_| {
            seed = seed * 16807 % 2147483647;
            (seed as f64 / 2147483647.0) as f32
        })
        .collect();
    let at = |x: usize, y: usize| fine[y % GRAIN * GRAIN + x % GRAIN] as f64;
    let mut out = Vec::with_capacity(GRAIN * GRAIN);
    for y in 0..GRAIN {
        for x in 0..GRAIN {
            let soft = (at(x + GRAIN - 1, y) + at(x + 1, y) + at(x, y + GRAIN - 1) + at(x, y + 1) + at(x, y)) / 5.0;
            out.push(((soft * 1.5 + at(x, y) * 0.5 - 0.58) * 430.0).clamp(0.0, 255.0).round_ties_even() as u8);
        }
    }
    out
});

/// Zrno v barvě a krytí tahu; posledních pár dlaždic zůstává v paměti. Krytí je přímo v dlaždici:
/// tiny-skia 0.11 ho na vyhlazených hranách vzorku přepíše pokrytím bodu a okraj by ztmavl.
fn grain_tile(c: Rgb, alpha: f64) -> Arc<Pixmap> {
    type Key = (Rgb, u8);
    static TILES: Mutex<VecDeque<(Key, Arc<Pixmap>)>> = Mutex::new(VecDeque::new());
    let alpha = (alpha.clamp(0.0, 1.0) * 255.0).round() as u8;
    let mut tiles = TILES.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, t)) = tiles.iter().find(|(k, _)| *k == (c, alpha)) {
        return t.clone();
    }
    let mut p = Pixmap::new(GRAIN as u32, GRAIN as u32).expect("pevná velikost");
    for (q, &g) in p.data_mut().chunks_exact_mut(4).zip(GRAIN_ALPHA.iter()) {
        let a = (g as u32 * alpha as u32 + 127) / 255;
        for k in 0..3 {
            q[k] = ((c[k] as u32 * a + 127) / 255) as u8;
        }
        q[3] = a as u8;
    }
    let p = Arc::new(p);
    if tiles.len() >= 60 {
        tiles.pop_front();
    }
    tiles.push_back(((c, alpha), p.clone()));
    p
}

// ---------- Jeden prvek ----------
/// Nakreslí prvek do plochy; `m` převádí jednotky plátna na body obrazovky.
pub fn draw_item(t: &mut Target, it: &Item, m: &Mat) {
    let mut m = *m;
    m[4] -= t.ox as f64;
    m[5] -= t.oy as f64;
    match &it.kind {
        Kind::Picture { data, w, h, m: own } => {
            let m = mul(&m, own);
            let Some((full, _)) = data.size() else { return };
            let Some(level) = data.level(scale_of(&m) * w / full as f64) else { return };
            let fit = mul(&m, &[w / level.width() as f64, 0.0, 0.0, h / level.height() as f64, 0.0, 0.0]);
            let shader = Pattern::new(level.as_ref(), SpreadMode::Pad, FilterQuality::Bilinear, it.opacity as f32, transform_of(&fit));
            // Průsvitný obrázek bez vyhlazení hran kvůli stejné chybě knihovny jako u zrna.
            let paint = Paint { shader, anti_alias: it.opacity >= 1.0, ..Paint::default() };
            let corners: Vec<f64> = Rect::new(0.0, 0.0, *w, *h).corners().iter().flat_map(|c| [c.x, c.y, 0.0, 0.0]).collect();
            if let Some(path) = polygon(&corners, &m) {
                t.pixmap().fill_path(&path, &paint, FillRule::Winding, Transform::identity(), None);
            }
        }
        Kind::Stroke(s) => draw_stroke(t, it, s, &m),
    }
}

fn draw_stroke(t: &mut Target, it: &Item, s: &Stroke, m: &Mat) {
    let points = it.prepared.get_or_init(|| prepare(s, false));
    let (w, h) = (t.w as f64, t.h as f64);
    let solid = |alpha: f64| {
        let [r, g, b] = s.color;
        let mut p = Paint::default();
        p.set_color_rgba8(r, g, b, 255);
        if let Shader::SolidColor(c) = &mut p.shader {
            *c = Color::from_rgba(c.red(), c.green(), c.blue(), alpha.clamp(0.0, 1.0) as f32).unwrap_or(*c);
        }
        p.anti_alias = true;
        p
    };
    let mut fill = |path: Option<Path>, paint: &Paint| {
        if let Some(path) = path {
            t.pixmap().fill_path(&path, paint, FillRule::Winding, Transform::identity(), None);
        }
    };
    match s.brush {
        Brush::Air => spray(t, points, s, it.opacity, m),
        Brush::Pencil | Brush::Water => {
            let k = (s.size / if s.brush == Brush::Pencil { 22.0 } else { 60.0 }).max(1e-3);
            let cell = transform_of(&mul(m, &[k, 0.0, 0.0, k, 0.0, 0.0]));
            let mut textured = |path: Option<Path>, alpha: f64| {
                let tile = grain_tile(s.color, it.opacity * alpha);
                let shader = Pattern::new((*tile).as_ref(), SpreadMode::Repeat, FilterQuality::Bilinear, 1.0, cell);
                fill(path, &Paint { shader, anti_alias: true, ..Paint::default() });
            };
            if s.brush == Brush::Pencil {
                for (run, alpha) in pencil_runs(points) {
                    textured(outline(run, s, m, w, h), alpha);
                }
            } else {
                // Průsvitná plocha se zrnem pigmentu.
                let path = outline(points, s, m, w, h);
                textured(path.clone(), 0.14);
                fill(path, &solid(it.opacity * 0.34));
            }
        }
        _ => {
            let mut paint = solid(it.opacity);
            paint.blend_mode = match s.brush {
                Brush::Eraser => BlendMode::DestinationOut,
                Brush::Marker => BlendMode::Multiply,
                _ => BlendMode::SourceOver,
            };
            fill(if s.brush == Brush::Fill { polygon(&s.points, m) } else { outline(points, s, m, w, h) }, &paint);
        }
    }
}

/// Airbrush: měkké otisky přes sebe. Sčítají se nejdřív v masce a barva se nanese jednou.
fn spray(t: &mut Target, points: &[f64], s: &Stroke, opacity: f64, m: &Mat) {
    const STEPS: usize = 1024;
    static FALL: LazyLock<Vec<f32>> = LazyLock::new(|| {
        (0..=STEPS).map(|i| ((i as f64 / STEPS as f64).sqrt() * std::f64::consts::FRAC_PI_2).cos().powi(2) as f32).collect()
    });
    let k = scale_of(m);
    let dabs: Vec<(f64, f64, f64, f32)> = points
        .chunks_exact(STRIDE)
        .map(|q| {
            let c = apply(m, q[0], q[1]);
            (c.x, c.y, s.size / 2.0 * (0.6 + 0.4 * q[2]) * k, (opacity * 0.16 * (0.25 + 0.75 * q[2])) as f32)
        })
        .filter(|(x, y, r, _)| x + r > 0.0 && y + r > 0.0 && x - r < t.w as f64 && y - r < t.h as f64)
        .collect();
    let Some(b) = dabs.iter().map(|(x, y, r, _)| Rect::new(x - r, y - r, x + r, y + r)).reduce(|a, b| a.unite(&b)) else { return };
    let (x0, y0) = (b.x0.max(0.0) as usize, b.y0.max(0.0) as usize);
    let (x1, y1) = ((b.x1.ceil() as usize).min(t.w), (b.y1.ceil() as usize).min(t.h));
    if x0 >= x1 || y0 >= y1 {
        return;
    }
    let w = x1 - x0;
    let mut mask = vec![0f32; w * (y1 - y0)];
    let fall = &FALL[..];
    for (cx, cy, r, a) in dabs {
        let inv = STEPS as f64 / (r * r).max(1e-9);
        for y in (cy - r).max(y0 as f64) as usize..((cy + r).ceil() as usize).min(y1) {
            let dy = y as f64 + 0.5 - cy;
            let half = (r * r - dy * dy).max(0.0).sqrt();
            let (from, to) = (((cx - half).max(x0 as f64) as usize).min(x1), ((cx + half).ceil().max(0.0) as usize).min(x1));
            if from >= to {
                continue;
            }
            for (x, q) in (from..to).zip(&mut mask[(y - y0) * w + from - x0..(y - y0) * w + to - x0]) {
                let dx = x as f64 + 0.5 - cx;
                let i = ((dx * dx + dy * dy) * inv) as usize;
                if i < STEPS {
                    *q += a * fall[i] * (1.0 - *q);
                }
            }
        }
    }
    let c = s.color.map(|v| v as f32);
    for (y, row) in mask.chunks_exact(w).enumerate() {
        let at = ((y0 + y) * t.w + x0) * 4;
        for (q, &a) in t.data[at..at + w * 4].chunks_exact_mut(4).zip(row) {
            if a > 0.0 {
                for (v, src) in q.iter_mut().zip([c[0], c[1], c[2], 255.0]) {
                    *v = (src * a + *v as f32 * (1.0 - a) + 0.5) as u8;
                }
            }
        }
    }
}
