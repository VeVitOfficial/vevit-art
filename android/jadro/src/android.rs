//! Hranice s Kotlinem (`art.vevit.atelier.core.Core`). Objekty drží Kotlin jako čísla (ukazatele):
//! `Doc` je neměnný snímek kresby použitelný z libovolného vlákna, `App` je otevřené plátno.
//! Chyba v jádru se zachytí tady a vrátí se prázdná hodnota, aplikace kvůli ní nespadne.

use crate::color::{self, parse_hex, to_hex, Oklch, Rgb};
use crate::doc::{clip, now_ms, Doc, MAX_TITLE};
use crate::engine::{Command, Engine, Output, Phase, Pointer, Sample, Settings};
use crate::export::{self, Film, Plane};
use crate::canvas::Area;
use crate::screen::{Look, Screen};
use jni::objects::{JByteArray, JByteBuffer, JClass, JDoubleArray, JObject, JString};
use jni::sys::{jboolean, jbyteArray, jdouble, jfloatArray, jint, jintArray, jlong, jobject, jstring, JNIEnv as RawEnv};
use jni::JNIEnv;
use std::ffi::c_void;
use std::fs;
use std::io::{BufWriter, Write};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::Path;
use std::ptr::null_mut;
use std::sync::{Arc, Mutex};

// ---------- Okno a bitmapa (NDK) ----------
#[repr(C)]
struct WindowBuffer {
    width: i32,
    height: i32,
    stride: i32,
    format: i32,
    bits: *mut c_void,
    reserved: [u32; 6],
}
#[repr(C)]
struct WindowRect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}
#[repr(C)]
#[derive(Default)]
struct BitmapInfo {
    width: u32,
    height: u32,
    stride: u32,
    format: i32,
    flags: u32,
}
enum NativeWindow {}
#[link(name = "android")]
extern "C" {
    fn ANativeWindow_fromSurface(env: *mut RawEnv, surface: jobject) -> *mut NativeWindow;
    fn ANativeWindow_release(w: *mut NativeWindow);
    fn ANativeWindow_setBuffersGeometry(w: *mut NativeWindow, width: i32, height: i32, format: i32) -> i32;
    fn ANativeWindow_lock(w: *mut NativeWindow, out: *mut WindowBuffer, dirty: *mut WindowRect) -> i32;
    fn ANativeWindow_unlockAndPost(w: *mut NativeWindow) -> i32;
}
#[link(name = "jnigraphics")]
extern "C" {
    fn AndroidBitmap_getInfo(env: *mut RawEnv, bitmap: jobject, info: *mut BitmapInfo) -> i32;
    fn AndroidBitmap_lockPixels(env: *mut RawEnv, bitmap: jobject, out: *mut *mut c_void) -> i32;
    fn AndroidBitmap_unlockPixels(env: *mut RawEnv, bitmap: jobject) -> i32;
}
const RGBA_8888: i32 = 1;

struct Window(*mut NativeWindow);
// Okno používá vždy jen držitel zámku `App`.
unsafe impl Send for Window {}
impl Drop for Window {
    fn drop(&mut self) {
        unsafe { ANativeWindow_release(self.0) }
    }
}

