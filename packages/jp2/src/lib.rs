// One OpenJPEG backend for native builds and the isolated browser worker.
use openjpeg_sys::{self as opj, CODEC_FORMAT::*, COLOR_SPACE::*};
use std::{ffi::c_void, ptr, slice};

#[cfg(not(target_arch = "wasm32"))]
pub mod native;
#[cfg(target_arch = "wasm32")]
mod wasm;

type Result<T> = std::result::Result<T, &'static str>;
const INVALID: &str = "JPEG 2000 のデータが不正か、未対応の形式です";
const LIMIT: &str = "JPEG 2000 の処理に必要なメモリが足りません";

pub fn matches(data: &[u8]) -> bool {
    data.starts_with(b"\0\0\0\x0cjP  \r\n\x87\n") || data.starts_with(&[0xff, 0x4f, 0xff, 0x51])
}

// The callbacks borrow a fixed input or output buffer only while OpenJPEG
// runs synchronously. Never seek or copy beyond it, even on a corrupt stream.
struct Buffer {
    bytes: *mut u8,
    len: usize,
    pos: usize,
    used: usize,
}
unsafe extern "C" fn read(dst: *mut c_void, n: usize, user: *mut c_void) -> usize {
    unsafe {
        let b = &mut *user.cast::<Buffer>();
        let count = n.min(b.len - b.pos);
        if count == 0 {
            return usize::MAX;
        }
        ptr::copy_nonoverlapping(b.bytes.add(b.pos), dst.cast(), count);
        b.pos += count;
        count
    }
}
unsafe extern "C" fn write(src: *mut c_void, n: usize, user: *mut c_void) -> usize {
    unsafe {
        let b = &mut *user.cast::<Buffer>();
        if n > b.len - b.pos {
            return usize::MAX;
        }
        ptr::copy_nonoverlapping(src.cast(), b.bytes.add(b.pos), n);
        b.pos += n;
        b.used = b.used.max(b.pos);
        n
    }
}
unsafe extern "C" fn seek(offset: i64, user: *mut c_void) -> i32 {
    unsafe {
        let b = &mut *user.cast::<Buffer>();
        if offset < 0 || offset as u64 > b.len as u64 {
            return 0;
        }
        b.pos = offset as usize;
        1
    }
}
unsafe extern "C" fn skip(delta: i64, user: *mut c_void) -> i64 {
    unsafe {
        let pos = (*user.cast::<Buffer>()).pos;
        if seek((pos as i64).saturating_add(delta), user) == 0 {
            -1
        } else {
            delta
        }
    }
}
struct Session {
    stream: *mut opj::opj_stream_t,
    codec: *mut opj::opj_codec_t,
    image: *mut opj::opj_image_t,
}
impl Drop for Session {
    fn drop(&mut self) {
        unsafe {
            if !self.codec.is_null() {
                opj::opj_destroy_codec(self.codec)
            }
            if !self.image.is_null() {
                opj::opj_image_destroy(self.image)
            }
            if !self.stream.is_null() {
                opj::opj_stream_destroy(self.stream)
            }
        }
    }
}
impl Session {
    unsafe fn create(input: bool, kind: opj::CODEC_FORMAT) -> Result<Self> {
        unsafe {
            let s = Self {
                stream: opj::opj_stream_default_create(input as i32),
                codec: if input {
                    opj::opj_create_decompress(kind)
                } else {
                    opj::opj_create_compress(kind)
                },
                image: ptr::null_mut(),
            };
            if s.codec.is_null() || s.stream.is_null() {
                return Err(LIMIT);
            }
            Ok(s)
        }
    }
    unsafe fn new(b: &mut Buffer, input: bool, kind: opj::CODEC_FORMAT) -> Result<Self> {
        unsafe {
            let s = Self::create(input, kind)?;
            opj::opj_stream_set_user_data(s.stream, ptr::from_mut(b).cast(), None);
            opj::opj_stream_set_user_data_length(s.stream, b.len as u64);
            if input {
                opj::opj_stream_set_read_function(s.stream, Some(read))
            } else {
                opj::opj_stream_set_write_function(s.stream, Some(write))
            }
            opj::opj_stream_set_seek_function(s.stream, Some(seek));
            opj::opj_stream_set_skip_function(s.stream, Some(skip));
            Ok(s)
        }
    }
}
fn bytes(n: usize) -> Result<Vec<u8>> {
    let mut v = Vec::new();
    v.try_reserve_exact(n).map_err(|_| LIMIT)?;
    v.resize(n, 0);
    Ok(v)
}

