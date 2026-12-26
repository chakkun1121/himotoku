mod stream;
#[cfg(not(target_os = "android"))]
mod tiles;
#[cfg(not(target_os = "android"))]
pub use tiles::encode_tiles;

use crate::{INVALID, Image, Result, decoder::check_size, format, matches, opj};
use std::{fs::File, io::Read};

pub struct Source {
    file: File,
    kind: opj::CODEC_FORMAT,
    origin: (u32, u32),
    pub width: u32,
    pub height: u32,
    pub max_reduce: u32,
}
impl Source {
    pub fn open(mut file: File) -> Result<Option<Self>> {
        let mut start = [0; 12];
        if file.read_exact(&mut start).is_err() || !matches(&start) {
            return Ok(None);
        }
        let mut src = Self {
            file,
            kind: format(start[0] != 0),
            origin: (0, 0),
            width: 0,
            height: 0,
            max_reduce: 0,
        };
        unsafe {
            let s = src.session(0)?;
            let img = &*s.image;
            src.origin = (img.x0, img.y0);
            src.width = img.x1.checked_sub(img.x0).ok_or(INVALID)?;
            src.height = img.y1.checked_sub(img.y0).ok_or(INVALID)?;
            let mut info = opj::opj_get_cstr_info(s.codec);
            if info.is_null() {
                return Err(INVALID);
            }
            let comp = (*info).m_default_tile_info.tccp_info;
            if !comp.is_null() {
                src.max_reduce = (*comp).numresolutions.saturating_sub(1).min(16);
            }
            opj::opj_destroy_cstr_info(&mut info);
        }
        Ok(Some(src))
    }

    // Coordinates are in the full resolution reference grid, not scaled pixels.
    pub fn region(
        &mut self,
        x: u32,
        y: u32,
        w: u32,
        h: u32,
        reduce: u32,
        budget: usize,
    ) -> Result<Image> {
        if w == 0
            || h == 0
            || x.checked_add(w).is_none_or(|v| v > self.width)
            || y.checked_add(h).is_none_or(|v| v > self.height)
            || reduce > self.max_reduce
            || reduce > 16
        {
            return Err(INVALID);
        }
        let (ox, oy) = self.origin;
        let (x, y) = (x + ox, y + oy);
        let step = 1 << reduce;
        let width = (x + w).div_ceil(step) - x.div_ceil(step);
        let height = (y + h).div_ceil(step) - y.div_ceil(step);
        check_size(width, height, budget)?;
        unsafe {
            let s = self.session(reduce)?;
            if opj::opj_set_decode_area(
                s.codec,
                s.image,
                x as i32,
                y as i32,
                (x + w) as i32,
                (y + h) as i32,
            ) == 0
            {
                return Err(INVALID);
            }
            s.decode(width, height)
        }
    }
}
