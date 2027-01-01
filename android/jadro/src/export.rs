//! Výstupy z kresby: obrázek, SVG, PSD s vrstvami, údaje o autorovi v PNG a časosběr.

use crate::brush::{draw_item, outline_into, polygon_into, prepare, Sink, Target};
use crate::canvas::{blend, strips, touching, Area, Live, Renderer};
use crate::color::to_hex;
use crate::doc::{Blend, Brush, Doc, Item, Kind, Stroke};
use crate::geometry::*;
use std::fmt::Write as _;
use std::io::{self, Write};
use std::sync::Arc;

const PAD: f64 = 24.0;
/// Větší obrázek nezvládne řada mobilních aplikací, do kterých se posílá.
const MAX_EDGE: f64 = 8192.0;
const MAX_PIXELS: f64 = 16_000_000.0;

pub fn export_box(doc: &Doc) -> Option<Rect> {
    doc.content_box().map(|b| b.pad(PAD))
}
/// Rozměry výstupu v bodech pro požadované zvětšení.
pub fn export_size(b: &Rect, scale: f64) -> (usize, usize) {
    let (w, h) = (b.w().max(1e-6), b.h().max(1e-6));
    let s = scale.min(MAX_EDGE / w).min(MAX_EDGE / h).min((MAX_PIXELS / (w * h)).sqrt());
    let px = |v: f64| (v * s).round().max(1.0) as usize;
    (px(w), px(h))
}
fn fit(b: &Rect, w: usize) -> Mat {
    let k = w as f64 / b.w().max(1e-6);
    [k, 0.0, 0.0, k, -b.x0 * k, -b.y0 * k]
}

/// Celá kresba do předem násobeného RGBA. `layers` vybírá vrstvy, `paper` přidá barvu papíru.
fn paint(doc: &Doc, b: &Rect, w: usize, h: usize, paper: bool, only: Option<&str>) -> Vec<u8> {
    let mut out = vec![0u8; w * h * 4];
    let m = fit(b, w);
    let all = Area { x0: 0, y0: 0, x1: w, y1: h };
    let layers: Vec<(Vec<Arc<Item>>, f64, Blend)> = doc
        .layers
        .iter()
        .filter(|l| only.map_or(l.visible, |id| *l.id == *id))
        // Samostatná vrstva (PSD) jde ven čistá, krytí a prolnutí si nese v záhlaví.
        .map(|l| (doc.items.iter().filter(|i| i.layer == l.id).cloned().collect(), if only.is_some() { 1.0 } else { l.opacity }, if only.is_some() { Blend::SourceOver } else { l.blend }))
        .collect();
    strips(&mut out, w, all, |rows, y, n| {
        if paper {
            rows.chunks_exact_mut(4).for_each(|p| p.copy_from_slice(&[doc.bg[0], doc.bg[1], doc.bg[2], 255]));
        }
        let mut tmp = vec![0u8; rows.len()];
        for (items, opacity, mode) in &layers {
            tmp.fill(0);
            let mut t = Target { data: &mut tmp, w, h: n, ox: 0, oy: y };
            touching(items, &m, y..y + n, all).for_each(|i| draw_item(&mut t, i, &m));
            blend(rows, &tmp, w, n, *opacity, *mode);
        }
    });
    out
}
pub fn render_image(doc: &Doc, w: usize, h: usize, transparent: bool) -> Option<Vec<u8>> {
    Some(paint(doc, &export_box(doc)?, w, h, !transparent, None))
}

// ---------- SVG ----------
struct Svg(String);
fn f(v: f64) -> f64 {
    let r = js_round(v * 100.0) / 100.0;
    if r == 0.0 { 0.0 } else { r }
}
impl Sink for Svg {
    fn polygon(&mut self, pts: &[(f64, f64)]) {
        for (i, p) in pts.iter().enumerate() {
            let _ = write!(self.0, "{}{} {}", if i == 0 { 'M' } else { 'L' }, f(p.0), f(p.1));
        }
        self.0.push('z');
    }
    fn circle(&mut self, x: f64, y: f64, r: f64) {
        let (r, d) = (f(r), f(2.0 * r));
        let _ = write!(self.0, "M{} {}a{r} {r} 0 1 1 {} 0a{r} {r} 0 1 1 {d} 0z", f(x) + r, f(y), -d);
    }
}
fn escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

