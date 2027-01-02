//! Chování plátna: kreslení, gesta, historie, vrstvy, výběr a výstupy.

use atelier_jadro::canvas::{Live, Renderer};
use atelier_jadro::doc::*;
use atelier_jadro::engine::*;
use atelier_jadro::export::*;
use atelier_jadro::screen::{Look, Screen};
use serde_json::json;
use std::sync::Arc;

const W: f64 = 400.0;
const H: f64 = 300.0;

struct Desk {
    e: Engine,
    now: f64,
}
impl Desk {
    fn new() -> Desk {
        let mut e = Engine::new(Doc::new("Test"), Settings::default());
        e.resize(W, H, 1.5, 0.0);
        e.render();
        Desk { e, now: 1000.0 }
    }
    fn sample(&mut self, x: f64, y: f64, p: f64) -> Sample {
        self.now += 8.0;
        Sample { x, y, pressure: p, tilt: 0.0, time: self.now }
    }
    fn send(&mut self, phase: Phase, kind: Pointer, id: i32, buttons: u32, x: f64, y: f64) {
        let s = self.sample(x, y, 0.6);
        self.e.pointer(phase, kind, id, buttons, &[s]);
    }
    /// Tah perem po úsečkách, po každém bodu se kreslí snímek.
    fn stroke(&mut self, pts: &[(f64, f64)]) {
        self.drag(Pointer::Pen, 0, pts);
    }
    fn drag(&mut self, kind: Pointer, buttons: u32, pts: &[(f64, f64)]) {
        self.send(Phase::Down, kind, 1, buttons, pts[0].0, pts[0].1);
        for w in pts.windows(2) {
            for i in 1..=12 {
                let t = i as f64 / 12.0;
                self.send(Phase::Move, kind, 1, buttons, w[0].0 + (w[1].0 - w[0].0) * t, w[0].1 + (w[1].1 - w[0].1) * t);
                self.e.render();
            }
        }
        let end = pts[pts.len() - 1];
        self.send(Phase::Up, kind, 1, buttons, end.0, end.1);
        self.e.render();
    }
    fn run(&mut self, v: serde_json::Value) {
        let c: Command = serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"));
        self.e.run(c, self.now);
        self.e.render();
    }
    fn count(&self) -> usize {
        self.e.doc.items.len()
    }
    fn pixel(&self, x: f64, y: f64) -> [u8; 3] {
        self.e.renderer.pick(x, y)
    }
    /// Postupně dokreslovaný obraz se musí rovnat obrazu nakreslenému najednou.
    #[track_caller]
    fn check_frame(&mut self, what: &str) {
        self.now += 1000.0;
        self.e.tick(self.now);
        self.e.render();
        let mut fresh = Renderer::new();
        fresh.resize(W, H, 1.5);
        fresh.paint(&self.e.doc, &self.e.matrix(), &Live::default());
        // Hrany se vzorkují 4× 4 body, posun výřezu proto smí na hraně změnit jednotlivé body o pár stupňů.
        // Chyba v překreslování by nechala celé souvislé plochy nebo kusy tahů.
        let off = |limit: u8| self.e.renderer.frame.chunks_exact(4).zip(fresh.frame.chunks_exact(4)).filter(|(a, b)| a.iter().zip(*b).any(|(x, y)| x.abs_diff(*y) > limit)).count();

        assert!(off(2) < 400 && off(60) < 10, "{what}: liší se {} bodů, výrazně {}", off(2), off(60));
    }
}

#[test]
fn tah_perem_se_nakresli_ulozi_a_jde_vratit() {
    let mut d = Desk::new();
    d.stroke(&[(50.0, 150.0), (350.0, 150.0)]);
    assert_eq!(d.count(), 1);
    assert!(d.pixel(200.0, 150.0)[0] < 60, "čára je vidět");
    assert!(d.e.pen_seen);
    d.check_frame("po tahu");
    d.run(json!({"do": "undo"}));
    assert_eq!((d.count(), d.pixel(200.0, 150.0)), (0, [255; 3]));
    d.run(json!({"do": "redo"}));
    assert_eq!(d.count(), 1);
    d.check_frame("po návratu");
}

