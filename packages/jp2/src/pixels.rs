use crate::{INVALID, Image, Result, bytes, opj};
use opj::COLOR_SPACE::*;
use std::slice;

pub(crate) unsafe fn unpack(img: &opj::opj_image_t, width: u32, height: u32) -> Result<Image> {
    unsafe {
        if !(1..=4).contains(&img.numcomps) || img.comps.is_null() {
            return Err(INVALID);
        }
        let channels = slice::from_raw_parts(img.comps, img.numcomps as usize);
        for c in channels {
            if c.data.is_null()
                || c.w == 0
                || c.h == 0
                || c.w > width
                || c.h > height
                || c.dx == 0
                || c.dy == 0
                || !(1..=16).contains(&c.prec)
            {
                return Err(INVALID);
            }
        }
        if matches!(img.color_space, OPJ_CLRSPC_EYCC | OPJ_CLRSPC_CMYK) {
            return Err("この JPEG 2000 の色空間は未対応です");
        }
        let ycc = img.color_space == OPJ_CLRSPC_SYCC || (channels.len() == 3 && channels[1].dx > 1);
        let mut rgba = bytes(width as usize * height as usize * 4)?;
        for y in 0..height {
            for x in 0..width {
                let sample = |i: usize| {
                    let c = &channels[i];
                    let at = (y / c.dy).min(c.h - 1) as usize * c.w as usize
                        + (x / c.dx).min(c.w - 1) as usize;
                    let raw = *c.data.add(at) as i64;
                    let max = (1i64 << c.prec) - 1;
                    let value = raw + if c.sgnd == 0 { 0 } else { 1i64 << (c.prec - 1) };
                    ((value.clamp(0, max) * 255 + max / 2) / max) as u8
                };
                let a = sample(0);
                let pixel = match channels.len() {
                    1 => [a, a, a, 255],
                    2 => [a, a, a, sample(1)],
                    n => {
                        let (b, c) = (sample(1), sample(2));
                        let alpha = if n == 4 { sample(3) } else { 255 };
                        if ycc {
                            let (l, u, v) = (a as f32, b as f32 - 128., c as f32 - 128.);
                            [
                                (l + 1.402 * v).round() as u8,
                                (l - 0.344136 * u - 0.714136 * v).round() as u8,
                                (l + 1.772 * u).round() as u8,
                                alpha,
                            ]
                        } else {
                            [a, b, c, alpha]
                        }
                    }
                };
                let i = (y as usize * width as usize + x as usize) * 4;
                rgba[i..i + 4].copy_from_slice(&pixel)
            }
        }
        Ok(Image {
            width,
            height,
            rgba,
        })
    }
}
