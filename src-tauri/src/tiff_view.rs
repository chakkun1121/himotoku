// Keep TIFF data on its original backing file. The pixel reader is shared by
// the viewer, alignment and export so none needs a second full-image buffer.
use image::Rgba;
use std::{
    collections::VecDeque,
    fs::File,
    io::{BufReader, Read, Seek, SeekFrom},
    path::Path,
};
use tiff::{
    ColorType,
    decoder::{ChunkType, Decoder, DecodingResult, Limits},
    tags::Tag,
};

const MIB: usize = 1 << 20;
pub const CACHE: usize = if cfg!(target_os = "android") {
    8 * MIB
} else {
    24 * MIB
};
const BAD: &str = "TIFF の画像データが不正です";

enum Source {
    Chunks(Box<Decoder<BufReader<File>>>),
    // Some scanners produce a single uncompressed strip of several GiB.
    // Split it into smaller row groups without decoding the entire strip.
    Raw { file: File, offset: u64 },
}

pub struct TiffView {
    color: crate::color::Transform,
    source: Source,
    width: u32,
    height: u32,
    cw: u32,
    ch: u32,
    channels: usize,
    slots: VecDeque<(u32, DecodingResult)>,
    capacity: usize,
}

mod open;
mod pixels;
#[cfg(test)]
mod tests;