#[test]
fn prubezne_kresleni_se_rovna_prekresleni_cele_kresby() {
    let mut d = Desk::new();
    let tools = ["pen", "pencil", "ink", "marker", "water", "air", "fill", "eraser"];
    for (i, t) in tools.iter().enumerate() {
        let y = 40.0 + 25.0 * i as f64;
        d.run(json!({"do": "tool", "tool": t}));
        d.run(json!({"do": "color", "color": format!("#{:02x}60{:02x}", 30 * i, 250 - 30 * i)}));
        d.stroke(&[(30.0, y), (200.0, y + 60.0), (360.0, y - 10.0), (300.0, y + 40.0)]);
        d.check_frame(t);
    }
    let id = d.e.doc.layers[1].id.to_string();
    for blend in ["multiply", "screen", "overlay", "soft-light", "color-dodge", "luminosity", "color"] {
        d.run(json!({"do": "updateLayer", "id": id, "blend": blend, "opacity": 0.6}));
        d.run(json!({"do": "tool", "tool": "pen"}));
        d.stroke(&[(20.0, 20.0), (380.0, 280.0)]);
        d.check_frame(blend);
    }
    d.run(json!({"do": "symmetry", "kind": "radial", "n": 5}));
    d.stroke(&[(210.0, 100.0), (260.0, 60.0)]);
    d.check_frame("symetrie");
    d.run(json!({"do": "wheel", "x": 100.0, "y": 90.0, "dx": 0.0, "dy": 3.0, "zoom": true}));
    d.check_frame("přiblížení");
    d.run(json!({"do": "flip"}));
    d.stroke(&[(100.0, 100.0), (200.0, 200.0)]);
    d.check_frame("zrcadlo");
    d.run(json!({"do": "undo"}));
    d.check_frame("krok zpět");
}

#[test]
fn prst_kresli_jen_dokud_se_neozve_pero() {
    let mut d = Desk::new();
    d.drag(Pointer::Touch, 0, &[(50.0, 50.0), (200.0, 80.0)]);
    assert_eq!(d.count(), 1);
    d.stroke(&[(50.0, 150.0), (200.0, 150.0)]);
    let x = d.e.view.x;
    d.drag(Pointer::Touch, 0, &[(50.0, 50.0), (200.0, 80.0)]);
    assert_eq!(d.count(), 2, "prst teď jen posouvá");
    assert!((d.e.view.x - x - 150.0).abs() < 1.0);
}

#[test]
fn dlan_behem_tahu_perem_nic_nezkazi() {
    let mut d = Desk::new();
    d.send(Phase::Down, Pointer::Pen, 1, 0, 50.0, 50.0);
    d.send(Phase::Move, Pointer::Pen, 1, 0, 100.0, 50.0);
    d.send(Phase::Down, Pointer::Touch, 7, 0, 300.0, 250.0);
    d.send(Phase::Move, Pointer::Touch, 7, 0, 310.0, 255.0);
    d.send(Phase::Down, Pointer::Touch, 8, 0, 320.0, 200.0);
    d.send(Phase::Move, Pointer::Pen, 1, 0, 200.0, 50.0);
    d.send(Phase::Up, Pointer::Touch, 7, 0, 310.0, 255.0);
    d.send(Phase::Up, Pointer::Pen, 1, 0, 200.0, 50.0);
    assert_eq!(d.count(), 1);
    assert_eq!(d.e.view.zoom, 1.0);
}

#[test]
fn tuknuti_dvema_prsty_vraci_a_tremi_opakuje() {
    let mut d = Desk::new();
    d.stroke(&[(50.0, 150.0), (200.0, 150.0)]);
    let tap = |d: &mut Desk, n: i32| {
        (0..n).for_each(|i| d.send(Phase::Down, Pointer::Touch, 10 + i, 0, 100.0 + 50.0 * i as f64, 100.0));
        (0..n).for_each(|i| d.send(Phase::Up, Pointer::Touch, 10 + i, 0, 100.0 + 50.0 * i as f64, 100.0));
    };
    tap(&mut d, 2);
    assert_eq!(d.count(), 0);
    tap(&mut d, 3);
    assert_eq!(d.count(), 1);
}

#[test]
fn roztazeni_dvou_prstu_priblizi_kolem_prstu() {
    let mut d = Desk::new();
    d.send(Phase::Down, Pointer::Touch, 1, 0, 150.0, 150.0);
    d.send(Phase::Down, Pointer::Touch, 2, 0, 250.0, 150.0);
    d.send(Phase::Move, Pointer::Touch, 1, 0, 100.0, 150.0);
    d.send(Phase::Move, Pointer::Touch, 2, 0, 300.0, 150.0);
    assert!((d.e.view.zoom - 2.0).abs() < 0.01, "{}", d.e.view.zoom);
    d.send(Phase::Up, Pointer::Touch, 1, 0, 100.0, 150.0);
    d.send(Phase::Up, Pointer::Touch, 2, 0, 300.0, 150.0);
    assert_eq!(d.count(), 0, "rozkreslený tah prvním prstem se zahodil");
}

