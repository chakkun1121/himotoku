use crate::gallery::{self, Gallery};
use image::{DynamicImage, GenericImageView, ImageReader, Limits};
use std::{
    cell::RefCell,
    collections::VecDeque,
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
    sync::{Arc, Mutex},
};
use tauri::{State, ipc::Response};

#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct Source {
    pub id: u64,
    pub index: usize,
}

use crate::{
    blocks::{Bands, Writer, history},
    memory::Memory,
    tiff_view::{self, TiffView},
};
pub const STORAGE_ERROR: &str =
    "画像の展開に必要な一時ファイルを利用できません。空き容量を確認してください";
pub enum Pixels {
    Memory(DynamicImage),
    Mapped(crate::jxl::Mapped),
    Jp2 {
        size: (u32, u32),
        data: Mutex<crate::jp2::View>,
    },
    Tiff {
        size: (u32, u32),
        data: Mutex<TiffView>,
    },
    Large {
        w: u32,
        h: u32,
        bands: Mutex<Bands>,
        small: image::RgbaImage,
        step: u32,
    },
}

pub struct View<'a> {
    image: &'a Pixels,
    bands: Option<RefCell<std::sync::MutexGuard<'a, Bands>>>,
    jp2: Option<RefCell<std::sync::MutexGuard<'a, crate::jp2::View>>>,
    tiff: Option<RefCell<std::sync::MutexGuard<'a, TiffView>>>,
    error: RefCell<Option<String>>,
}
#[derive(Default)]
pub struct Cache(
    Mutex<VecDeque<(Source, Arc<Pixels>, Option<history::Entry>)>>,
    AtomicU64,
    std::sync::atomic::AtomicBool,
    std::sync::OnceLock<std::thread::Thread>,
);
pub struct Progress<'a> {
    percent: tauri::ipc::Channel<u8>,
    preview: tauri::ipc::Channel<Response>,
    generation: u64,
    active: &'a AtomicU64,
}

#[derive(Clone, Copy, serde::Deserialize)]
pub struct Region {
    x: u32,
    y: u32,
    w: u32,
    h: u32,
    step: u32,
}

pub use decode::{decode, reader};
use png_input::scan_budget;
use sample::{sample, validate};
use scan::scanlines;

mod cache;
pub(crate) mod commands;
mod decode;
mod pixels;
mod png_input;
mod pressure;
pub(crate) mod preview;
#[cfg(test)]
mod reopen;
mod sample;
mod scan;
#[cfg(test)]
mod scan_tests;
#[cfg(test)]
mod tests;
mod view;
