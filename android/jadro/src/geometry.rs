//! Geometrie tahů. Čisté funkce, stejné výpočty jako web (`lib/studio/draw/geometry.ts`);
//! shodu hlídá test `tests/shoda_s_webem.rs`.
//!
//! Bod tahu = 4 čísla za sebou v plochém poli: x, y, tlak (0–1), náklon (0 = kolmo, 1 = naležato).

use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

pub const STRIDE: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq, Default, Serialize, Deserialize)]
pub struct Pt {
    pub x: f64,
    pub y: f64,
}
pub const fn pt(x: f64, y: f64) -> Pt {
    Pt { x, y }
}
impl Pt {
    pub fn dist(self, o: Pt) -> f64 {
        (self.x - o.x).hypot(self.y - o.y)
    }
}

// ---------- Matice ----------
/// `[a, b, c, d, e, f]`: x' = a·x + c·y + e, y' = b·x + d·y + f.
pub type Mat = [f64; 6];
pub const IDENTITY: Mat = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];

pub fn mul(m: &Mat, n: &Mat) -> Mat {
    [
        m[0] * n[0] + m[2] * n[1],
        m[1] * n[0] + m[3] * n[1],
        m[0] * n[2] + m[2] * n[3],
        m[1] * n[2] + m[3] * n[3],
        m[0] * n[4] + m[2] * n[5] + m[4],
        m[1] * n[4] + m[3] * n[5] + m[5],
    ]
}
pub fn invert(m: &Mat) -> Mat {
    let mut det = m[0] * m[3] - m[1] * m[2];
    if det == 0.0 || det.is_nan() {
        det = 1e-12;
    }
    [
        m[3] / det,
        -m[1] / det,
        -m[2] / det,
        m[0] / det,
        (m[2] * m[5] - m[3] * m[4]) / det,
        (m[1] * m[4] - m[0] * m[5]) / det,
    ]
}
pub fn apply(m: &Mat, x: f64, y: f64) -> Pt {
    pt(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])
}
pub fn scale_of(m: &Mat) -> f64 {
    (m[0] * m[3] - m[1] * m[2]).abs().sqrt()
}
/// Otočení a zvětšení kolem bodu.
pub fn around(p: Pt, scale: f64, angle: f64) -> Mat {
    let (c, s) = (angle.cos() * scale, angle.sin() * scale);
    [c, s, -s, c, p.x - c * p.x + s * p.y, p.y - s * p.x - c * p.y]
}

// ---------- Obdélníky ----------
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x0: f64,
    pub y0: f64,
    pub x1: f64,
    pub y1: f64,
}
pub const EMPTY: Rect = Rect { x0: f64::INFINITY, y0: f64::INFINITY, x1: f64::NEG_INFINITY, y1: f64::NEG_INFINITY };

impl Rect {
    pub const fn new(x0: f64, y0: f64, x1: f64, y1: f64) -> Self {
        Rect { x0, y0, x1, y1 }
    }
    pub fn is_empty(&self) -> bool {
        !(self.x0 <= self.x1 && self.y0 <= self.y1)
    }
    pub fn w(&self) -> f64 {
        self.x1 - self.x0
    }
    pub fn h(&self) -> f64 {
        self.y1 - self.y0
    }
    pub fn center(&self) -> Pt {
        pt((self.x0 + self.x1) / 2.0, (self.y0 + self.y1) / 2.0)
    }
    pub fn unite(&self, b: &Rect) -> Rect {
        Rect::new(self.x0.min(b.x0), self.y0.min(b.y0), self.x1.max(b.x1), self.y1.max(b.y1))
    }
    pub fn overlaps(&self, b: &Rect) -> bool {
        self.x0 <= b.x1 && b.x0 <= self.x1 && self.y0 <= b.y1 && b.y0 <= self.y1
    }
    pub fn pad(&self, p: f64) -> Rect {
        Rect::new(self.x0 - p, self.y0 - p, self.x1 + p, self.y1 + p)
    }
    pub fn contains(&self, p: Pt) -> bool {
        p.x >= self.x0 && p.x <= self.x1 && p.y >= self.y0 && p.y <= self.y1
    }
    pub fn corners(&self) -> [Pt; 4] {
        [pt(self.x0, self.y0), pt(self.x1, self.y0), pt(self.x1, self.y1), pt(self.x0, self.y1)]
    }
    pub fn transform(&self, m: &Mat) -> Rect {
        if self.is_empty() {
            return EMPTY;
        }
        self.corners().iter().fold(EMPTY, |b, c| {
            let q = apply(m, c.x, c.y);
            b.unite(&Rect::new(q.x, q.y, q.x, q.y))
        })
    }
}
pub fn points_box(p: &[f64], pad: f64) -> Rect {
    let mut b = EMPTY;
    for q in p.chunks_exact(STRIDE) {
        b.x0 = b.x0.min(q[0]);
        b.x1 = b.x1.max(q[0]);
        b.y0 = b.y0.min(q[1]);
        b.y1 = b.y1.max(q[1]);
    }
    b.pad(pad)
}