#[test]
fn podrzeni_na_konci_narovna_caru() {
    let mut d = Desk::new();
    d.send(Phase::Down, Pointer::Pen, 1, 0, 50.0, 100.0);
    for i in 1..40 {
        d.send(Phase::Move, Pointer::Pen, 1, 0, 50.0 + 6.0 * i as f64, 100.0 + (i % 3) as f64);
    }
    let at = d.e.deadline().expect("jádro čeká na podržení");
    d.e.tick(at);
    d.send(Phase::Up, Pointer::Pen, 1, 0, 290.0, 101.0);
    let s = d.e.doc.items[0].stroke().unwrap();
    assert_eq!(s.points.len(), 8, "jen dva body");
    assert!(d.e.state().contains("shapeSnapped"));
}

#[test]
fn zamcena_a_skryta_vrstva_kresleni_odmitne() {
    let mut d = Desk::new();
    let id = d.e.layer.to_string();
    d.run(json!({"do": "updateLayer", "id": id, "locked": true}));
    d.stroke(&[(50.0, 150.0), (200.0, 150.0)]);
    assert_eq!(d.count(), 0);
    assert!(d.e.state().contains("layerLocked"));
    d.run(json!({"do": "updateLayer", "id": id, "locked": false, "visible": false}));
    d.stroke(&[(50.0, 150.0), (200.0, 150.0)]);
    assert!(d.e.state().contains("layerHidden"));
}

#[test]
fn vrstvy_se_pridavaji_kopiruji_presouvaji_a_mazou() {
    let mut d = Desk::new();
    d.stroke(&[(50.0, 150.0), (200.0, 150.0)]);
    let id = d.e.layer.to_string();
    d.run(json!({"do": "duplicateLayer", "id": id}));
    assert_eq!((d.e.doc.layers.len(), d.count()), (3, 2));
    d.run(json!({"do": "moveLayer", "id": id, "by": 1}));
    assert_eq!(*d.e.doc.layers[2].id, *id);
    d.run(json!({"do": "removeLayer", "id": id}));
    assert_eq!((d.e.doc.layers.len(), d.count()), (2, 1));
    d.check_frame("po smazání vrstvy");
    (0..20).for_each(|_| d.run(json!({"do": "addLayer"})));
    assert_eq!(d.e.doc.layers.len(), MAX_LAYERS);
}

#[test]
fn vyber_se_presune_prebarvi_a_smaze() {
    let mut d = Desk::new();
    d.stroke(&[(100.0, 100.0), (200.0, 100.0)]);
    d.stroke(&[(100.0, 250.0), (200.0, 250.0)]);
    d.run(json!({"do": "tool", "tool": "select"}));
    d.stroke(&[(80.0, 80.0), (220.0, 80.0), (220.0, 120.0), (80.0, 120.0)]);
    assert_eq!(d.e.selection.len(), 1);
    d.drag(Pointer::Pen, 0, &[(150.0, 100.0), (150.0, 160.0)]);
    d.check_frame("po přesunu");
    assert!(d.pixel(150.0, 160.0)[0] < 80 && d.pixel(150.0, 100.0) == [255; 3]);
    d.run(json!({"do": "color", "color": "#ff0000"}));
    d.run(json!({"do": "recolorSelected"}));
    assert!(d.pixel(150.0, 160.0)[0] > 200);
    d.run(json!({"do": "duplicateSelected"}));
    assert_eq!(d.count(), 3);
    d.run(json!({"do": "deleteSelected"}));
    assert_eq!((d.count(), d.e.selection.len()), (2, 0));
    d.check_frame("po smazání");
}

#[test]
fn tri_druhy_gumy() {
    let base = || {
        let mut d = Desk::new();
        d.stroke(&[(50.0, 150.0), (350.0, 150.0)]);
        d.run(json!({"do": "tool", "tool": "eraser"}));
        d
    };
    let mode = |d: &mut Desk, m| {
        let s = Settings { eraser: m, ..d.e.settings.clone() };
        d.run(json!({"do": "settings", "settings": s}));
        d.stroke(&[(200.0, 100.0), (200.0, 200.0)]);
        d.check_frame("guma");
        d.count()
    };
    let mut d = base();
    assert_eq!(mode(&mut d, EraserMode::Soft), 2);
    assert_eq!(d.pixel(200.0, 150.0), [255; 3]);
    let mut d = base();
    assert_eq!(mode(&mut d, EraserMode::Slice), 2);
    assert_eq!(d.pixel(200.0, 150.0), [255; 3]);
    d.run(json!({"do": "undo"}));
    assert_eq!(d.count(), 1, "celé gumování je jeden krok");
    assert_eq!(mode(&mut base(), EraserMode::Stroke), 0);
}