/// Každá vrstva je skupina, guma maska. Zrno tužky a měkký okraj airbrushe vektor neumí, zůstane tvar.
pub fn render_svg(doc: &Doc, transparent: bool) -> Option<String> {
    let b = export_box(doc)?;
    let (x, y, w, h) = (f(b.x0), f(b.y0), f(b.w()), f(b.h()));
    let rect = |fill: &str| format!(r#"<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}"/>"#);
    let shape = |s: &Stroke| {
        let mut out = Svg(String::new());
        if s.brush == Brush::Fill {
            polygon_into(&mut out, &s.points, &IDENTITY);
        } else {
            let points = match s.brush {
                // Tužka a airbrush mají body hustě kvůli zrnu a otiskům, tvaru stačí hladká čára.
                Brush::Pencil | Brush::Air => simplify(&prepare(s, false), (s.size * 0.02).max(1e-4)),
                _ => prepare(s, false),
            };
            // Posun o roh kresby: obrys vynechává jen to, co je mimo plochu, a tady má být všechno.
            let all = points_box(&points, s.size * s.brush.spread());
            let (dx, dy) = (-all.x0, -all.y0);
            let mut moved = Shifted { to: &mut out, dx: all.x0, dy: all.y0 };
            outline_into(&mut moved, &points, s, &[1.0, 0.0, 0.0, 1.0, dx, dy], all.w(), all.h(), (s.size * 0.004).min(0.05));
        }
        out.0
    };
    let (mut defs, mut body, mut masks) = (String::new(), String::new(), 0);
    for l in doc.layers.iter().filter(|l| l.visible) {
        let mut group = String::new();
        for it in doc.items.iter().filter(|i| i.layer == l.id) {
            match &it.kind {
                Kind::Picture { data, w, h, m } => {
                    let _ = write!(
                        group,
                        r#"<image href="{}" width="{}" height="{}" preserveAspectRatio="none" opacity="{}" transform="matrix({} {} {} {} {} {})"/>"#,
                        escape(&data.src), f(*w), f(*h), f(it.opacity), m[0], m[1], m[2], m[3], m[4], m[5]
                    );
                }
                Kind::Stroke(s) if s.brush == Brush::Eraser => {
                    masks += 1;
                    let _ = write!(
                        defs,
                        r##"<mask id="m{masks}" maskUnits="userSpaceOnUse" x="{x}" y="{y}" width="{w}" height="{h}">{}<path d="{}" fill="#000" fill-opacity="{}"/></mask>"##,
                        rect("#fff"), shape(s), f(it.opacity)
                    );
                    group = format!(r#"<g mask="url(#m{masks})">{group}</g>"#);
                }
                Kind::Stroke(s) => {
                    let o = it.opacity
                        * match s.brush {
                            Brush::Water => 0.45,
                            Brush::Pencil | Brush::Air => 0.7,
                            _ => 1.0,
                        };
                    let style = if s.brush == Brush::Marker { r#" style="mix-blend-mode:multiply""# } else { "" };
                    let _ = write!(group, r#"<path d="{}" fill="{}" fill-opacity="{}"{style}/>"#, shape(s), to_hex(s.color), f(o));
                }
            }
        }
        let mode = if l.blend == Blend::SourceOver { String::new() } else { format!("mix-blend-mode:{};", l.blend.css()) };
        let _ = write!(body, r#"<g opacity="{}" style="{mode}isolation:isolate"><title>{}</title>{group}</g>"#, f(l.opacity), escape(&l.name));
    }
    let paper = if transparent { String::new() } else { rect(&to_hex(doc.bg)) };
    Some(format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" width="{w}" height="{h}"><title>{}</title><defs>{defs}</defs>{paper}{body}</svg>"#,
        escape(&doc.title)
    ))
}
struct Shifted<'a> {
    to: &'a mut Svg,
    dx: f64,
    dy: f64,
}
impl Sink for Shifted<'_> {
    fn polygon(&mut self, pts: &[(f64, f64)]) {
        let moved: Vec<(f64, f64)> = pts.iter().map(|p| (p.0 + self.dx, p.1 + self.dy)).collect();
        self.to.polygon(&moved);
    }
    fn circle(&mut self, x: f64, y: f64, r: f64) {
        self.to.circle(x + self.dx, y + self.dy, r);
    }
}

// ---------- PSD ----------
/// Komprese PackBits: opakované bajty jako dvojice, ostatní opsané.
pub fn pack_bits(row: &[u8], out: &mut Vec<u8>) {
    let mut i = 0;
    while i < row.len() {
        let run = row[i..].iter().take(128).take_while(|v| **v == row[i]).count();
        if run >= 3 {
            out.extend_from_slice(&[(1 - run as i32) as i8 as u8, row[i]]);
            i += run;
            continue;
        }
        let start = i;
        while i < row.len() && i - start < 128 && !(i + 2 < row.len() && row[i] == row[i + 1] && row[i] == row[i + 2]) {
            i += 1;
        }
        out.push((i - start - 1) as u8);
        out.extend_from_slice(&row[start..i]);
    }
}
/// Jeden kanál obrazu po řádcích: délky řádků a zabalená data.
fn channel(px: &[u8], w: usize, c: usize) -> (Vec<u8>, Vec<u8>) {
    let (mut sizes, mut data) = (vec![], vec![]);
    let mut row = vec![0u8; w];
    for line in px.chunks_exact(w * 4) {
        row.iter_mut().zip(line.chunks_exact(4)).for_each(|(v, p)| *v = p[c]);
        let before = data.len();
        pack_bits(&row, &mut data);
        sizes.extend_from_slice(&((data.len() - before) as u16).to_be_bytes());
    }
    (sizes, data)
}
fn unmultiply(px: &mut [u8]) {
    for p in px.chunks_exact_mut(4).filter(|p| p[3] > 0 && p[3] < 255) {
        let a = p[3] as u32;
        p[..3].iter_mut().for_each(|c| *c = ((*c as u32 * 255 + a / 2) / a).min(255) as u8);
    }
}

/// PSD s vrstvami pro Photoshop, Procreate, Clip Studio i Kritu.
pub fn write_psd(doc: &Doc, scale: f64, out: &mut impl Write) -> io::Result<()> {
    let b = export_box(doc).ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "prázdné plátno"))?;
    let (w, h) = export_size(&b, scale);
    let (wu, hu) = (w as u32, h as u32);

    let (mut records, mut pixels) = (vec![], vec![]);
    let mut add = |name: &str, opacity: f64, hidden: bool, mode: &[u8; 4], mut px: Vec<u8>| {
        unmultiply(&mut px);
        for v in [0, 0, hu, wu] {
            records.extend_from_slice(&v.to_be_bytes());
        }
        records.extend_from_slice(&4u16.to_be_bytes());
        for (id, c) in [(-1i16, 3), (0, 0), (1, 1), (2, 2)] {
            let (sizes, data) = channel(&px, w, c);
            records.extend_from_slice(&id.to_be_bytes());
            records.extend_from_slice(&((2 + sizes.len() + data.len()) as u32).to_be_bytes());
            pixels.extend_from_slice(&1u16.to_be_bytes());
            pixels.extend_from_slice(&sizes);
            pixels.extend_from_slice(&data);
        }
        records.extend_from_slice(b"8BIM");
        records.extend_from_slice(mode);
        records.extend_from_slice(&[(opacity * 255.0).round() as u8, 0, if hidden { 2 } else { 0 }, 0]);
        // Starší programy čtou jméno v ASCII, ostatní blok „luni“ s celou češtinou.
        let plain: Vec<u8> = name.chars().map(|c| if c.is_ascii() { c as u8 } else { b'_' }).take(255).collect();
        let mut extra = vec![0u8; 8];
        extra.push(plain.len() as u8);
        extra.extend_from_slice(&plain);
        while !extra.len().is_multiple_of(4) {
            extra.push(0);
        }
        let units: Vec<u16> = name.encode_utf16().collect();
        let mut luni = (units.len() as u32).to_be_bytes().to_vec();
        units.iter().for_each(|u| luni.extend_from_slice(&u.to_be_bytes()));
        while !luni.len().is_multiple_of(4) {
            luni.push(0);
        }
        extra.extend_from_slice(b"8BIMluni");
        extra.extend_from_slice(&(luni.len() as u32).to_be_bytes());
        extra.extend_from_slice(&luni);
        records.extend_from_slice(&(extra.len() as u32).to_be_bytes());
        records.extend_from_slice(&extra);
    };
    add("Papír", 1.0, false, b"norm", [doc.bg[0], doc.bg[1], doc.bg[2], 255].repeat(w * h));
    for l in &doc.layers {
        let mode = match l.blend {
            Blend::SourceOver => b"norm",
            Blend::Multiply => b"mul ",
            Blend::Screen => b"scrn",
            Blend::Overlay => b"over",
            Blend::SoftLight => b"sLit",
            Blend::ColorDodge => b"div ",
            Blend::Luminosity => b"lum ",
            Blend::Color => b"colr",
        };
        add(&l.name, l.opacity, !l.visible, mode, paint(doc, &b, w, h, false, Some(&l.id)));
    }

    out.write_all(b"8BPS\0\x01\0\0\0\0\0\0\0\x03")?;
    out.write_all(&hu.to_be_bytes())?;
    out.write_all(&wu.to_be_bytes())?;
    out.write_all(&[0, 8, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0])?; // 8 bitů, RGB, bez palety a zdrojů
    let pad = (2 + records.len() + pixels.len()) % 2;
    let info = (2 + records.len() + pixels.len() + pad) as u32;
    out.write_all(&(info + 8).to_be_bytes())?;
    out.write_all(&info.to_be_bytes())?;
    out.write_all(&(doc.layers.len() as i16 + 1).to_be_bytes())?;
    out.write_all(&records)?;
    out.write_all(&pixels)?;
    out.write_all(&[0u8; 5][..pad + 4])?; // zarovnání a prázdná společná maska
    drop((records, pixels));
    let merged = paint(doc, &b, w, h, true, None);
    let parts = [0, 1, 2].map(|c| channel(&merged, w, c));
    out.write_all(&1u16.to_be_bytes())?;
    parts.iter().try_for_each(|(sizes, _)| out.write_all(sizes))?;
    parts.iter().try_for_each(|(_, data)| out.write_all(data))
}