struct App {
    engine: Engine,
    screen: Screen,
    window: Option<Window>,
    /// Okno je nové nebo se změnil filtr: celé se musí zapsat znovu.
    stale: bool,
}
impl App {
    fn present(&mut self, out: Output) {
        let r = &self.engine.renderer;
        let all = Area { x0: 0, y0: 0, x1: r.w, y1: r.h };
        let (area, moved) = match out {
            Output::Nothing if !self.stale => return,
            Output::Nothing => (all, None),
            Output::Part(a) => {
                self.screen.changed();
                (if self.stale || self.screen.needs_all() { all } else { a }, None)
            }
            Output::Moved(m) => (all, Some(m)),
        };
        let Some(win) = &self.window else { return };
        let mut buf = WindowBuffer { width: 0, height: 0, stride: 0, format: 0, bits: null_mut(), reserved: [0; 6] };
        let mut dirty = WindowRect { left: area.x0 as i32, top: area.y0 as i32, right: area.x1 as i32, bottom: area.y1 as i32 };
        if unsafe { ANativeWindow_lock(win.0, &mut buf, &mut dirty) } != 0 {
            self.stale = true;
            return;
        }
        // Systém může chtít zapsat víc, než se změnilo (dosud prázdný buffer).
        let clip = |v: i32, max: usize, buf: i32| v.clamp(0, buf).min(max as i32) as usize;
        let a = Area {
            x0: clip(dirty.left, r.w, buf.width), y0: clip(dirty.top, r.h, buf.height),
            x1: clip(dirty.right, r.w, buf.width), y1: clip(dirty.bottom, r.h, buf.height),
        };
        if !buf.bits.is_null() && a.x0 < a.x1 && a.y0 < a.y1 {
            let stride = buf.stride as usize;
            let px = unsafe { std::slice::from_raw_parts_mut(buf.bits as *mut u8, stride * buf.height as usize * 4) };
            self.screen.write(&r.frame, r.w, r.h, r.ratio, self.engine.doc.bg, moved.as_ref(), px, stride, a);
        }
        unsafe { ANativeWindow_unlockAndPost(win.0) };
        self.stale = false;
    }
}

// ---------- Pomocné ----------
fn guard<T>(fallback: T, f: impl FnOnce() -> Option<T>) -> T {
    catch_unwind(AssertUnwindSafe(f)).ok().flatten().unwrap_or(fallback)
}
fn to_handle<T>(v: T) -> jlong {
    Box::into_raw(Box::new(v)) as jlong
}
/// Platnost ukazatele drží Kotlin: objekt uvolní až po posledním použití.
fn from_handle<'a, T>(h: jlong) -> Option<&'a T> {
    unsafe { (h as *const T).as_ref() }
}
fn free<T>(h: jlong) {
    if h != 0 {
        guard((), || {
            drop(unsafe { Box::from_raw(h as *mut T) });
            Some(())
        });
    }
}
fn with_app<T>(h: jlong, fallback: T, f: impl FnOnce(&mut App) -> Option<T>) -> T {
    guard(fallback, || f(&mut from_handle::<Mutex<App>>(h)?.lock().unwrap_or_else(|e| e.into_inner())))
}
fn text(env: &mut JNIEnv, s: &JString) -> Option<String> {
    if s.is_null() { None } else { env.get_string(s).ok().map(Into::into) }
}
fn java_text(env: &JNIEnv, s: String) -> jstring {
    env.new_string(s).map_or(null_mut(), |s| s.into_raw())
}
/// Zpřístupní body bitmapy ARGB_8888 (v paměti RGBA, předem násobené).
fn with_bitmap<T>(env: &JNIEnv, bitmap: &JObject, f: impl FnOnce(&mut [u8], usize, usize, usize) -> T) -> Option<T> {
    let (raw, bmp) = (env.get_raw(), bitmap.as_raw());
    let mut info = BitmapInfo::default();
    let mut px = null_mut();
    unsafe {
        if AndroidBitmap_getInfo(raw, bmp, &mut info) != 0 || info.format != RGBA_8888 || AndroidBitmap_lockPixels(raw, bmp, &mut px) != 0 {
            return None;
        }
        let (w, h, stride) = (info.width as usize, info.height as usize, info.stride as usize);
        let out = catch_unwind(AssertUnwindSafe(|| f(std::slice::from_raw_parts_mut(px as *mut u8, stride * h), w, h, stride)));
        AndroidBitmap_unlockPixels(raw, bmp);
        out.ok()
    }
}
/// Zápis přes dočasný soubor: výpadek uprostřed ukládání nechá předchozí verzi celou.
fn write_file(path: &str, f: impl FnOnce(&mut BufWriter<fs::File>) -> std::io::Result<()>) -> std::io::Result<()> {
    let tmp = format!("{path}.tmp");
    let mut out = BufWriter::new(fs::File::create(&tmp)?);
    f(&mut out).and_then(|_| out.flush())?;
    out.get_ref().sync_all()?;
    drop(out);
    fs::rename(&tmp, Path::new(path))
}

