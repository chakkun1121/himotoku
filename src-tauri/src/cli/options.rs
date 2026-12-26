use super::{HELP, Result};
use std::{
    collections::{BTreeMap, BTreeSet},
    ffi::OsString,
};

#[derive(Default)]
pub(super) struct Options {
    pub trim: bool,
    pub detect: bool,
    pub crop: Option<[u32; 4]>,
    pub ratio: Option<[u32; 2]>,
    pub angle: Option<f64>,
    pub lossless: Option<bool>,
    pub quality: Option<u8>,
    pub measure: Option<[f64; 4]>,
    pub pixels_per_cm: Option<f64>,
    pub exclude: BTreeSet<usize>,
    pub auto_pairs: BTreeSet<usize>,
    pub seams: BTreeMap<usize, (i32, i32)>,
    pub worksheet: Option<String>,
    pub color: Option<String>,
    pub opacity: Option<u32>,
    pub brightness: Option<u32>,
    pub contrast: Option<u32>,
    pub saturation: Option<u32>,
    pub paper: Option<String>,
    pub rows: Option<u32>,
    pub overlap: Option<f64>,
    pub height: Option<f64>,
    pub print_scale: Option<f64>,
}

mod parse;
mod value;