/// Ohraničení hladké křivky z `resample`. Ta mezi uloženými body vybočí i za ně; celá ale leží
/// v obalu řídicích bodů stejné Bézierovy křivky.
pub fn curve_box(p: &[f64], pad: f64) -> Rect {
    let mut b = points_box(p, 0.0);
    let n = p.len() / STRIDE;
    for i in 0..n.saturating_sub(1) {
        let q = |j: usize| (p[j * STRIDE], p[j * STRIDE + 1]);
        let (q0, q1, q2, q3) = (q(i.saturating_sub(1)), q(i), q(i + 1), q((i + 2).min(n - 1)));
        let len = |a: (f64, f64), b: (f64, f64)| (b.0 - a.0).hypot(b.1 - a.1);
        let chord = len(q1, q2);
        let part = |other: f64| if other + chord > 0.0 { chord / (other + chord) / 3.0 } else { 0.0 };
        let (t1, t2) = (part(len(q0, q1)), part(len(q2, q3)));
        for (x, y) in [(q1.0 + (q2.0 - q0.0) * t1, q1.1 + (q2.1 - q0.1) * t1), (q2.0 - (q3.0 - q1.0) * t2, q2.1 - (q3.1 - q1.1) * t2)] {
            b = b.unite(&Rect::new(x, y, x, y));
        }
    }
    b.pad(pad)
}

// ---------- Vstup ----------
/// Tlaková křivka: curve < 0 = stačí lehký dotek, curve > 0 = plná síla až při silném přitlačení.
pub fn pressure_curve(p: f64, curve: f64) -> f64 {
    p.clamp(0.0, 1.0).powf(2f64.powf(curve * 1.5))
}
/// Tlak odhadnutý z rychlosti (px za ms) pro prst a pera bez tlaku: rychlý tah je tenčí.
pub fn velocity_pressure(speed: f64) -> f64 {
    0.28 + 0.5 / (1.0 + speed * 0.9)
}
/// Náklon 0–1 z úhlu od kolmice (rad). Běžné držení pera (do 35°) je nula, aby se čára nerozšiřovala sama.
pub fn tilt_amount(from_vertical: f64) -> f64 {
    ((from_vertical.to_degrees() - 35.0) / 35.0).clamp(0.0, 1.0)
}
/// Vyhlazení ruky: bod dohání pero. amount 0–1; dohnání konce tahu řeší volající.
pub fn stabilize(prev: Pt, next: Pt, amount: f64) -> Pt {
    let k = 1.0 - (amount.max(0.0) * 0.96).min(0.96);
    pt(prev.x + (next.x - prev.x) * k, prev.y + (next.y - prev.y) * k)
}

