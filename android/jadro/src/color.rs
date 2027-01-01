//! Barvy pro kreslení a teorii barev, stejné jako web (`lib/studio/color.ts`).
//!
//! Počítá se v OKLCH: stejná změna čísla je v něm pro oko přibližně stejná změna barvy,
//! takže harmonie a stíny nevycházejí „špinavé“ jako při otáčení odstínu v HSL.

use crate::geometry::js_round;

pub type Rgb = [u8; 3];
#[derive(Clone, Copy, Debug)]
pub struct Oklch {
    pub l: f64,
    pub c: f64,
    pub h: f64,
}
#[derive(Clone, Copy, Debug, Default)]
struct Lab {
    l: f64,
    a: f64,
    b: f64,
}

pub fn mod360(h: f64) -> f64 {
    ((h % 360.0) + 360.0) % 360.0
}
fn to_linear(v: f64) -> f64 {
    if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
}
fn to_gamma(v: f64) -> f64 {
    if v <= 0.0031308 { 12.92 * v } else { 1.055 * v.powf(1.0 / 2.4) - 0.055 }
}

/// Přesně „#rrggbb“ malými písmeny, jak barvy ukládá dokument.
pub fn parse_hex(s: &str) -> Option<Rgb> {
    let h = s.strip_prefix('#')?;
    if h.len() != 6 || !h.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return None;
    }
    let n = u32::from_str_radix(h, 16).ok()?;
    Some([(n >> 16) as u8, (n >> 8) as u8, n as u8])
}
/// „#ABC“, „abc123“ i „#AABBCC“ → „#aabbcc“.
pub fn normalize_hex(input: &str) -> Option<String> {
    let s = input.trim().trim_start_matches('#').to_lowercase();
    let full: String = if s.chars().count() == 3 { s.chars().flat_map(|c| [c, c]).collect() } else { s };
    let hex = format!("#{full}");
    parse_hex(&hex).map(|_| hex)
}
pub fn to_hex(c: Rgb) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}