pub struct Image {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}
pub fn decode(data: &[u8], budget: usize) -> Result<Image> {
    if !matches(data) {
        return Err(INVALID);
    }
    let mut buf = Buffer {
        bytes: data.as_ptr().cast_mut(),
        len: data.len(),
        pos: 0,
        used: 0,
    };
    // Header-only reads use a zero budget. Check dimensions before the decoder
    // allocates component planes, then check the actual planes again after decode.
    unsafe {
        let mut s = Session::new(
            &mut buf,
            true,
            if data[0] == 0 {
                OPJ_CODEC_JP2
            } else {
                OPJ_CODEC_J2K
            },
        )?;
        let mut p = std::mem::zeroed();
        opj::opj_set_default_decoder_parameters(&mut p);
        if opj::opj_setup_decoder(s.codec, &mut p) == 0
            || opj::opj_read_header(s.stream, s.codec, &mut s.image) == 0
            || s.image.is_null()
        {
            return Err(INVALID);
        }
        let width = (*s.image).x1.checked_sub((*s.image).x0).ok_or(INVALID)?;
        let height = (*s.image).y1.checked_sub((*s.image).y0).ok_or(INVALID)?;
        if width == 0 || height == 0 || !(1..=4).contains(&(*s.image).numcomps) {
            return Err(INVALID);
        }
        if budget == 0 {
            return Ok(Image {
                width,
                height,
                rgba: Vec::new(),
            });
        }
        if width as u64 * height as u64 > (budget / 40) as u64 {
            return Err(LIMIT);
        }
        if opj::opj_decode(s.codec, s.stream, s.image) == 0
            || opj::opj_end_decompress(s.codec, s.stream) == 0
        {
            return Err(INVALID);
        }
        unpack(&*s.image, width, height)
    }
}

unsafe fn unpack(img: &opj::opj_image_t, width: u32, height: u32) -> Result<Image> {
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

// None selects reversible 5/3. Even at 100%, Some uses irreversible 9/7.
pub fn encode(
    rgba: &[u8],
    width: u32,
    height: u32,
    quality: Option<u8>,
    raw: bool,
    budget: usize,
) -> Result<Vec<u8>> {
    let count = (width as usize).checked_mul(height as usize).ok_or(LIMIT)?;
    if count == 0
        || count.checked_mul(4) != Some(rgba.len())
        || quality.is_some_and(|n| !(1..=100).contains(&n))
    {
        return Err(INVALID);
    }
    if count > budget / 48 {
        return Err(LIMIT);
    }
    let n = if rgba.chunks_exact(4).all(|c| c[3] == 255) {
        3
    } else {
        4
    };
    let mut out = bytes(count * 8 + 65536)?;
    let mut buf = Buffer {
        bytes: out.as_mut_ptr(),
        len: out.len(),
        pos: 0,
        used: 0,
    };
    unsafe {
        let mut s = Session::new(
            &mut buf,
            false,
            if raw { OPJ_CODEC_J2K } else { OPJ_CODEC_JP2 },
        )?;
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
        s.image = opj::opj_image_create(n, planes.as_mut_ptr(), OPJ_CLRSPC_SRGB);
        if s.image.is_null() {
            return Err(LIMIT);
        }
        (*s.image).x1 = width;
        (*s.image).y1 = height;
        for i in 0..n as usize {
            let c = &mut *(*s.image).comps.add(i);
            if i == 3 {
                c.alpha = 1
            }
            for (v, p) in slice::from_raw_parts_mut(c.data, count)
                .iter_mut()
                .zip(rgba.chunks_exact(4))
            {
                *v = p[i] as i32
            }
        }
        let mut p = parameters(width, height, quality);
        if opj::opj_setup_encoder(s.codec, &mut p, s.image) == 0
            || opj::opj_start_compress(s.codec, s.image, s.stream) == 0
            || opj::opj_encode(s.codec, s.stream) == 0
            || opj::opj_end_compress(s.codec, s.stream) == 0
        {
            return Err("JPEG 2000 の保存に失敗しました");
        }
    }
    out.truncate(buf.used);
    Ok(out)
}

fn parameters(width: u32, height: u32, quality: Option<u8>) -> opj::opj_cparameters_t {
    unsafe {
        let mut p = std::mem::zeroed();
        opj::opj_set_default_encoder_parameters(&mut p);
        p.numresolution = (width.min(height).ilog2() + 1).min(6) as i32;
        p.tcp_numlayers = 1;
        p.tcp_mct = 1;
        if let Some(q) = quality {
            p.irreversible = 1;
            p.cp_fixed_quality = 1;
            p.tcp_distoratio[0] = 15. + q as f32 * 0.4;
        } else {
            p.cp_disto_alloc = 1;
            p.tcp_rates[0] = 0.;
        }
        p
    }
}