/// Vyhodí body, které čáru nemění (Ramer–Douglas–Peucker, hlídá i tlak). Zmenší soubor několikrát.
pub fn simplify(p: &[f64], eps: f64) -> Vec<f64> {
    let n = p.len() / STRIDE;
    if n < 3 {
        return p.to_vec();
    }
    let mut keep = vec![false; n];
    keep[0] = true;
    keep[n - 1] = true;
    let mut stack = vec![(0usize, n - 1)];
    while let Some((a, b)) = stack.pop() {
        let (ax, ay, bx, by) = (p[a * 4], p[a * 4 + 1], p[b * 4], p[b * 4 + 1]);
        let (pa, pb) = (p[a * 4 + 2], p[b * 4 + 2]);
        let len2 = (bx - ax).powi(2) + (by - ay).powi(2);
        let (mut worst, mut at) = (0.0, 0);
        for i in a + 1..b {
            let (x, y) = (p[i * 4], p[i * 4 + 1]);
            let t = if len2 != 0.0 { (((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len2).clamp(0.0, 1.0) } else { 0.0 };
            let off = (x - ax - t * (bx - ax)).hypot(y - ay - t * (by - ay));
            let dp = (p[i * 4 + 2] - (pa + t * (pb - pa))).abs();
            let score = (off / eps).max(dp / 0.06);
            if score > worst {
                worst = score;
                at = i;
            }
        }
        if worst > 1.0 {
            keep[at] = true;
            stack.push((a, at));
            stack.push((at, b));
        }
    }
    let mut out = Vec::new();
    for (i, q) in p.chunks_exact(STRIDE).enumerate() {
        if keep[i] {
            out.extend_from_slice(q);
        }
    }
    out
}

/// Hladká křivka přes uložené body (Catmull–Rom) s krokem nejvýš `step`.
pub fn resample(p: &[f64], step: f64) -> Vec<f64> {
    let n = p.len() / STRIDE;
    if n < 2 {
        return p.to_vec();
    }
    let mut out = Vec::with_capacity(p.len() * 2);
    out.extend_from_slice(&p[..4]);
    for i in 0..n - 1 {
        let (a, b, c, d) = (i.saturating_sub(1) * 4, i * 4, (i + 1) * 4, (i + 2).min(n - 1) * 4);
        let chord = (p[c] - p[b]).hypot(p[c + 1] - p[b + 1]);
        let k = (chord / step).ceil().clamp(1.0, 64.0) as usize;
        // Ostrý roh se nezaobluje: tečna se zkrátí podle sousedních úseků.
        let before = (p[b] - p[a]).hypot(p[b + 1] - p[a + 1]);
        let after = (p[d] - p[c]).hypot(p[d + 1] - p[c + 1]);
        let tb = if before + chord > 0.0 { chord / (before + chord) } else { 0.0 };
        let tc = if after + chord > 0.0 { chord / (after + chord) } else { 0.0 };
        for s in 1..=k {
            let t = s as f64 / k as f64;
            let (t2, t3) = (t * t, t * t * t);
            let (h1, h2) = (2.0 * t3 - 3.0 * t2 + 1.0, t3 - 2.0 * t2 + t);
            let (h3, h4) = (-2.0 * t3 + 3.0 * t2, t3 - t2);
            out.extend_from_slice(&[
                h1 * p[b] + h2 * (p[c] - p[a]) * tb + h3 * p[c] + h4 * (p[d] - p[b]) * tc,
                h1 * p[b + 1] + h2 * (p[c + 1] - p[a + 1]) * tb + h3 * p[c + 1] + h4 * (p[d + 1] - p[b + 1]) * tc,
                p[b + 2] + (p[c + 2] - p[b + 2]) * t,
                p[b + 3] + (p[c + 3] - p[b + 3]) * t,
            ]);
        }
    }
    out
}

// ---------- Výběr ----------
pub fn dist_to_segment(x: f64, y: f64, a: (f64, f64), b: (f64, f64)) -> f64 {
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let len2 = dx * dx + dy * dy;
    let t = if len2 != 0.0 { (((x - a.0) * dx + (y - a.1) * dy) / len2).clamp(0.0, 1.0) } else { 0.0 };
    (x - a.0 - t * dx).hypot(y - a.1 - t * dy)
}
pub fn hits_stroke(p: &[f64], x: f64, y: f64, r: f64) -> bool {
    if p.len() == STRIDE {
        return (p[0] - x).hypot(p[1] - y) <= r;
    }
    (STRIDE..p.len()).step_by(STRIDE).any(|i| dist_to_segment(x, y, (p[i - 4], p[i - 3]), (p[i], p[i + 1])) <= r)
}
/// Leží bod v mnohoúhelníku?
pub fn in_polygon(x: f64, y: f64, poly: &[Pt]) -> bool {
    let mut inside = false;
    let Some(mut b) = poly.last() else { return false };
    for a in poly {
        if (a.y > y) != (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x {
            inside = !inside;
        }
        b = a;
    }
    inside
}
/// Řez: z tahu vyřízne část v kruhu a vrátí zbylé kusy. Nedotčený tah vrátí `None`.
pub fn slice(p: &[f64], x: f64, y: f64, r: f64) -> Option<Vec<Vec<f64>>> {
    if !hits_stroke(p, x, y, r) {
        return None;
    }
    let dense = resample(p, (r / 3.0).max(0.25));
    let mut parts: Vec<Vec<f64>> = vec![];
    let mut run: Vec<f64> = vec![];
    for q in dense.chunks_exact(STRIDE) {
        if (q[0] - x).hypot(q[1] - y) > r {
            run.extend_from_slice(q);
        } else if !run.is_empty() {
            parts.push(std::mem::take(&mut run));
        }
    }
    if !run.is_empty() {
        parts.push(run);
    }
    Some(parts.iter().filter(|q| q.len() >= STRIDE * 2).map(|q| simplify(q, r / 40.0)).collect())
}
/// Postrčení: body v dosahu se posunou, na kraji dosahu jen málo. `None`, když se nic nezměnilo.
pub fn nudge(p: &[f64], x: f64, y: f64, r: f64, dx: f64, dy: f64) -> Option<Vec<f64>> {
    let mut out: Option<Vec<f64>> = None;
    for i in (0..p.len()).step_by(STRIDE) {
        let d = (p[i] - x).hypot(p[i + 1] - y);
        if d >= r {
            continue;
        }
        let o = out.get_or_insert_with(|| p.to_vec());
        let k = (1.0 - (d / r).powi(2)).powi(2);
        o[i] += dx * k;
        o[i + 1] += dy * k;
    }
    out
}

// ---------- Vodítka ----------
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GuideKind {
    None,
    Grid,
    Iso,
    Persp1,
    Persp2,
    Persp3,
}
/// Směry (úhly), kterými vodítko v daném bodě vede.
pub fn guide_angles(kind: GuideKind, vps: &[Pt], at: Pt) -> Vec<f64> {
    let to = |v: &Pt| (v.y - at.y).atan2(v.x - at.x);
    match kind {
        GuideKind::None => vec![],
        GuideKind::Grid => vec![0.0, PI / 2.0],
        GuideKind::Iso => vec![PI / 2.0, PI / 6.0, -PI / 6.0],
        GuideKind::Persp1 => [0.0, PI / 2.0].into_iter().chain(vps.iter().take(1).map(to)).collect(),
        GuideKind::Persp2 => [PI / 2.0].into_iter().chain(vps.iter().take(2).map(to)).collect(),
        GuideKind::Persp3 => vps.iter().take(3).map(to).collect(),
    }
}
/// Vodítko nejbližší směru tahu; směr „tam“ i „zpět“ je totéž.
pub fn pick_angle(angles: &[f64], dir: f64) -> Option<f64> {
    let (mut best, mut best_off) = (None, f64::INFINITY);
    for &a in angles {
        let d = ((((dir - a) % PI) + PI * 1.5) % PI - PI / 2.0).abs();
        if d < best_off {
            best_off = d;
            best = Some(a);
        }
    }
    best
}
pub fn project_on(origin: Pt, angle: f64, p: Pt) -> Pt {
    let (c, s) = (angle.cos(), angle.sin());
    let t = (p.x - origin.x) * c + (p.y - origin.y) * s;
    pt(origin.x + c * t, origin.y + s * t)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SymmetryKind {
    None,
    Vertical,
    Horizontal,
    Radial,
}
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Symmetry {
    pub kind: SymmetryKind,
    pub n: u32,
    pub x: f64,
    pub y: f64,
}
/// Matice kopií tahu při symetrii (bez původního tahu).
pub fn symmetry_copies(s: &Symmetry) -> Vec<Mat> {
    match s.kind {
        SymmetryKind::None => vec![],
        SymmetryKind::Vertical => vec![[-1.0, 0.0, 0.0, 1.0, 2.0 * s.x, 0.0]],
        SymmetryKind::Horizontal => vec![[1.0, 0.0, 0.0, -1.0, 0.0, 2.0 * s.y]],
        SymmetryKind::Radial => (1..s.n).map(|i| around(pt(s.x, s.y), 1.0, i as f64 * 2.0 * PI / s.n as f64)).collect(),
    }
}
pub fn transform_points(p: &[f64], m: &Mat) -> Vec<f64> {
    let mut out = p.to_vec();
    for q in out.chunks_exact_mut(STRIDE) {
        let w = apply(m, q[0], q[1]);
        q[0] = w.x;
        q[1] = w.y;
    }
    out
}

// ---------- Rozpoznání tvaru (podržení pera na konci tahu) ----------
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ShapeKind {
    Line,
    Ellipse,
    Polygon,
}

pub fn recognize_shape(p: &[f64]) -> Option<(ShapeKind, Vec<f64>)> {
    let n = p.len() / STRIDE;
    if n < 2 {
        return None;
    }
    let at = |i: usize| pt(p[i * 4], p[i * 4 + 1]);
    let pressure = p.chunks_exact(4).map(|q| q[2] / n as f64).sum::<f64>();
    let length: f64 = (1..n).map(|i| at(i).dist(at(i - 1))).sum();
    let (a, b) = (at(0), at(n - 1));
    let gap = a.dist(b);
    let flat = |pts: &[Pt]| pts.iter().flat_map(|q| [q.x, q.y, pressure, 0.0]).collect::<Vec<f64>>();
    if length < 1e-6 {
        return None;
    }
    if gap / length > 0.92 {
        return Some((ShapeKind::Line, flat(&[a, b])));
    }
    if gap / length > 0.25 {
        return None;
    }

    // Elipsa: střed a osy z kovariance bodů rozložených rovnoměrně po délce.
    let even = resample(p, length / 96.0);
    let m = (even.len() / STRIDE) as f64;
    let (mut cx, mut cy) = (0.0, 0.0);
    for q in even.chunks_exact(4) {
        cx += q[0] / m;
        cy += q[1] / m;
    }
    let (mut sxx, mut syy, mut sxy) = (0.0, 0.0, 0.0);
    for q in even.chunks_exact(4) {
        let (dx, dy) = (q[0] - cx, q[1] - cy);
        sxx += dx * dx / m;
        syy += dy * dy / m;
        sxy += dx * dy / m;
    }
    let (tr, det) = ((sxx + syy) / 2.0, ((sxx - syy) / 2.0).hypot(sxy));
    let (mut rx, mut ry) = ((2.0 * (tr + det)).sqrt(), (2.0 * (tr - det)).max(0.0).sqrt());
    let angle = (2.0 * sxy).atan2(sxx - syy) / 2.0;
    if ry < 1e-6 {
        return None;
    }
    let (c, s) = (angle.cos(), angle.sin());
    let err: f64 = even
        .chunks_exact(4)
        .map(|q| {
            let (dx, dy) = (q[0] - cx, q[1] - cy);
            (((dx * c + dy * s) / rx).hypot((-dx * s + dy * c) / ry) - 1.0).abs() / m
        })
        .sum();

    // Mnohoúhelník: 3 nebo 4 rohy po zjednodušení uzavřené čáry.
    let bx = points_box(p, 0.0);
    let size = bx.w().hypot(bx.h());
    let mut corners = corners_of(&even, size * 0.09);
    if corners.len() > 1 && corners[0].dist(corners[corners.len() - 1]) < size * 0.2 {
        corners.pop();
    }
    corners = merge_straight(&corners);
    if (corners.len() == 3 || corners.len() == 4) && err > 0.045 {
        if corners.len() == 4 {
            corners = square_up(corners);
        }
        corners.push(corners[0]);
        return Some((ShapeKind::Polygon, flat(&corners)));
    }
    if err < 0.14 {
        if rx.min(ry) / rx.max(ry) > 0.88 {
            rx = (rx + ry) / 2.0;
            ry = rx;
        }
        let pts: Vec<Pt> = (0..65)
            .map(|i| {
                let t = i as f64 / 64.0 * 2.0 * PI;
                let (u, v) = (t.cos() * rx, t.sin() * ry);
                pt(cx + u * c - v * s, cy + u * s + v * c)
            })
            .collect();
        return Some((ShapeKind::Ellipse, flat(&pts)));
    }
    None
}

fn corners_of(p: &[f64], eps: f64) -> Vec<Pt> {
    // Uzavřená čára: první řez vede nejvzdálenějším bodem, jinak by RDP neměl základnu.
    let (mut far, mut best) = (0, -1.0);
    for (i, q) in p.chunks_exact(4).enumerate() {
        let d = (q[0] - p[0]).hypot(q[1] - p[1]);
        if d > best {
            best = d;
            far = i;
        }
    }
    let flat: Vec<f64> = p.iter().enumerate().map(|(i, v)| if i % 4 < 2 { *v } else { 0.0 }).collect();
    let mut q = simplify(&flat[..(far + 1) * 4], eps);
    q.extend_from_slice(&simplify(&flat[far * 4..], eps)[4..]);
    q.chunks_exact(4).map(|c| pt(c[0], c[1])).collect()
}
/// Zahodí „rohy“, ve kterých se čára skoro neohýbá (třeba začátek tahu uprostřed strany).
fn merge_straight(pts: &[Pt]) -> Vec<Pt> {
    let n = pts.len();
    (0..n)
        .filter(|&i| {
            let (a, b, c) = (pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n]);
            let turn = (c.y - b.y).atan2(c.x - b.x) - (b.y - a.y).atan2(b.x - a.x);
            turn.sin().atan2(turn.cos()).abs() > 0.42
        })
        .map(|i| pts[i])
        .collect()
}
/// Čtyřúhelník s rohy blízko 90° srovná na obdélník.
fn square_up(c: Vec<Pt>) -> Vec<Pt> {
    let right = (0..4).all(|i| {
        let (a, b, d) = (c[(i + 3) % 4], c[i], c[(i + 1) % 4]);
        let u = (a.y - b.y).atan2(a.x - b.x) - (d.y - b.y).atan2(d.x - b.x);
        u.cos().abs() < 0.34
    });
    if !right {
        return c;
    }
    let mid = pt((c[0].x + c[1].x + c[2].x + c[3].x) / 4.0, (c[0].y + c[1].y + c[2].y + c[3].y) / 4.0);
    let mut angle = (c[1].y - c[0].y + c[2].y - c[3].y).atan2(c[1].x - c[0].x + c[2].x - c[3].x);
    let snapped = js_round(angle / (PI / 2.0)) * (PI / 2.0);
    if (angle - snapped).abs() < 0.14 {
        angle = snapped;
    }
    let w = (c[1].dist(c[0]) + c[2].dist(c[3])) / 4.0;
    let h = (c[2].dist(c[1]) + c[3].dist(c[0])) / 4.0;
    let (ux, uy) = (angle.cos(), angle.sin());
    let cross = (c[1].x - c[0].x) * (c[2].y - c[1].y) - (c[1].y - c[0].y) * (c[2].x - c[1].x);
    let side = if cross < 0.0 { -1.0 } else { 1.0 };
    let q = |u: f64, v: f64| pt(mid.x + u * ux - v * uy * side, mid.y + u * uy + v * ux * side);
    vec![q(-w, -h), q(w, -h), q(w, h), q(-w, h)]
}

/// Zaokrouhlení jako `Math.round` v JavaScriptu (polovina vždy nahoru).
pub fn js_round(v: f64) -> f64 {
    (v + 0.5).floor()
}
