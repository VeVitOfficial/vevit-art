//! Vykreslí soubor kresby do PNG a změří rychlost. Slouží k porovnání vzhledu s webem:
//! `cargo run --release --example obraz -- kresba.json kresba.png [zvětšení]`

use atelier_jadro::canvas::{Live, Renderer};
use atelier_jadro::doc::Doc;
use atelier_jadro::export::{export_box, export_size, render_image};
use std::time::Instant;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (Some(from), Some(to)) = (args.get(1), args.get(2)) else { return eprintln!("obraz kresba.json kresba.png [zvětšení]") };
    let doc = Doc::parse(&std::fs::read_to_string(from).expect("soubor jde přečíst")).expect("soubor je kresba");
    let b = export_box(&doc).expect("kresba není prázdná");
    let (w, h) = export_size(&b, args.get(3).and_then(|s| s.parse().ok()).unwrap_or(1.0));
    let t = Instant::now();
    let px = render_image(&doc, w, h, false).expect("kresba není prázdná");
    println!("{} prvků, {w}×{h}: {:?}", doc.items.len(), t.elapsed());
    image::save_buffer(to, &px, w as u32, h as u32, image::ColorType::Rgba8).expect("PNG jde zapsat");

    // Displej tabletu: první snímek a stejný snímek znovu po posunu.
    let mut r = Renderer::new();
    r.resize(1280.0, 800.0, 2.0);
    for x in [0.0, 5.0, 10.0] {
        let t = Instant::now();
        r.paint(&doc, &[1.0, 0.0, 0.0, 1.0, x - b.x0, -b.y0], &Live::default());
        println!("celá obrazovka {}×{}: {:?}", r.w, r.h, t.elapsed());
    }
}