#[test]
fn kapatko_vezme_barvu_z_kresby() {
    let mut d = Desk::new();
    d.run(json!({"do": "color", "color": "#1f6b4a"}));
    d.stroke(&[(50.0, 150.0), (350.0, 150.0)]);
    d.run(json!({"do": "color", "color": "#000000"}));
    d.run(json!({"do": "pickMode", "on": true}));
    d.send(Phase::Down, Pointer::Pen, 1, 0, 200.0, 150.0);
    d.send(Phase::Up, Pointer::Pen, 1, 0, 200.0, 150.0);
    assert_eq!(d.e.color, [0x1f, 0x6b, 0x4a]);
    assert!(!d.e.pick_mode);
}

#[test]
fn stare_nastaveni_bez_novych_poli_projde() {
    let s: Settings = serde_json::from_str(r#"{"tools":{"pen":{"size":9,"opacity":1,"smooth":0}},"curve":0.5}"#).unwrap();
    let e = Engine::new(Doc::new(""), s);
    assert_eq!(e.settings.tools[&Tool::Pen].size, 9.0);
    assert_eq!(e.settings.tools[&Tool::Ink].size, 16.0);
    assert!(e.settings.hold_shapes);
}

// ---------- Výstupy ----------
fn drawing() -> Doc {
    let mut d = Desk::new();
    d.stroke(&[(50.0, 150.0), (350.0, 150.0)]);
    d.run(json!({"do": "tool", "tool": "eraser"}));
    d.stroke(&[(200.0, 100.0), (200.0, 200.0)]);
    d.run(json!({"do": "updateLayer", "id": d.e.layer.to_string(), "name": "Linky <ž>"}));
    d.e.doc.clone()
}

#[test]
fn obrazek_s_papirem_i_pruhledny() {
    let doc = drawing();
    let b = export_box(&doc).unwrap();
    let (w, h) = export_size(&b, 2.0);
    let solid = render_image(&doc, w, h, false).unwrap();
    assert!(solid.chunks_exact(4).all(|p| p[3] == 255));
    let clear = render_image(&doc, w, h, true).unwrap();
    assert_eq!(clear[3], 0);
    assert!(clear.chunks_exact(4).any(|p| p[3] == 255));
    assert!(export_box(&Doc::new("prázdná")).is_none());
}

#[test]
fn psd_ma_spravnou_stavbu() {
    let doc = drawing();
    let mut f = vec![];
    write_psd(&doc, 1.0, &mut f).unwrap();
    let u32_at = |i: usize| u32::from_be_bytes(f[i..i + 4].try_into().unwrap()) as usize;
    assert!(f.starts_with(b"8BPS\0\x01"));
    let (h, w) = (u32_at(14), u32_at(18));
    let section = u32_at(34);
    let merged = 38 + section;
    assert_eq!(&f[merged..merged + 2], [0, 1]);
    let rows: usize = (0..h * 3).map(|i| u16::from_be_bytes([f[merged + 2 + i * 2], f[merged + 3 + i * 2]]) as usize).sum();
    assert_eq!(f.len(), merged + 2 + h * 6 + rows, "složený obraz končí přesně na konci souboru");
    assert!(w > 300);
    assert_eq!(u16::from_be_bytes([f[42], f[43]]), 3, "papír a dvě vrstvy");
}

#[test]
fn packbits_jde_rozbalit() {
    for row in [vec![], vec![5], vec![1, 1, 1, 1, 2, 3, 3, 4, 4, 4], vec![7; 400], (0..=255).chain(0..=255).collect::<Vec<u8>>()] {
        let (mut packed, mut out, mut i) = (vec![], vec![], 0);
        pack_bits(&row, &mut packed);
        while i < packed.len() {
            let n = packed[i] as i8 as i32;
            if n >= 0 {
                out.extend_from_slice(&packed[i + 1..i + 2 + n as usize]);
                i += 2 + n as usize;
            } else {
                out.extend(std::iter::repeat_n(packed[i + 1], (1 - n) as usize));
                i += 2;
            }
        }
        assert_eq!(out, row);
    }
}

#[test]
fn svg_ma_masku_gumy_a_bezpecne_nazvy() {
    let s = render_svg(&drawing(), false).unwrap();
    assert!(s.contains("<mask id=\"m1\"") && s.contains("Linky &lt;ž&gt;") && !s.contains("NaN"));
    assert_eq!(s.matches("<g").count(), s.matches("</g>").count());
}

#[test]
fn png_nese_autora() {
    let head = [b"\x89PNG\r\n\x1a\n".to_vec(), vec![0; 25], b"zbytek".to_vec()].concat();
    let out = png_with_xmp(&head, &build_xmp("Žofie & syn", 2027)).unwrap();
    let s = String::from_utf8_lossy(&out);
    assert!(s.contains("XML:com.adobe.xmp") && s.contains("Žofie &amp; syn") && s.ends_with("zbytek"));
    let n = u32::from_be_bytes(out[33..37].try_into().unwrap()) as usize;
    assert_eq!(u32::from_be_bytes(out[41 + n..45 + n].try_into().unwrap()), crc32(&out[37..41 + n]));
    assert_eq!(crc32(b"123456789"), 0xcbf43926);
    assert!(png_with_xmp(b"neni png", "x").is_none());
}

/// Kreslí se po pásech a do pásu jde jen to, co do něj zasahuje. Vybočení čáry za uložené body se nesmí uříznout.
#[test]
fn ohraniceni_zahrne_celou_hladkou_caru() {
    use atelier_jadro::geometry::{curve_box, points_box, resample, Pt};
    let mut over = 0;
    for seed in 0..200u32 {
        let mut r = seed.wrapping_mul(2_654_435_761) | 1;
        let mut next = || {
            r ^= r << 13;
            r ^= r >> 17;
            r ^= r << 5;
            f64::from(r % 1000)
        };
        let points: Vec<f64> = (0..8).flat_map(|_| [next(), next(), 0.5, 0.0]).collect();
        let b = curve_box(&points, 1e-6);
        let raw = points_box(&points, 1e-6);
        for q in resample(&points, 1.0).chunks_exact(4) {
            assert!(b.contains(Pt { x: q[0], y: q[1] }), "{seed}: {} {}", q[0], q[1]);
            over += usize::from(!raw.contains(Pt { x: q[0], y: q[1] }));
        }
    }
    assert!(over > 0, "čáry ve zkoušce mají za body vybočovat");
}

#[test]
fn casosber_konci_celou_kresbou() {
    let doc = drawing();
    let mut film = Film::new(&doc, 320).unwrap();
    let (w, h) = film.size();
    assert!(w % 2 == 0 && h % 2 == 0 && w.max(h) == 320);
    assert!(film.frame(0.0).iter().all(|v| *v == 255), "začíná čistým papírem");
    film.frame(0.4);
    let last = film.frame(1.0).to_vec();
    let whole = render_image(&doc, w, h, false).unwrap();
    assert!(last.iter().zip(&whole).all(|(a, b)| a.abs_diff(*b) <= 2));
    let (mut y, mut u, mut v) = (vec![0; w * h], vec![0; w * h / 4], vec![0; w * h / 4]);
    let plane = |data, row| Plane { data, row, step: 1 };
    to_yuv(&last, w, h, plane(&mut y[..], w), plane(&mut u[..], w / 2), plane(&mut v[..], w / 2));
    assert_eq!((y[0], u[0], v[0]), (235, 128, 128), "bílá v omezeném rozsahu");
}

#[test]
fn filtry_meni_jen_zobrazeni() {
    let frame = [200u8, 30, 30, 255].repeat(64 * 64);
    for (look, want) in [(Look::None, [200, 30, 30]), (Look::Tones, [128; 3]), (Look::Squint, [200, 30, 30])] {
        let mut s = Screen::with_look(look);
        let mut out = vec![0u8; 64 * 64 * 4];
        let all = atelier_jadro::canvas::Area { x0: 0, y0: 0, x1: 64, y1: 64 };
        s.write(&frame, 64, 64, 1.0, [255; 3], None, &mut out, 64, all);
        assert_eq!(out[32 * 64 * 4..][..3], want, "{look:?}");
    }
    let mut s = Screen::with_look(Look::Values);
    let mut out = vec![0u8; 64 * 64 * 4];
    s.write(&frame, 64, 64, 1.0, [1, 2, 3], Some(&[1.0, 0.0, 0.0, 1.0, 32.0, 0.0]), &mut out, 64, atelier_jadro::canvas::Area { x0: 0, y0: 0, x1: 64, y1: 64 });
    assert!(out[0] == out[1] && out[0] < 20, "odkryté místo má barvu papíru");
    assert!(out[200] == out[201] && out[200] > 80);
}

#[test]
fn dokument_sdili_nezmenene_tahy() {
    let mut d = Desk::new();
    d.stroke(&[(50.0, 150.0), (200.0, 150.0)]);
    let first = d.e.doc.items[0].clone();
    d.stroke(&[(50.0, 200.0), (200.0, 200.0)]);
    assert!(Arc::ptr_eq(&first, &d.e.doc.items[0]));
}
