use super::*;

impl TiffView {
    pub fn open(path: &Path) -> Result<Option<Self>, String> {
        let mut limits = Limits::default();
        limits.decoding_buffer_size = CACHE;
        limits.intermediate_buffer_size = CACHE;
        let file = File::open(path).map_err(|e| e.to_string())?;
        let mut dec = Decoder::new(BufReader::new(file))
            .map_err(|e| e.to_string())?
            .with_limits(limits);
        let (width, height) = dec.dimensions().map_err(|e| e.to_string())?;
        let (channels, bits) = match dec.colortype().map_err(|e| e.to_string())? {
            ColorType::Gray(b) => (1, b),
            ColorType::GrayA(b) => (2, b),
            ColorType::RGB(b) => (3, b),
            ColorType::RGBA(b) => (4, b),
            _ => return Ok(None),
        };
        let tag = |dec: &mut Decoder<_>, key| {
            dec.find_tag_unsigned::<u32>(key).map_err(|e| e.to_string())
        };
        if !matches!(bits, 8 | 16)
            || tag(&mut dec, Tag::PlanarConfiguration)?.unwrap_or(1) != 1
            || tag(&mut dec, Tag::Orientation)?.unwrap_or(1) != 1
            || dec
                .find_tag_unsigned_vec::<u16>(Tag::SampleFormat)
                .map_err(|e| e.to_string())?
                .is_some_and(|v| v.iter().any(|&n| n != 1))
        {
            return Ok(None);
        }
        let icc = dec.get_tag_u8_vec(Tag::IccProfile).ok();
        let color = crate::color::Transform::new(icc.as_deref(), channels, bits)?;
        let (cw, rows) = dec.chunk_dimensions();
        let mut ch = rows.min(height);
        if cw == 0 || ch == 0 || width == 0 {
            return Err(BAD.into());
        }
        let stride = (cw as usize)
            .checked_mul(channels * usize::from(bits / 8))
            .ok_or(BAD)?;
        let size = stride.checked_mul(ch as usize).ok_or(BAD)?;
        let source = if size > CACHE {
            if dec.get_chunk_type() != ChunkType::Strip
                || ch != height
                || bits != 8
                || channels < 3
                || tag(&mut dec, Tag::Compression)?.unwrap_or(1) != 1
                || tag(&mut dec, Tag::Predictor)?.unwrap_or(1) != 1
                || stride > CACHE
            {
                return Ok(None);
            }
            let offset = dec
                .get_tag_u64(Tag::StripOffsets)
                .map_err(|e| e.to_string())?;
            let len = dec
                .get_tag_u64(Tag::StripByteCounts)
                .map_err(|e| e.to_string())?;
            if len < size as u64 {
                return Err(BAD.into());
            }
            ch = ((MIB / stride).max(1) as u32).min(height);
            Source::Raw {
                file: File::open(path).map_err(|e| e.to_string())?,
                offset,
            }
        } else {
            Source::Chunks(Box::new(dec))
        };
        let capacity = (CACHE / (stride * ch as usize)).clamp(1, 128);
        Ok(Some(Self {
            color,
            source,
            width,
            height,
            cw,
            ch,
            channels,
            slots: VecDeque::new(),
            capacity,
        }))
    }
}
