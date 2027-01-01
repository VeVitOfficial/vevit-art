//! Jádro musí dávat stejné výsledky jako web, jinak by se jedna kresba v aplikaci a na webu lišila.
//! Vzorové hodnoty vytváří `tests/shoda.mjs` přímo z webového kódu.

use atelier_jadro::color::*;
use atelier_jadro::doc::Doc;
use atelier_jadro::geometry::*;
use serde_json::Value;

fn data() -> Value {
    serde_json::from_str(include_str!("shoda.json")).unwrap()
}
fn nums(v: &Value) -> Vec<f64> {
    v.as_array().unwrap().iter().map(|x| x.as_f64().unwrap()).collect()
}
#[track_caller]
fn same(what: &str, a: &[f64], b: &[f64]) {
    assert_eq!(a.len(), b.len(), "{what}: počet hodnot");
    for (i, (x, y)) in a.iter().zip(b).enumerate() {
        assert!((x - y).abs() < 1e-7 * y.abs().max(1.0), "{what}[{i}]: {x} != {y}");
    }
}

#[test]
fn geometrie_tahu() {
    for t in data()["geometry"].as_array().unwrap() {
        let (name, p) = (t["name"].as_str().unwrap(), nums(&t["p"]));
        same(&format!("{name} zjednodušení"), &simplify(&p, 0.8), &nums(&t["simplify"]));
        same(&format!("{name} vyhlazení"), &resample(&p, 7.0), &nums(&t["resample"]));
        let at = |i: usize, d: f64| p.get(i).copied().unwrap_or(d);
        let parts = slice(&p, at(40, 5.0), at(41, 6.0), 12.0).expect("řez míří na čáru");
        let want = t["slice"].as_array().unwrap();
        assert_eq!(parts.len(), want.len(), "{name} řez");
        parts.iter().zip(want).for_each(|(a, b)| same(&format!("{name} řez"), a, &nums(b)));
        same(&format!("{name} postrčení"), &nudge(&p, at(20, 5.0), at(21, 6.0), 30.0, 4.0, -3.0).unwrap(), &nums(&t["nudge"]));
        match recognize_shape(&p) {
            None => assert!(t["shape"].is_null(), "{name}: web tvar poznal"),
            Some((kind, points)) => {
                assert_eq!(format!("{kind:?}").to_lowercase(), t["shape"]["kind"].as_str().unwrap_or("nic"), "{name} tvar");
                same(&format!("{name} tvar"), &points, &nums(&t["shape"]["points"]));
            }
        }
        let hits: Vec<bool> = [(0.0, 0.0), (50.0, 20.0), (100.0, 45.0)].iter().map(|(x, y)| hits_stroke(&p, *x, *y, 6.0)).collect();
        assert_eq!(serde_json::json!(hits), t["hits"], "{name} zásah");
    }
}

#[test]
fn voditka_symetrie_a_tlak() {
    let d = data();
    let vps = [pt(100.0, 100.0), pt(-50.0, 20.0), pt(10.0, 300.0)];
    for g in d["angles"].as_array().unwrap() {
        let kind: GuideKind = serde_json::from_value(g["kind"].clone()).unwrap();
        let a = guide_angles(kind, &vps, pt(3.0, 4.0));
        same("úhly", &a, &nums(&g["a"]));
        for (dir, want) in [0.1, 1.0, 2.0, -2.5].iter().zip(g["pick"].as_array().unwrap()) {
            assert_eq!(pick_angle(&a, *dir).is_some(), !want.is_null());
            if let Some(w) = want.as_f64() {
                same("výběr úhlu", &[pick_angle(&a, *dir).unwrap()], &[w]);
            }
        }
    }
    for c in d["copies"].as_array().unwrap() {
        let s: Symmetry = serde_json::from_value(c["s"].clone()).unwrap();
        let (got, want) = (symmetry_copies(&s), c["m"].as_array().unwrap());
        assert_eq!(got.len(), want.len());
        got.iter().zip(want).for_each(|(a, b)| same("kopie", a, &nums(b)));
    }
    for r in d["input"].as_array().unwrap().iter().map(nums) {
        same("tlak", &[pressure_curve(r[0], -0.6), pressure_curve(r[0], 0.8), velocity_pressure(r[0] * 4.0)], &r[1..]);
    }
}

