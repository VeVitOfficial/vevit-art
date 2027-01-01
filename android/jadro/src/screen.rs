//! Převod hotového obrazu do okna displeje: kopie změněné části, posunutý náhled při gestu
//! a filtry pro kontrolu obrazu. Filtry mění jen to, co je vidět, kresba zůstává.

use crate::canvas::{bands, Area};
use crate::color::{Rgb, DEUTAN, PROTAN, TRITAN};
use crate::geometry::{invert, Mat};
use serde::Deserialize;
use std::sync::LazyLock;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Look {
    #[default]
    None,
    Values,
    Tones,
    Squint,
    Protan,
    Deutan,
    Tritan,
}
impl Look {
    /// Rozostření v dp (směrodatná odchylka).
    fn blur(self) -> f64 {
        match self {
            Look::Squint => 7.0,
            Look::Tones => 2.0,
            _ => 0.0,
        }
    }
}

static LINEAR: LazyLock<[f32; 256]> = LazyLock::new(|| {
    std::array::from_fn(|i| {
        let v = i as f32 / 255.0;
        if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
    })
});
const GAMMA_STEPS: usize = 4095;
static GAMMA: LazyLock<Vec<u8>> = LazyLock::new(|| {
    (0..=GAMMA_STEPS)
        .map(|i| {
            let v = i as f32 / GAMMA_STEPS as f32;
            ((if v <= 0.0031308 { 12.92 * v } else { 1.055 * v.powf(1.0 / 2.4) - 0.055 }) * 255.0).round() as u8
        })
        .collect()
});

fn apply_look(row: &mut [u8], look: Look) {
    let gamma = |v: f32| GAMMA[(v.clamp(0.0, 1.0) * GAMMA_STEPS as f32 + 0.5) as usize];
    let matrix = match look {
        Look::None | Look::Squint => return,
        Look::Tones => {
            for p in row.chunks_exact_mut(4) {
                let v = (54 * p[0] as u32 + 183 * p[1] as u32 + 19 * p[2] as u32) >> 8;
                let t = if v < 64 { 31 } else if v < 191 { 128 } else { 237 };
                p[..3].fill(t);
            }
            return;
        }
        Look::Values => [[0.2126, 0.7152, 0.0722]; 3],
        Look::Protan | Look::Deutan | Look::Tritan => {
            let m = match look {
                Look::Protan => PROTAN,
                Look::Deutan => DEUTAN,
                _ => TRITAN,
            };
            [[m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], m[8]]]
        }
    };
    let linear = &*LINEAR;
    for p in row.chunks_exact_mut(4) {
        let c = [linear[p[0] as usize], linear[p[1] as usize], linear[p[2] as usize]];
        for (v, m) in p.iter_mut().zip(&matrix) {
            *v = gamma(c[0] * m[0] + c[1] * m[1] + c[2] * m[2]);
        }
    }
}

/// Zmenšená a rozostřená kopie obrazu.
#[derive(Default)]
struct Blurred {
    px: Vec<u8>,
    w: usize,
    h: usize,
    factor: usize,
}
impl Blurred {
    fn new(frame: &[u8], w: usize, h: usize, sigma: f64) -> Blurred {
        let factor = ((sigma / 2.0) as usize).clamp(1, 16).min(w.min(h).max(1));
        let (nw, nh) = (w / factor, h / factor);
        let mut px = vec![255u8; nw * nh * 4];
        let all = Area { x0: 0, y0: 0, x1: nw, y1: nh };
        bands(&mut px, nw, all, |rows, y, _| {
            for (r, line) in rows.chunks_exact_mut(nw * 4).enumerate() {
                for (x, q) in line.chunks_exact_mut(4).enumerate() {
                    let mut sum = [0u32; 3];
                    for dy in 0..factor {
                        let at = (((y + r) * factor + dy) * w + x * factor) * 4;
                        for p in frame[at..at + factor * 4].chunks_exact(4) {
                            (0..3).for_each(|c| sum[c] += p[c] as u32);
                        }
                    }
                    (0..3).for_each(|c| q[c] = (sum[c] / (factor * factor) as u32) as u8);
                }
            }
        });
        // Tři průchody klouzavým průměrem dají skoro přesně Gaussovo rozostření.
        let s = sigma / factor as f64;
        let radius = (((4.0 * s * s + 1.0).sqrt() - 1.0) / 2.0).round() as usize;
        if radius > 0 {
            for _ in 0..3 {
                px = box_rows(&px, nw, nh, radius);
                px = box_rows(&px, nh, nw, radius);
            }
        }
        Blurred { px, w: nw, h: nh, factor }
    }
}
/// Průměr po řádcích s výstupem otočeným o řádky a sloupce: dvě volání rozostří oba směry.
fn box_rows(src: &[u8], w: usize, h: usize, r: usize) -> Vec<u8> {
    let mut out = vec![255u8; src.len()];
    let n = (2 * r + 1) as u32;
    for (y, line) in src.chunks_exact(w * 4).enumerate() {
        for c in 0..3 {
            let at = |i: isize| line[i.clamp(0, w as isize - 1) as usize * 4 + c] as u32;
            let mut sum: u32 = (-(r as isize)..=r as isize).map(at).sum();
            for x in 0..w {
                out[(x * h + y) * 4 + c] = ((sum + n / 2) / n) as u8;
                sum = sum + at((x + r + 1) as isize) - at(x as isize - r as isize);
            }
        }
    }
    out
}

