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

    pub fn dimensions(&self) -> (u32, u32) {
        (self.width, self.height)
    }
    pub fn trim(&mut self) {
        self.slots.clear()
    }

    fn load(&mut self, index: u32) -> Result<(), String> {
        if let Some(i) = self.slots.iter().position(|v| v.0 == index) {
            let entry = self.slots.remove(i).ok_or(BAD)?;
            self.slots.push_front(entry);
            return Ok(());
        }
        if self.slots.len() >= self.capacity {
            self.slots.pop_back();
        }
        let mut data = match &mut self.source {
            Source::Chunks(dec) => dec.read_chunk(index).map_err(|e| e.to_string())?,
            Source::Raw { file, offset } => {
                let start = index * self.ch;
                let stride = self.width as usize * self.channels;
                let mut bytes = vec![0; stride * self.ch.min(self.height - start) as usize];
                let pos = offset
                    .checked_add(start as u64 * stride as u64)
                    .ok_or(BAD)?;
                file.seek(SeekFrom::Start(pos))
                    .and_then(|_| file.read_exact(&mut bytes))
                    .map_err(|e| e.to_string())?;
                DecodingResult::U8(bytes)
            }
        };
        match &mut data {
            DecodingResult::U8(buf) => self.color.bytes(buf)?,
            DecodingResult::U16(buf) => self.color.words(buf)?,
            _ => return Err(BAD.into()),
        }
        self.slots.push_front((index, data));
        Ok(())
    }

    pub fn pixel(&mut self, x: u32, y: u32) -> Result<Rgba<u8>, String> {
        if x >= self.width || y >= self.height {
            return Err(BAD.into());
        }
        let index = (y / self.ch)
            .checked_mul(self.width.div_ceil(self.cw))
            .and_then(|v| v.checked_add(x / self.cw))
            .ok_or(BAD)?;
        if self.slots.front().is_none_or(|v| v.0 != index) {
            self.load(index)?;
        }
        let row = self.cw.min(self.width - x / self.cw * self.cw);
        let pos = ((y % self.ch) as usize * row as usize + (x % self.cw) as usize) * self.channels;
        let mut tmp = [0u8; 4];
        let range = pos..pos + self.channels;
        let p = match &self.slots.front().ok_or(BAD)?.1 {
            DecodingResult::U8(v) => v.get(range).ok_or(BAD)?,
            DecodingResult::U16(v) => {
                for (out, &val) in tmp.iter_mut().zip(v.get(range).ok_or(BAD)?) {
                    *out = ((u32::from(val) + 128) / 257) as u8;
                }
                &tmp[..self.channels]
            }
            _ => return Err(BAD.into()),
        };
        Ok(Rgba(match p {
            &[g] => [g, g, g, 255],
            &[g, a] => [g, g, g, a],
            &[r, g, b] => [r, g, b, 255],
            &[r, g, b, a] => [r, g, b, a],
            _ => return Err(BAD.into()),
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tiff::encoder::{Compression, TiffEncoder, colortype};

    #[test]
    fn wide_uncompressed_strip_reads_only_requested_rows() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("large.tif");
        let (w, h) = (4096u32, 2100u32);
        let mut pixels = vec![0; (w * h * 3) as usize];
        let end = pixels.len();
        pixels[end - 3..].copy_from_slice(&[23, 47, 83]);
        let mut enc = TiffEncoder::new(File::create(&path).unwrap()).unwrap();
        let mut image = enc.new_image::<colortype::RGB8>(w, h).unwrap();
        image.rows_per_strip(h).unwrap();
        image.write_data(&pixels).unwrap();
        drop(enc);
        let mut view = TiffView::open(&path).unwrap().unwrap();
        assert!(view.slots.is_empty());
        assert!(matches!(view.source, Source::Raw { .. }));
        assert_eq!(view.pixel(w - 1, h - 1).unwrap(), Rgba([23, 47, 83, 255]));
        assert_eq!(view.slots.len(), 1);
        assert!(view.ch < h);
        view.trim();
        assert!(view.slots.is_empty());
        assert_eq!(view.pixel(0, 0).unwrap(), Rgba([0, 0, 0, 255]));
    }

    #[test]
    fn lzw_strips_match_full_decode_including_short_last_strip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("test.tif");
        let mut enc = TiffEncoder::new(File::create(&path).unwrap())
            .unwrap()
            .with_compression(Compression::Lzw);
        let mut image = enc.new_image::<colortype::Gray16>(9, 13).unwrap();
        image.rows_per_strip(5).unwrap();
        image
            .write_data(&(0..117).map(|n| n * 539).collect::<Vec<u16>>())
            .unwrap();
        drop(enc);
        let full = image::open(&path).unwrap().to_rgba8();
        let mut view = TiffView::open(&path).unwrap().unwrap();
        for (x, y, p) in full.enumerate_pixels() {
            assert_eq!(&view.pixel(x, y).unwrap(), p);
        }
        assert_eq!(view.slots.len(), 3);
    }
}