#[test]
fn barvy() {
    let d = data();
    let list = |v: &Value| -> Vec<String> { serde_json::from_value(v.clone()).unwrap() };
    let hex = |v: Vec<Rgb>| -> Vec<String> { v.into_iter().map(to_hex).collect() };
    for c in d["colors"].as_array().unwrap() {
        let name = c["hex"].as_str().unwrap();
        let rgb = parse_hex(name).unwrap();
        let o = to_oklch(rgb);
        same(name, &[o.l, o.c], &[c["lch"]["l"].as_f64().unwrap(), c["lch"]["c"].as_f64().unwrap()]);
        for (id, want) in c["harmony"].as_object().unwrap() {
            assert_eq!(hex(harmony(rgb, id)), list(want), "{name} {id}");
        }
        assert_eq!(hex(shade_ramp(rgb, true)), list(&c["warm"]), "{name} teplé světlo");
        assert_eq!(hex(shade_ramp(rgb, false)), list(&c["cool"]), "{name} studené světlo");
        assert_eq!(to_hex(mix(rgb, parse_hex("#3b82f6").unwrap(), 0.33)), c["mix"].as_str().unwrap(), "{name} míchání");
        same("kontrast", &[contrast(rgb, [255; 3])], &[c["contrast"].as_f64().unwrap()]);
        assert_eq!(temperature(rgb), c["temperature"].as_str().unwrap(), "{name}");
        assert_eq!(describe(rgb), c["name"].as_str().unwrap(), "{name}");
    }
    for r in d["chroma"].as_array().unwrap().iter().map(nums) {
        same("sytost", &[max_chroma(r[0], r[1])], &r[2..]);
    }
    let px: Vec<u8> = d["colors"].as_array().unwrap()[..6].iter().flat_map(|c| {
        let [r, g, b] = parse_hex(c["hex"].as_str().unwrap()).unwrap();
        [r, g, b, 255].repeat(50)
    }).collect();
    assert_eq!(hex(extract_palette(&px, 4)), list(&d["palette"]));
}

#[test]
fn soubor_kresby() {
    let d = data();
    let value = |s: &str| serde_json::from_str::<Value>(s).unwrap();
    // Čísla se porovnávají jako f64: „1“ a „1.0“ je v JSON totéž.
    fn equal(a: &Value, b: &Value, at: &str) {
        match (a, b) {
            (Value::Number(x), Value::Number(y)) => assert_eq!(x.as_f64(), y.as_f64(), "{at}"),
            (Value::Array(x), Value::Array(y)) => {
                assert_eq!(x.len(), y.len(), "{at}");
                x.iter().zip(y).enumerate().for_each(|(i, (x, y))| equal(x, y, &format!("{at}[{i}]")));
            }
            (Value::Object(x), Value::Object(y)) => {
                assert_eq!(x.keys().collect::<std::collections::BTreeSet<_>>(), y.keys().collect(), "{at}");
                x.iter().for_each(|(k, x)| equal(x, &y[k], &format!("{at}.{k}")));
            }
            _ => assert_eq!(a, b, "{at}"),
        }
    }
    let web = d["doc"].as_str().unwrap();
    equal(&value(&Doc::parse(web).unwrap().serialize()), &value(web), "kresba");
    let fixed = Doc::parse(d["broken"].as_str().unwrap()).unwrap().serialize();
    equal(&value(&fixed), &value(d["fixed"].as_str().unwrap()), "opravená");
    for bad in ["", "{}", "null", "[]", r#"{"v":2}"#, r#"{"v":1,"id":"x","layers":[],"items":[]}"#] {
        assert!(Doc::parse(bad).is_none(), "{bad}");
    }
}
