use crate::{INVALID, Image, LIMIT, Result, Session, buffer::Buffer, format, matches};

pub(crate) fn check_size(width: u32, height: u32, budget: usize) -> Result<()> {
    if width == 0 || height == 0 {
        return Err(INVALID);
    }
    if u64::from(width) * u64::from(height) > (budget / 40) as u64 {
        return Err(LIMIT);
    }
    Ok(())
}

pub fn decode(data: &[u8], budget: usize) -> Result<Image> {
    if !matches(data) {
        return Err(INVALID);
    }
    let mut buf = Buffer::new(data.as_ptr().cast_mut(), data.len());
    // Header-only reads use a zero budget. Check dimensions before the decoder
    // allocates component planes, then check the actual planes again after decode.
    unsafe {
        let mut s = Session::new(&mut buf, true, format(data[0] != 0))?;
        s.read_header(0)?;
        let width = (*s.image).x1.checked_sub((*s.image).x0).ok_or(INVALID)?;
        let height = (*s.image).y1.checked_sub((*s.image).y0).ok_or(INVALID)?;
        if budget == 0 {
            return Ok(Image {
                width,
                height,
                rgba: Vec::new(),
            });
        }
        check_size(width, height, budget)?;
        s.decode(width, height)
    }
}
