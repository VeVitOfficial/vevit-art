//! Kreslicí jádro VeVit Ateliéru. Nezávisí na Androidu, kromě modulu `android`, který ho připojí ke Kotlinu.

#[cfg(target_os = "android")]
mod android;
pub mod brush;
pub mod canvas;
pub mod color;
pub mod doc;
pub mod engine;
pub mod export;
pub mod geometry;
pub mod image_data;
pub mod markdown;
pub mod screen;
