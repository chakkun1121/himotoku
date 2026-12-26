use super::stream::{seek_file, skip_file, write_file};
use crate::{
    INVALID, LIMIT, Session,
    encoder::{parameters, planes},
    format, opj,
};
use opj::COLOR_SPACE::OPJ_CLRSPC_SRGB;
use std::{fs::File, ptr};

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
        let mut s = Session::create(false, format(raw))?;
        opj::opj_stream_set_user_data(s.stream, ptr::from_mut(file).cast(), None);
        opj::opj_stream_set_write_function(s.stream, Some(write_file));
        opj::opj_stream_set_skip_function(s.stream, Some(skip_file));
        opj::opj_stream_set_seek_function(s.stream, Some(seek_file));
        let mut planes = planes(width, height);
        s.image = opj::opj_image_tile_create(4, planes.as_mut_ptr(), OPJ_CLRSPC_SRGB);
        if s.image.is_null() {
            return Err(LIMIT.into());
        }
        (*s.image).x1 = width;
        (*s.image).y1 = height;
        (*(*s.image).comps.add(3)).alpha = 1;
        let mut p = parameters(width, height, quality);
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
