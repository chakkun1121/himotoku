use crate::{INVALID, LIMIT, Result, Session, buffer::Buffer, bytes, format, opj};
use opj::COLOR_SPACE::OPJ_CLRSPC_SRGB;
use std::slice;

pub(crate) fn planes(width: u32, height: u32) -> [opj::opj_image_comptparm; 4] {
    [opj::opj_image_comptparm {
        dx: 1,
        dy: 1,
        w: width,
        h: height,
        x0: 0,
        y0: 0,
        prec: 8,
        bpp: 8,
        sgnd: 0,
    }; 4]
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
    let mut buf = Buffer::new(out.as_mut_ptr(), out.len());
    unsafe {
        let mut s = Session::new(&mut buf, false, format(raw))?;
        let mut planes = planes(width, height);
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

pub(crate) fn parameters(width: u32, height: u32, quality: Option<u8>) -> opj::opj_cparameters_t {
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