/// Odkud se obraz bere a co se s ním cestou na displej stane.
#[derive(Default)]
pub struct Screen {
    pub look: Look,
    blurred: Option<Blurred>,
}
impl Screen {
    pub fn with_look(look: Look) -> Screen {
        Screen { look, blurred: None }
    }
    /// Obraz se změnil, rozostřená kopie už neplatí.
    pub fn changed(&mut self) {
        self.blurred = None;
    }
    /// Filtr s rozostřením přenáší změnu i do okolí, musí se překreslit všechno.
    pub fn needs_all(&self) -> bool {
        self.look.blur() > 0.0
    }

    /// Zapíše část `a` do okna s řádkem `stride` bodů. `moved` = posun hotového obrazu při gestu.
    #[allow(clippy::too_many_arguments)]
    pub fn write(&mut self, frame: &[u8], w: usize, h: usize, ratio: f64, bg: Rgb, moved: Option<&Mat>, out: &mut [u8], stride: usize, a: Area) {
        let sigma = self.look.blur() * ratio;
        if sigma > 0.0 && self.blurred.is_none() {
            self.blurred = Some(Blurred::new(frame, w, h, sigma));
        }
        let look = self.look;
        let small = self.blurred.as_ref().filter(|_| sigma > 0.0);
        let (src, sw, sh, k) = small.map_or((frame, w, h, 1.0), |b| (&b.px[..], b.w, b.h, 1.0 / b.factor as f64));
        let direct = moved.is_none() && small.is_none();
        let back = moved.map_or([1.0, 0.0, 0.0, 1.0, 0.0, 0.0], invert).map(|v| v * k);
        bands(out, stride, a, |rows, y0, _| {
            for (r, line) in rows.chunks_mut(stride * 4).enumerate() {
                let y = y0 + r;
                let Some(line) = line.get_mut(a.x0 * 4..a.x1 * 4) else { continue };
                if direct {
                    line.copy_from_slice(&frame[(y * w + a.x0) * 4..(y * w + a.x1) * 4]);
                } else {
                    sample(src, sw, sh, &back, moved.is_some().then_some(bg), a.x0, y, line);
                }
                apply_look(line, look);
            }
        });
    }
}

/// Jeden řádek z obrazu přes matici, s lineárním prolnutím sousedních bodů. Mimo obraz je `bg`.
#[allow(clippy::too_many_arguments)]
fn sample(src: &[u8], w: usize, h: usize, m: &Mat, bg: Option<Rgb>, x0: usize, y: usize, line: &mut [u8]) {
    const ONE: f64 = 65536.0;
    let (px, py) = (x0 as f64 + 0.5, y as f64 + 0.5);
    let mut u = ((m[0] * px + m[2] * py + m[4] - 0.5) * ONE) as i64;
    let mut v = ((m[1] * px + m[3] * py + m[5] - 0.5) * ONE) as i64;
    let (du, dv) = ((m[0] * ONE) as i64, (m[1] * ONE) as i64);
    let (mx, my) = (w as i64 - 1, h as i64 - 1);
    for q in line.chunks_exact_mut(4) {
        let (ix, iy) = (u >> 16, v >> 16);
        let (fx, fy) = (((u >> 8) & 255) as u32, ((v >> 8) & 255) as u32);
        u += du;
        v += dv;
        if let (Some(c), true) = (bg, ix < -1 || iy < -1 || ix > mx || iy > my) {
            q.copy_from_slice(&[c[0], c[1], c[2], 255]);
            continue;
        }
        let (xa, xb) = (ix.clamp(0, mx) as usize, (ix + 1).clamp(0, mx) as usize);
        let (ya, yb) = (iy.clamp(0, my) as usize, (iy + 1).clamp(0, my) as usize);
        let (a, b, c, d) = ((ya * w + xa) * 4, (ya * w + xb) * 4, (yb * w + xa) * 4, (yb * w + xb) * 4);
        for k in 0..3 {
            let top = src[a + k] as u32 * (256 - fx) + src[b + k] as u32 * fx;
            let low = src[c + k] as u32 * (256 - fx) + src[d + k] as u32 * fx;
            q[k] = ((top * (256 - fy) + low * fy + 32768) >> 16) as u8;
        }
        q[3] = 255;
    }
}