// ---------- Kresba (snímek) ----------
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_docNew(mut env: JNIEnv, _: JClass, title: JString) -> jlong {
    guard(0, || Some(to_handle(Arc::new(Doc::new(&text(&mut env, &title).unwrap_or_default())))))
}
/// Načte soubor; `id` a `title` jdou přepsat (kresba z účtu, kopie po střetu). 0 = nečitelný soubor.
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_docOpen(mut env: JNIEnv, _: JClass, path: JString, id: JString, title: JString) -> jlong {
    guard(0, || {
        let path = text(&mut env, &path)?;
        let mut doc = Doc::parse(&fs::read_to_string(path).ok()?)?;
        if let Some(id) = text(&mut env, &id) {
            doc.id = id.into();
        }
        if let Some(t) = text(&mut env, &title) {
            doc.title = clip(&t, MAX_TITLE);
            doc.updated = now_ms().max(doc.updated + 1.0);
        }
        Some(to_handle(Arc::new(doc)))
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_docFree(_: JNIEnv, _: JClass, h: jlong) {
    free::<Arc<Doc>>(h)
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_docInfo(env: JNIEnv, _: JClass, h: jlong) -> jstring {
    guard(null_mut(), || {
        let d = from_handle::<Arc<Doc>>(h)?;
        let info = serde_json::json!({ "id": &*d.id, "title": d.title, "updated": d.updated, "count": d.items.len(), "empty": d.content_box().is_none() });
        Some(java_text(&env, info.to_string()))
    })
}
/// Zapíše kresbu do souboru: `json` (vlastní formát), `svg` nebo `psd`.
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_docWrite(mut env: JNIEnv, _: JClass, h: jlong, path: JString, format: JString, scale: jdouble, transparent: jboolean) -> jboolean {
    guard(0, || {
        let d = from_handle::<Arc<Doc>>(h)?;
        let (path, format) = (text(&mut env, &path)?, text(&mut env, &format)?);
        write_file(&path, |out| match &*format {
            "psd" => export::write_psd(d, scale, out),
            "svg" => out.write_all(export::render_svg(d, transparent != 0).unwrap_or_default().as_bytes()),
            _ => out.write_all(d.serialize().as_bytes()),
        })
        .ok()?;
        Some(1)
    })
}
/// Rozměry obrázku: buď zvětšení `scale`, nebo delší strana `edge` (když je větší než nula). Prázdná kresba = null.
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_docSize(env: JNIEnv, _: JClass, h: jlong, scale: jdouble, edge: jdouble) -> jintArray {
    guard(null_mut(), || {
        let b = export::export_box(from_handle::<Arc<Doc>>(h)?)?;
        let scale = if edge > 0.0 { scale.min(edge / b.w().max(b.h())) } else { scale };
        let (w, h) = export::export_size(&b, scale);
        let out = env.new_int_array(2).ok()?;
        env.set_int_array_region(&out, 0, &[w as jint, h as jint]).ok()?;
        Some(out.into_raw())
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_docImage(env: JNIEnv, _: JClass, h: jlong, bitmap: JObject, transparent: jboolean) -> jboolean {
    guard(0, || {
        let d = from_handle::<Arc<Doc>>(h)?;
        with_bitmap(&env, &bitmap, |px, w, h, stride| {
            let img = export::render_image(d, w, h, transparent != 0)?;
            px.chunks_mut(stride).zip(img.chunks_exact(w * 4)).for_each(|(q, p)| q[..w * 4].copy_from_slice(p));
            Some(1)
        })?
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_pngWithXmp(mut env: JNIEnv, _: JClass, png: JByteArray, artist: JString, year: jint) -> jbyteArray {
    guard(null_mut(), || {
        let bytes = env.convert_byte_array(&png).ok()?;
        let out = export::png_with_xmp(&bytes, &export::build_xmp(&text(&mut env, &artist)?, year))?;
        Some(env.byte_array_from_slice(&out).ok()?.into_raw())
    })
}

// ---------- Časosběr ----------
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_filmNew(_: JNIEnv, _: JClass, doc: jlong, edge: jint) -> jlong {
    guard(0, || Some(to_handle(Mutex::new(Film::new(from_handle::<Arc<Doc>>(doc)?, edge as usize)?))))
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_filmFree(_: JNIEnv, _: JClass, h: jlong) {
    free::<Mutex<Film>>(h)
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_filmSize(env: JNIEnv, _: JClass, h: jlong) -> jintArray {
    guard(null_mut(), || {
        let (w, h) = from_handle::<Mutex<Film>>(h)?.lock().ok()?.size();
        let out = env.new_int_array(2).ok()?;
        env.set_int_array_region(&out, 0, &[w as jint, h as jint]).ok()?;
        Some(out.into_raw())
    })
}
/// Vykreslí snímek rovnou do tří rovin kodeku (přímé buffery). `layout` = [krok řádku Y, bodu Y, řádku UV, bodu UV].
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_filmFrame(
    env: JNIEnv, _: JClass, h: jlong, part: jdouble, y: JByteBuffer, u: JByteBuffer, v: JByteBuffer, y_row: jint, y_step: jint, uv_row: jint, uv_step: jint,
) -> jboolean {
    guard(0, || {
        let mut film = from_handle::<Mutex<Film>>(h)?.lock().ok()?;
        let plane = |b: &JByteBuffer, row: jint, step: jint| {
            let (p, n) = (env.get_direct_buffer_address(b).ok()?, env.get_direct_buffer_capacity(b).ok()?);
            Some(Plane { data: unsafe { std::slice::from_raw_parts_mut(p, n) }, row: row as usize, step: step as usize })
        };
        let (y, u, v) = (plane(&y, y_row, y_step)?, plane(&u, uv_row, uv_step)?, plane(&v, uv_row, uv_step)?);
        let (w, h) = film.size();
        export::to_yuv(film.frame(part), w, h, y, u, v);
        Some(1)
    })
}

// ---------- Plátno ----------
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_open(mut env: JNIEnv, _: JClass, doc: jlong, settings: JString, pen_seen: jboolean) -> jlong {
    guard(0, || {
        let doc = Doc::clone(from_handle::<Arc<Doc>>(doc)?);
        let settings: Settings = text(&mut env, &settings).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        let mut engine = Engine::new(doc, settings);
        engine.pen_seen = pen_seen != 0;
        Some(to_handle(Mutex::new(App { engine, screen: Screen::default(), window: None, stale: true })))
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_close(_: JNIEnv, _: JClass, h: jlong) {
    free::<Mutex<App>>(h)
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_snapshot(_: JNIEnv, _: JClass, h: jlong) -> jlong {
    with_app(h, 0, |a| Some(to_handle(Arc::new(a.engine.doc.clone()))))
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_restore(_: JNIEnv, _: JClass, h: jlong, doc: jlong) {
    with_app(h, (), |a| {
        a.engine.restore(from_handle::<Arc<Doc>>(doc)?);
        Some(())
    })
}
/// Připojí nebo odpojí (null) okno a nastaví velikost plochy v dp.
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_surface(env: JNIEnv, _: JClass, h: jlong, surface: JObject, w: jdouble, hh: jdouble, density: jdouble, now: jdouble) {
    with_app(h, (), |a| {
        a.window = None;
        if surface.is_null() {
            return Some(());
        }
        a.engine.resize(w, hh, density, now);
        let win = unsafe { ANativeWindow_fromSurface(env.get_raw(), surface.as_raw()) };
        if !win.is_null() {
            let r = &a.engine.renderer;
            unsafe { ANativeWindow_setBuffersGeometry(win, r.w as i32, r.h as i32, RGBA_8888) };
            a.window = Some(Window(win));
        }
        a.stale = true;
        a.screen.changed();
        Some(())
    })
}
/// Vzorky po pěti číslech: x, y (dp), tlak, odklon pera (rad), čas (ms).
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_pointer(env: JNIEnv, _: JClass, h: jlong, phase: jint, kind: jint, id: jint, buttons: jint, samples: JDoubleArray) {
    with_app(h, (), |a| {
        let mut raw = vec![0f64; env.get_array_length(&samples).ok()? as usize];
        env.get_double_array_region(&samples, 0, &mut raw).ok()?;
        let samples: Vec<Sample> = raw.chunks_exact(5).map(|s| Sample { x: s[0], y: s[1], pressure: s[2], tilt: s[3], time: s[4] }).collect();
        let phase = [Phase::Down, Phase::Move, Phase::Up, Phase::Cancel, Phase::Hover, Phase::Leave].get(phase as usize).copied()?;
        let kind = [Pointer::Touch, Pointer::Pen, Pointer::Mouse].get(kind as usize).copied()?;
        a.engine.pointer(phase, kind, id, buttons as u32, &samples);
        Some(())
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_command(mut env: JNIEnv, _: JClass, h: jlong, json: JString, now: jdouble) -> jboolean {
    with_app(h, 0, |a| {
        a.engine.run(serde_json::from_str::<Command>(&text(&mut env, &json)?).ok()?, now);
        Some(1)
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_look(mut env: JNIEnv, _: JClass, h: jlong, look: JString) {
    with_app(h, (), |a| {
        a.screen.look = serde_json::from_value::<Look>(text(&mut env, &look)?.into()).ok()?;
        a.screen.changed();
        a.stale = true;
        Some(())
    })
}
/// Nakreslí snímek. Vrací čas, kdy se má jádro ozvat samo, nebo −1.
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_frame(_: JNIEnv, _: JClass, h: jlong, now: jdouble) -> jdouble {
    with_app(h, -1.0, |a| {
        a.engine.tick(now);
        if a.engine.wants_frame() || a.stale {
            let out = a.engine.render();
            a.present(out);
        }
        a.engine.deadline()
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_version(_: JNIEnv, _: JClass, h: jlong) -> jint {
    with_app(h, 0, |a| Some(a.engine.version as jint))
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_state(env: JNIEnv, _: JClass, h: jlong) -> jstring {
    with_app(h, null_mut(), |a| Some(java_text(&env, a.engine.state())))
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_overlay(env: JNIEnv, _: JClass, h: jlong) -> jfloatArray {
    with_app(h, null_mut(), |a| {
        let shapes = a.engine.overlay();
        let out = env.new_float_array(shapes.len() as jint).ok()?;
        env.set_float_array_region(&out, 0, &shapes).ok()?;
        Some(out.into_raw())
    })
}
/// Uvolní hotové obrazy vrstev, když systému dochází paměť. Příští snímek je spočítá znovu.
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_trim(_: JNIEnv, _: JClass, h: jlong) {
    with_app(h, (), |a| {
        a.engine.renderer.forget();
        Some(())
    })
}

// ---------- Barvy ----------
/// Vše, co panel barev ukazuje o barvě: popis, kontrast, harmonie, stíny a směs.
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_colorInfo(mut env: JNIEnv, _: JClass, color: JString, paper: JString, harmony: JString, warm: jboolean, mix_with: JString) -> jstring {
    guard(null_mut(), || {
        let c = parse_hex(&text(&mut env, &color)?)?;
        let paper = parse_hex(&text(&mut env, &paper)?)?;
        let set = color::harmony(c, &text(&mut env, &harmony)?);
        let mix = text(&mut env, &mix_with).and_then(|m| parse_hex(&m)).map(|m| [0.0, 0.17, 0.33, 0.5, 0.67, 0.83, 1.0].map(|t| to_hex(color::mix(m, c, t))));
        let o = color::to_oklch(c);
        // Poloha na kruhu: −1 až 1 od středu.
        let spot = |c: &Rgb| {
            let o = color::to_oklch(*c);
            let r = (o.c / color::max_chroma(o.l, o.h).max(1e-6)).min(1.0);
            [o.h.to_radians().cos() * r, -o.h.to_radians().sin() * r]
        };
        let hex = |v: &[Rgb]| v.iter().map(|c| to_hex(*c)).collect::<Vec<_>>();
        let track = [0.05, 0.25, 0.5, 0.75, 0.97].map(|l| to_hex(color::from_oklch(Oklch { l, ..o })));
        let info = serde_json::json!({
            "name": color::describe(c), "temperature": color::temperature(c), "light": o.l, "contrast": color::contrast(c, paper),
            "spot": spot(&c), "harmony": hex(&set), "spots": set.iter().map(spot).collect::<Vec<_>>(), "ramp": hex(&color::shade_ramp(c, warm != 0)), "mix": mix,
            "track": track,
        });
        Some(java_text(&env, info.to_string()))
    })
}
/// Barva s jinou světlostí (`light` ≥ 0) nebo z místa na kruhu (x, y od −1 do 1).
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_colorPick(mut env: JNIEnv, _: JClass, color: JString, light: jdouble, x: jdouble, y: jdouble) -> jstring {
    guard(null_mut(), || {
        let o = color::to_oklch(parse_hex(&text(&mut env, &color)?)?);
        let next = if light >= 0.0 {
            Oklch { l: light, ..o }
        } else {
            let h = color::mod360((-y).atan2(x).to_degrees());
            Oklch { l: o.l, c: x.hypot(y).min(1.0) * color::max_chroma(o.l, h), h }
        };
        Some(java_text(&env, to_hex(color::from_oklch(next))))
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_colorName(mut env: JNIEnv, _: JClass, color: JString) -> jstring {
    guard(null_mut(), || {
        let name = color::describe(parse_hex(&text(&mut env, &color)?)?);
        Some(java_text(&env, name))
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_markdown(mut env: JNIEnv, _: JClass, source: JString) -> jstring {
    guard(null_mut(), || {
        let blocks = crate::markdown::parse(&text(&mut env, &source)?);
        Some(java_text(&env, blocks.to_string()))
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_colorParse(mut env: JNIEnv, _: JClass, input: JString) -> jstring {
    guard(null_mut(), || {
        let hex = color::normalize_hex(&text(&mut env, &input)?)?;
        Some(java_text(&env, hex))
    })
}
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_colorWheel(env: JNIEnv, _: JClass, bitmap: JObject, light: jdouble) {
    guard((), || {
        with_bitmap(&env, &bitmap, |px, w, _, stride| {
            for (q, p) in px.chunks_mut(stride).zip(color::wheel(w, light).chunks_exact(w * 4)) {
                for (q, p) in q.chunks_exact_mut(4).zip(p.chunks_exact(4)) {
                    let a = p[3] as u32;
                    (0..3).for_each(|c| q[c] = (p[c] as u32 * a / 255) as u8);
                    q[3] = p[3];
                }
            }
        })
    })
}
/// Hlavní barvy obrázku oddělené mezerou.
#[no_mangle]
extern "system" fn Java_art_vevit_atelier_core_Core_colorPalette(env: JNIEnv, _: JClass, bitmap: JObject, count: jint) -> jstring {
    guard(null_mut(), || {
        let colors = with_bitmap(&env, &bitmap, |px, w, _, stride| {
            let data: Vec<u8> = px.chunks(stride).flat_map(|r| r[..w * 4].iter().copied()).collect();
            color::extract_palette(&data, count as usize)
        })?;
        Some(java_text(&env, colors.iter().map(|c| to_hex(*c)).collect::<Vec<_>>().join(" ")))
    })
}