// ---------- PNG: autor a zákaz vytěžování pro AI ----------
pub fn crc32(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(!0u32, |mut c, b| {
        c ^= *b as u32;
        (0..8).for_each(|_| c = if c & 1 != 0 { 0xedb88320 ^ (c >> 1) } else { c >> 1 });
        c
    })
}
/// Stejná metadata XMP, jaká web vkládá do všech děl (`lib/artwork-xmp.ts`).
pub fn build_xmp(artist: &str, year: i32) -> String {
    let a = escape(artist);
    let rights = format!("© {year} {a}. Všechna práva vyhrazena. Použití pro trénování AI a vytěžování dat je zakázáno.");
    format!(
        r#"<?xpacket begin="{bom}" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
        xmlns:dc="http://purl.org/dc/elements/1.1/"
        xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"
        xmlns:plus="http://ns.useplus.org/ldf/xmp/1.0/">
      <dc:creator><rdf:Seq><rdf:li>{a}</rdf:li></rdf:Seq></dc:creator>
      <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">{rights}</rdf:li></rdf:Alt></dc:rights>
      <xmpRights:Marked>True</xmpRights:Marked>
      <xmpRights:WebStatement>https://vevit.art/ai-policy</xmpRights:WebStatement>
      <xmpRights:UsageTerms><rdf:Alt><rdf:li xml:lang="x-default">{rights}</rdf:li></rdf:Alt></xmpRights:UsageTerms>
      <plus:DataMining>http://ns.useplus.org/ldf/vocab/DMI-PROHIBITED</plus:DataMining>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>"#,
        bom = '\u{feff}'
    )
}
/// Blok iTXt hned za hlavičkou IHDR, kde ho čtou Photoshop i exiftool.
pub fn png_with_xmp(png: &[u8], xmp: &str) -> Option<Vec<u8>> {
    const HEAD: usize = 33; // podpis 8 + IHDR 25
    if png.len() < HEAD || !png.starts_with(b"\x89PNG\r\n\x1a\n") {
        return None;
    }
    let mut body = b"iTXtXML:com.adobe.xmp\0\0\0\0\0".to_vec();
    body.extend_from_slice(xmp.as_bytes());
    let mut out = Vec::with_capacity(png.len() + body.len() + 8);
    out.extend_from_slice(&png[..HEAD]);
    out.extend_from_slice(&((body.len() - 4) as u32).to_be_bytes());
    out.extend_from_slice(&body);
    out.extend_from_slice(&crc32(&body).to_be_bytes());
    out.extend_from_slice(&png[HEAD..]);
    Some(out)
}

