use crate::{
    gallery::{self, Gallery},
    raster::{self, Cache, Source},
};
use image::{DynamicImage, GenericImageView, ImageFormat, RgbaImage};
use std::io::BufWriter;
use tauri::State;
use tauri_plugin_dialog::DialogExt;

#[derive(serde::Deserialize, serde::Serialize, Clone, Copy)]
pub struct Edit {
    pub(crate) x: i64,
    pub(crate) y: u32,
    pub(crate) w: u32,
    pub(crate) h: u32,
    pub(crate) angle: f64,
}

#[derive(serde::Deserialize)]
pub struct Layer {
    pub(crate) source: Source,
    pub(crate) x: u32,
    pub(crate) y: u32,
    pub(crate) w: u32,
    pub(crate) h: u32,
}

pub(crate) mod background;

pub(crate) use encode::encode;
pub(crate) use paint::{paint_layer, strip};
pub(crate) use stream::stream_image;
use tiff_output::{fits_output, tiff_strips};
pub(crate) use trim::sample_buffer;

pub(crate) mod dimensions;
mod encode;
pub(crate) mod export;
mod output;
mod paint;
pub(crate) use output::write_image;
mod stream;
#[cfg(test)]
mod tests;
mod tiff_output;
pub(crate) mod trim;
mod validation;
pub(crate) use validation::check_format;