fn rgb_to_lab(c: Rgb) -> Lab {
    let [r, g, b] = c.map(|v| to_linear(v as f64 / 255.0));
    let l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b).cbrt();
    let m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b).cbrt();
    let s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b).cbrt();
    Lab {
        l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    }
}
fn lab_to_linear(c: Lab) -> [f64; 3] {
    let l = (c.l + 0.3963377774 * c.a + 0.2158037573 * c.b).powi(3);
    let m = (c.l - 0.1055613458 * c.a - 0.0638541728 * c.b).powi(3);
    let s = (c.l - 0.0894841775 * c.a - 1.291485548 * c.b).powi(3);
    [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
}
fn lch_to_lab(c: Oklch) -> Lab {
    let h = c.h.to_radians();
    Lab { l: c.l, a: c.c * h.cos(), b: c.c * h.sin() }
}
pub fn to_oklch(c: Rgb) -> Oklch {
    let p = rgb_to_lab(c);
    let chroma = p.a.hypot(p.b);
    Oklch { l: p.l, c: chroma, h: if chroma < 1e-4 { 0.0 } else { mod360(p.b.atan2(p.a).to_degrees()) } }
}
fn in_gamut(c: [f64; 3]) -> bool {
    c.iter().all(|v| (-0.0005..=1.0005).contains(v))
}
/// Barva, kterou displej umí: mimo rozsah sRGB se ubírá sytost, světlost a odstín zůstanou.
pub fn from_oklch(color: Oklch) -> Rgb {
    let base = Oklch { l: color.l.clamp(0.0, 1.0), c: color.c.max(0.0), h: mod360(color.h) };
    let mut lin = lab_to_linear(lch_to_lab(base));
    if !in_gamut(lin) {
        let (mut lo, mut hi) = (0.0, base.c);
        for _ in 0..18 {
            let mid = (lo + hi) / 2.0;
            if in_gamut(lab_to_linear(lch_to_lab(Oklch { c: mid, ..base }))) { lo = mid } else { hi = mid }
        }
        lin = lab_to_linear(lch_to_lab(Oklch { c: lo, ..base }));
    }
    lin.map(|v| js_round((to_gamma(v.clamp(0.0, 1.0)) * 255.0).clamp(0.0, 255.0)) as u8)
}
/// Nejvyšší sytost, kterou sRGB pro danou světlost a odstín unese.
pub fn max_chroma(l: f64, h: f64) -> f64 {
    let (mut lo, mut hi) = (0.0, 0.4);
    for _ in 0..16 {
        let mid = (lo + hi) / 2.0;
        if in_gamut(lab_to_linear(lch_to_lab(Oklch { l, c: mid, h }))) { lo = mid } else { hi = mid }
    }
    lo
}

// ---------- Harmonie ----------
pub fn harmony(c: Rgb, id: &str) -> Vec<Rgb> {
    let base = to_oklch(c);
    let steps: &[f64] = match id {
        "mono" => return [0.3, 0.45, 0.6, 0.75, 0.9].iter().map(|&l| from_oklch(Oklch { l, ..base })).collect(),
        "analog" => &[-30.0, 0.0, 30.0],
        "complement" => &[0.0, 180.0],
        "triad" => &[0.0, 120.0, 240.0],
        "tetrad" => &[0.0, 90.0, 180.0, 270.0],
        _ => &[0.0, 150.0, 210.0], // rozdělená doplňková
    };
    steps.iter().map(|&s| if s == 0.0 { c } else { from_oklch(Oklch { h: base.h + s, ..base }) }).collect()
}
/// Posun odstínu směrem k cíli, nejkratší cestou a nikdy za cíl.
fn towards(h: f64, target: f64, deg: f64) -> f64 {
    let diff = ((target - h + 540.0) % 360.0) - 180.0;
    let sign = if diff > 0.0 { 1.0 } else if diff < 0.0 { -1.0 } else { 0.0 };
    mod360(h + sign * diff.abs().min(deg))
}
/// Stupnice od stínu ke světlu: teplé světlo dělá studené stíny a naopak. Prostřední barva je zadaná.
pub fn shade_ramp(c: Rgb, warm: bool) -> Vec<Rgb> {
    const YELLOW: f64 = 90.0;
    const BLUE: f64 = 275.0;
    let base = to_oklch(c);
    let (light, dark) = if warm { (YELLOW, BLUE) } else { (BLUE, YELLOW) };
    (0..7)
        .map(|i| {
            if i == 3 {
                return c;
            }
            let t = (i as f64 - 3.0) / 3.0;
            let l = if t > 0.0 { base.l + (0.97 - base.l) * t * 0.8 } else { base.l + (base.l - 0.12) * t * 0.8 };
            let h = if base.c < 0.02 { base.h } else { towards(base.h, if t > 0.0 { light } else { dark }, t.abs() * 32.0) };
            from_oklch(Oklch { l, c: base.c * (1.0 - t.abs() * if t > 0.0 { 0.5 } else { 0.25 }), h })
        })
        .collect()
}
fn lab_to_rgb(p: Lab) -> Rgb {
    from_oklch(Oklch { l: p.l, c: p.a.hypot(p.b), h: p.b.atan2(p.a).to_degrees() })
}
/// Míchání v OKLab: modrá a žlutá nedají šeď, přechod zůstane čistý.
pub fn mix(a: Rgb, b: Rgb, t: f64) -> Rgb {
    let (x, y) = (rgb_to_lab(a), rgb_to_lab(b));
    lab_to_rgb(Lab { l: x.l + (y.l - x.l) * t, a: x.a + (y.a - x.a) * t, b: x.b + (y.b - x.b) * t })
}

// ---------- Kontrast a popis ----------
pub fn luminance(c: Rgb) -> f64 {
    let [r, g, b] = c.map(|v| to_linear(v as f64 / 255.0));
    0.2126 * r + 0.7152 * g + 0.0722 * b
}
/// Poměr kontrastu podle WCAG (1 až 21).
pub fn contrast(a: Rgb, b: Rgb) -> f64 {
    let (x, y) = (luminance(a), luminance(b));
    (x.max(y) + 0.05) / (x.min(y) + 0.05)
}
pub fn temperature(c: Rgb) -> &'static str {
    let Oklch { c, h, .. } = to_oklch(c);
    if c < 0.03 {
        "neutrální"
    } else if !(125.0..335.0).contains(&h) {
        "teplá"
    } else {
        "studená"
    }
}
pub fn describe(c: Rgb) -> String {
    const NAMES: [(f64, &str); 11] = [
        (12.0, "růžová"), (36.0, "červená"), (75.0, "oranžová"), (115.0, "žlutá"), (160.0, "zelená"), (200.0, "tyrkysová"),
        (235.0, "azurová"), (280.0, "modrá"), (320.0, "fialová"), (350.0, "purpurová"), (361.0, "růžová"),
    ];
    let Oklch { l, c, h } = to_oklch(c);
    if l < 0.12 {
        return "černá".into();
    }
    if l > 0.97 && c < 0.02 {
        return "bílá".into();
    }
    let tone = if l < 0.42 { "tmavě " } else if l > 0.82 { "světle " } else { "" };
    let name = if c < 0.025 { "šedá" } else { NAMES.iter().find(|(max, _)| h < *max).map_or("růžová", |(_, n)| n) };
    format!("{tone}{name}")
}