// ---------- Časosběr ----------
/// Kresba znovu tah po tahu v pořadí, jak vznikala. Smazané a vrácené kroky v ní nejsou.
pub struct Film {
    doc: Doc,
    all: Arc<Vec<Arc<Item>>>,
    /// Pořadí prvků podle času a kolik „práce“ je do nich včetně.
    order: Vec<(usize, usize)>,
    shown: Vec<bool>,
    count: usize,
    view: Mat,
    renderer: Renderer,
}
impl Film {
    pub fn new(doc: &Doc, edge: usize) -> Option<Film> {
        let b = export_box(doc)?;
        let k = edge as f64 / b.w().max(b.h());
        let even = |v: f64| ((v * k / 2.0).round() as usize * 2).max(2); // kodeky chtějí sudé rozměry
        let (w, h) = (even(b.w()), even(b.h()));
        let mut order: Vec<usize> = (0..doc.items.len()).collect();
        order.sort_by(|a, b| doc.items[*a].time.total_cmp(&doc.items[*b].time));
        let mut sum = 0;
        let order = order
            .into_iter()
            .map(|i| {
                sum += doc.items[i].stroke().map_or(40, |s| s.points.len());
                (i, sum)
            })
            .collect();
        let mut renderer = Renderer::new();
        renderer.resize(w as f64, h as f64, 1.0);
        let all = doc.items.clone();
        Some(Film { doc: Doc { items: Arc::default(), ..doc.clone() }, shown: vec![false; all.len()], all, order, count: 0, view: fit(&b, w), renderer })
    }
    pub fn size(&self) -> (usize, usize) {
        (self.renderer.w, self.renderer.h)
    }
    /// Snímek v čase `part` (0–1) jako neprůhledné RGBA.
    pub fn frame(&mut self, part: f64) -> &[u8] {
        let total = self.order.last().map_or(0, |o| o.1);
        let before = self.count;
        while let Some(&(i, sum)) = self.order.get(self.count) {
            let start = sum - self.all[i].stroke().map_or(40, |s| s.points.len());
            if part < 1.0 && start as f64 >= part * total as f64 {
                break;
            }
            self.shown[i] = true;
            self.count += 1;
        }
        if self.count != before {
            // Pořadí v dokumentu rozhoduje, co je nahoře; čas jen o tom, kdy se tah objeví.
            self.doc.items = Arc::new(self.all.iter().zip(&self.shown).filter(|(_, s)| **s).map(|(i, _)| i.clone()).collect());
        }
        self.renderer.paint(&self.doc, &self.view, &Live::default());
        &self.renderer.frame
    }
}

