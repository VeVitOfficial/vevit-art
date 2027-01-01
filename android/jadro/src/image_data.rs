//! Vložené obrázky (fotky, skeny): data URL z dokumentu a z ní rozbalené body.

use base64::{engine::general_purpose::STANDARD, Engine};
use std::sync::OnceLock;
use tiny_skia::{IntSize, Pixmap};

#[derive(Debug)]
pub struct Picture {
    pub src: String,
    /// Obrázek a jeho poloviční, čtvrtinové… zmenšeniny, aby oddálený nezrnil. Prázdné = nejde rozbalit.
    levels: OnceLock<Vec<Pixmap>>,
}

impl Picture {
    /// Jen vložená data: cizí adresa by prozradila, kdo a kdy kresbu otevřel.
    pub fn new(src: &str) -> Option<Picture> {
        ["png", "jpeg", "webp"]
            .iter()
            .any(|t| src.starts_with(&format!("data:image/{t};base64,")))
            .then(|| Picture { src: src.into(), levels: OnceLock::new() })
    }

    fn decode(&self) -> Option<Pixmap> {
        let bytes = STANDARD.decode(self.src.split_once(',')?.1).ok()?;
        let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes)).with_guessed_format().ok()?;
        let mut limits = image::Limits::default();
        limits.max_alloc = Some(256 << 20);
        reader.limits(limits);
        let img = reader.decode().ok()?.into_rgba8();
        let (w, h) = img.dimensions();
        let mut data = img.into_raw();
        for p in data.chunks_exact_mut(4) {
            let a = p[3] as u32;
            for c in &mut p[..3] {
                *c = ((*c as u32 * a + 127) / 255) as u8;
            }
        }
        Pixmap::from_vec(data, IntSize::from_wh(w, h)?)
    }

    /// Nejmenší zmenšenina, která má na dané měřítko (bodů obrazovky na bod obrázku) pořád dost bodů.
    pub fn level(&self, scale: f64) -> Option<&Pixmap> {
        let levels = self.levels.get_or_init(|| {
            let mut all: Vec<Pixmap> = self.decode().into_iter().collect();
            while let Some(next) = all.last().and_then(half) {
                all.push(next);
            }
            all
        });
        let i = if scale < 1.0 { (-scale.max(1e-6).log2()).floor() as usize } else { 0 };
        levels.get(i.min(levels.len().saturating_sub(1)))
    }
    pub fn size(&self) -> Option<(u32, u32)> {
        self.level(1.0).map(|p| (p.width(), p.height()))
    }
}

fn half(p: &Pixmap) -> Option<Pixmap> {
    let (w, h) = (p.width() as usize, p.height() as usize);
    if w < 32 || h < 32 {
        return None;
    }
    let (nw, nh) = (w / 2, h / 2);
    let mut out = Pixmap::new(nw as u32, nh as u32)?;
    let src = p.data();
    for (y, row) in out.data_mut().chunks_exact_mut(nw * 4).enumerate() {
        for (x, q) in row.chunks_exact_mut(4).enumerate() {
            let at = (y * 2 * w + x * 2) * 4;
            for c in 0..4 {
                let sum = src[at + c] as u32 + src[at + 4 + c] as u32 + src[at + w * 4 + c] as u32 + src[at + w * 4 + 4 + c] as u32;
                q[c] = ((sum + 2) / 4) as u8;
            }
        }
    }
    Some(out)
}