// ---------- Paleta z obrázku ----------
/// Hlavní barvy z RGBA dat: k-means v OKLab, seřazené od nejtmavší.
pub fn extract_palette(data: &[u8], count: usize) -> Vec<Rgb> {
    let step = (data.len() / 4 / 4000).max(1);
    let px: Vec<Lab> = data.chunks_exact(4).step_by(step).filter(|p| p[3] >= 128).map(|p| rgb_to_lab([p[0], p[1], p[2]])).collect();
    if px.is_empty() {
        return vec![];
    }
    let d = |p: &Lab, q: &Lab| (p.l - q.l).powi(2) + (p.a - q.a).powi(2) + (p.b - q.b).powi(2);
    // Začátek: vždy nejvzdálenější bod od už vybraných, takže výsledek je pro stejný obrázek stejný.
    let mut centers = vec![px[0]];
    while centers.len() < count {
        let (mut best, mut best_d) = (px[0], 0.0);
        for p in &px {
            let near = centers.iter().map(|c| d(p, c)).fold(f64::INFINITY, f64::min);
            if near > best_d {
                best_d = near;
                best = *p;
            }
        }
        if best_d < 0.0004 {
            break;
        }
        centers.push(best);
    }
    for _ in 0..8 {
        let mut sum = vec![(Lab::default(), 0.0); centers.len()];
        for p in &px {
            let mut k = 0;
            for j in 1..centers.len() {
                if d(p, &centers[j]) < d(p, &centers[k]) {
                    k = j;
                }
            }
            let s = &mut sum[k];
            s.0.l += p.l;
            s.0.a += p.a;
            s.0.b += p.b;
            s.1 += 1.0;
        }
        for (c, (s, n)) in centers.iter_mut().zip(sum) {
            if n > 0.0 {
                *c = Lab { l: s.l / n, a: s.a / n, b: s.b / n };
            }
        }
    }
    centers.sort_by(|p, q| p.l.total_cmp(&q.l));
    centers.into_iter().map(lab_to_rgb).collect()
}

/// Kruh barev: úhel = odstín, vzdálenost od středu = sytost. Nepředem násobené RGBA.
pub fn wheel(size: usize, light: f64) -> Vec<u8> {
    let r0 = size as f64 / 2.0;
    let limits: Vec<f64> = (0..72).map(|i| max_chroma(light, i as f64 * 5.0)).collect();
    let mut out = vec![0u8; size * size * 4];
    for y in 0..size {
        for x in 0..size {
            let (dx, dy) = (x as f64 + 0.5 - r0, r0 - y as f64 - 0.5);
            let r = dx.hypot(dy) / r0;
            if r > 1.0 {
                continue;
            }
            let hue = mod360(dy.atan2(dx).to_degrees());
            let i = (hue / 5.0) as usize % 72;
            let f = hue / 5.0 - i as f64;
            let c = from_oklch(Oklch { l: light, c: r * (limits[i] * (1.0 - f) + limits[(i + 1) % 72] * f), h: hue });
            out[(y * size + x) * 4..][..4].copy_from_slice(&[c[0], c[1], c[2], (255.0 * ((1.0 - r) * r0).min(1.0)) as u8]);
        }
    }
    out
}

/// Matice pro náhled barvosleposti (Machado 2009, plná síla), na lineární RGB.
pub const PROTAN: [f32; 9] = [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998];
pub const DEUTAN: [f32; 9] = [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881];
pub const TRITAN: [f32; 9] = [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039];