/// Jedna rovina obrazu YUV 4:2:0, jak ji poskytne kodek: krok řádku a krok bodu.
pub struct Plane<'a> {
    pub data: &'a mut [u8],
    pub row: usize,
    pub step: usize,
}
/// RGBA → YUV 4:2:0 podle BT.709 v omezeném rozsahu. Barevnost je průměr čtveřice bodů.
pub fn to_yuv(px: &[u8], w: usize, h: usize, y: Plane, u: Plane, v: Plane) {
    for (r, line) in px.chunks_exact(w * 4).take(h).enumerate() {
        for (c, p) in line.chunks_exact(4).enumerate() {
            let (r0, g, b) = (p[0] as i32, p[1] as i32, p[2] as i32);
            if let Some(q) = y.data.get_mut(r * y.row + c * y.step) {
                *q = (16 + ((47 * r0 + 157 * g + 16 * b + 128) >> 8)) as u8;
            }
        }
    }
    for r in 0..h / 2 {
        for c in 0..w / 2 {
            let (mut s0, mut s1, mut s2) = (0, 0, 0);
            for (dy, dx) in [(0, 0), (0, 1), (1, 0), (1, 1)] {
                let at = ((r * 2 + dy) * w + c * 2 + dx) * 4;
                s0 += px[at] as i32;
                s1 += px[at + 1] as i32;
                s2 += px[at + 2] as i32;
            }
            if let Some(q) = u.data.get_mut(r * u.row + c * u.step) {
                *q = (128 + ((-26 * s0 - 86 * s1 + 112 * s2 + 512) >> 10)) as u8;
            }
            if let Some(q) = v.data.get_mut(r * v.row + c * v.step) {
                *q = (128 + ((112 * s0 - 102 * s1 - 10 * s2 + 512) >> 10)) as u8;
            }
        }
    }
}
