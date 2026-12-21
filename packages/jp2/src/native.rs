// OpenJPEG only borrows this seekable reader for the duration of a single
// synchronous request. Keep the original descriptor across renames and edits.
use super::*;
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
};

unsafe extern "C" fn read_file(dst: *mut c_void, n: usize, user: *mut c_void) -> usize {
    if n == 0 || n > isize::MAX as usize || dst.is_null() {
        return usize::MAX;
    }
    unsafe {
        let dst = slice::from_raw_parts_mut(dst.cast::<u8>(), n);
        match (*user.cast::<File>()).read(dst) {
            Ok(k) if k > 0 => k,
            _ => usize::MAX,
        }
    }
}
unsafe extern "C" fn seek_file(offset: i64, user: *mut c_void) -> i32 {
    if offset < 0 {
        return 0;
    }
    unsafe {
        (*user.cast::<File>())
            .seek(SeekFrom::Start(offset as u64))
            .is_ok() as i32
    }
}
unsafe extern "C" fn skip_file(delta: i64, user: *mut c_void) -> i64 {
    unsafe {
        (*user.cast::<File>())
            .seek(SeekFrom::Current(delta))
            .map(|_| delta)
            .unwrap_or(-1)
    }
}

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
            kind: if start[0] == 0 {
                OPJ_CODEC_JP2
            } else {
                OPJ_CODEC_J2K
            },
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

    unsafe fn session(&mut self, reduce: u32) -> Result<Session> {
        let len = self.file.metadata().map_err(|_| INVALID)?.len();
        self.file.rewind().map_err(|_| INVALID)?;
        unsafe {
            let mut s = Session::create(true, self.kind)?;
            opj::opj_stream_set_user_data(s.stream, ptr::from_mut(&mut self.file).cast(), None);
            opj::opj_stream_set_user_data_length(s.stream, len);
            opj::opj_stream_set_read_function(s.stream, Some(read_file));
            opj::opj_stream_set_skip_function(s.stream, Some(skip_file));
            opj::opj_stream_set_seek_function(s.stream, Some(seek_file));
            let mut p = std::mem::zeroed();
            opj::opj_set_default_decoder_parameters(&mut p);
            p.cp_reduce = reduce;
            if opj::opj_setup_decoder(s.codec, &mut p) == 0
                || opj::opj_read_header(s.stream, s.codec, &mut s.image) == 0
                || s.image.is_null()
            {
                return Err(INVALID);
            }
            let img = &*s.image;
            if img.x1 <= img.x0
                || img.y1 <= img.y0
                || img.x1 > i32::MAX as u32
                || img.y1 > i32::MAX as u32
                || !(1..=4).contains(&img.numcomps)
            {
                return Err(INVALID);
            }
            Ok(s)
        }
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
        if width == 0 || height == 0 {
            return Err(INVALID);
        }
        if u64::from(width) * u64::from(height) > (budget / 40) as u64 {
            return Err(LIMIT);
        }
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
                || opj::opj_decode(s.codec, s.stream, s.image) == 0
                || opj::opj_end_decompress(s.codec, s.stream) == 0
            {
                return Err(INVALID);
            }
            unpack(&*s.image, width, height)
        }
    }
}

#[cfg(not(target_os = "android"))]
unsafe extern "C" fn write_file(src: *mut c_void, n: usize, user: *mut c_void) -> usize {
    use std::io::Write;
    if n == 0 {
        return 0;
    }
    if n > isize::MAX as usize || src.is_null() {
        return usize::MAX;
    }
    unsafe {
        let data = slice::from_raw_parts(src.cast::<u8>(), n);
        if (*user.cast::<File>()).write_all(data).is_err() {
            usize::MAX
        } else {
            n
        }
    }
}

#[cfg(not(target_os = "android"))]
pub fn encode_tiles(
    file: &mut File,
    width: u32,
    height: u32,
    quality: Option<u8>,
    raw: bool,
    mut render: impl FnMut(u32, u32, u32, u32) -> std::result::Result<Vec<u8>, String>,
) -> std::result::Result<(), String> {
    const SIDE: u32 = 512;
    let cols = width.div_ceil(SIDE);
    let rows = height.div_ceil(SIDE);
    if width == 0
        || height == 0
        || u64::from(cols) * u64::from(rows) > 65535
        || quality.is_some_and(|n| !(1..=100).contains(&n))
    {
        return Err("JPEG 2000 のタイル数または品質が範囲外です".into());
    }
    let fail = "JPEG 2000 のタイル保存に失敗しました";
    unsafe {
        let mut s = Session::create(false, if raw { OPJ_CODEC_J2K } else { OPJ_CODEC_JP2 })?;
        opj::opj_stream_set_user_data(s.stream, ptr::from_mut(file).cast(), None);
        opj::opj_stream_set_write_function(s.stream, Some(write_file));
        opj::opj_stream_set_skip_function(s.stream, Some(skip_file));
        opj::opj_stream_set_seek_function(s.stream, Some(seek_file));
        let mut planes = [opj::opj_image_comptparm {
            dx: 1,
            dy: 1,
            w: width,
            h: height,
            x0: 0,
            y0: 0,
            prec: 8,
            bpp: 8,
            sgnd: 0,
        }; 4];
        s.image = opj::opj_image_tile_create(4, planes.as_mut_ptr(), OPJ_CLRSPC_SRGB);
        if s.image.is_null() {
            return Err(LIMIT.into());
        }
        (*s.image).x1 = width;
        (*s.image).y1 = height;
        (*(*s.image).comps.add(3)).alpha = 1;
        let mut p = super::parameters(width, height, quality);
        p.tile_size_on = 1;
        p.cp_tdx = SIDE as i32;
        p.cp_tdy = SIDE as i32;
        if opj::opj_setup_encoder(s.codec, &mut p, s.image) == 0
            || opj::opj_start_compress(s.codec, s.image, s.stream) == 0
        {
            return Err(fail.into());
        }
        let mut planar = Vec::new();
        for i in 0..cols * rows {
            let (x, y) = (i % cols * SIDE, i / cols * SIDE);
            let (w, h) = ((width - x).min(SIDE), (height - y).min(SIDE));
            let pixels = render(x, y, w, h)?;
            if pixels.len() != (w * h * 4) as usize {
                return Err(INVALID.into());
            }
            planar.clear();
            for c in 0..4 {
                planar.extend(pixels[c..].iter().step_by(4).copied())
            }
            if opj::opj_write_tile(
                s.codec,
                i,
                planar.as_mut_ptr(),
                planar.len() as u32,
                s.stream,
            ) == 0
            {
                return Err(fail.into());
            }
        }
        if opj::opj_end_compress(s.codec, s.stream) == 0 {
            return Err(fail.into());
        }
    }
    Ok(())
}
