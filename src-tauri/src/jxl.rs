#[cfg(desktop)]
mod encoder;
#[cfg(desktop)]
pub use encoder::{check_save, encode};

use crate::raster::Pixels;
use image::{DynamicImage, ImageDecoder};
mod format;
mod frame;
mod mapped;
mod workers;
use frame::Frame;
pub use mapped::Mapped;
use std::{
    fs::File,
    io::{BufRead, BufReader},
    path::Path,
};

// Android imports have no extension. Match both container and naked codestream.
fn open(path: &Path) -> Result<Option<Frame>, String> {
    let mut input = BufReader::new(File::open(path).map_err(|e| e.to_string())?);
    let start = input.fill_buf().map_err(|e| e.to_string())?;
    if !start.starts_with(b"\xff\x0a") && !start.starts_with(b"\0\0\0\x0cJXL \r\n\x87\n") {
        return Ok(None);
    }
    Frame::new(input)
        .map(Some)
        .map_err(|e| format!("JPEG XL のヘッダーを読み取れません。{e}"))
}

#[cfg(desktop)]
pub fn size(path: &Path) -> Result<Option<(u32, u32)>, String> {
    Ok(open(path)?.map(|d| d.dimensions()))
}

// Eight-bit modular images can use jxl-rs's compact sample buffers.
// Include transform storage and the output frame, not just compressed bytes.
fn decode_bytes(w: u32, h: u32, color: image::ColorType) -> u64 {
    let per_pixel = match color {
        image::ColorType::Rgb8 | image::ColorType::L8 => 32,
        _ => 48,
    };
    (u64::from(w) * u64::from(h)).saturating_mul(per_pixel)
}

pub fn decode(path: &Path) -> Result<Option<Pixels>, String> {
    decode_with_budget(
        path,
        crate::memory::Memory::current().decode_budget() as u64,
    )
}

fn decode_with_budget(path: &Path, available: u64) -> Result<Option<Pixels>, String> {
    let Some(mut decoder) = open(path)? else {
        return Ok(None);
    };
    let (w, h) = decoder.dimensions();
    decoder.workers = workers::Workers::for_image(w, h, available);
    let needed = decode_bytes(w, h, decoder.color_type());
    if needed > available {
        return Mapped::decode(decoder, available)
            .map(Pixels::Mapped)
            .map(Some);
    }
    let icc = decoder.icc_profile().map_err(|e| e.to_string())?;
    let mut image = DynamicImage::from_decoder(decoder)
        .map_err(|e| format!("JPEG XL を展開できません。{e}"))?;
    crate::color::apply(&mut image, icc.as_deref())?;
    Ok(Some(Pixels::Memory(image)))
}

#[cfg(test)]
mod tests;
