use crate::memory::Memory;
use himotoku_jp2::native::Source;
use std::{collections::VecDeque, fs::File, path::Path};

// OpenJPEG needs space for component planes, wavelet transforms and the
// returned RGBA pixels at the same time. Reject the job before decoding.
fn budget() -> usize {
    Memory::current().decode_budget()
}

fn source(path: &Path) -> Result<Option<Source>, String> {
    Ok(Source::open(File::open(path).map_err(|e| e.to_string())?)?)
}
#[cfg(desktop)]
pub(crate) fn size(path: &Path) -> Result<Option<(u32, u32)>, String> {
    Ok(source(path)?.map(|s| (s.width, s.height)))
}
pub(crate) const CACHE: usize = if cfg!(target_os = "android") {
    8 << 20
} else {
    128 << 20
};
pub struct View {
    src: Source,
    color: crate::color::Transform,
    // Export and matching use exact, unscaled pixels. Keep adjacent blocks
    // across scanlines, independently from the viewer's scaled tile cache.
    blocks: VecDeque<(u32, u32, image::RgbaImage)>,
    block_h: u32,
    count: usize,
}
impl View {
    pub fn open(path: &Path) -> Result<Option<Self>, String> {
        let Some(src) = source(path)? else {
            return Ok(None);
        };
        use std::io::Read;
        let mut header = Vec::new();
        File::open(path)
            .and_then(|f| f.take(1 << 20).read_to_end(&mut header))
            .map_err(|e| e.to_string())?;
        let color = crate::color::Transform::new(crate::boxes::profile(&header), 4, 8)?;
        let bytes = CACHE.min(budget() / 4).max(1 << 20);
        let block_h = (bytes / (4 * src.width.div_ceil(512) as usize * 512)).clamp(1, 512) as u32;
        let count = bytes / (4 * 512 * block_h as usize);
        Ok(Some(Self {
            src,
            color,
            block_h,
            count,
            blocks: VecDeque::new(),
        }))
    }
    pub fn dimensions(&self) -> (u32, u32) {
        (self.src.width, self.src.height)
    }
    pub fn trim(&mut self) {
        self.blocks.clear()
    }
    pub fn pixel(&mut self, x: u32, y: u32) -> Result<image::Rgba<u8>, String> {
        let (a, b) = (x / 512 * 512, y / self.block_h * self.block_h);
        if self.blocks.front().is_none_or(|v| (v.0, v.1) != (a, b)) {
            if let Some(i) = self.blocks.iter().position(|v| (v.0, v.1) == (a, b)) {
                if let Some(v) = self.blocks.remove(i) {
                    self.blocks.push_front(v)
                }
            } else {
                if self.blocks.len() >= self.count {
                    self.blocks.pop_back();
                }
                let (w, h) = self.dimensions();
                let mut im = self.src.region(
                    a,
                    b,
                    (w - a).min(512),
                    (h - b).min(self.block_h),
                    0,
                    budget(),
                )?;
                self.color.bytes(&mut im.rgba)?;
                let pixels = image::RgbaImage::from_raw(im.width, im.height, im.rgba)
                    .ok_or("JPEG 2000 の寸法が不正です")?;
                self.blocks.push_front((a, b, pixels));
            }
        }
        Ok(*self
            .blocks
            .front()
            .ok_or("JPEG 2000 の領域がありません")?
            .2
            .get_pixel(x - a, y - b))
    }
    pub fn tile(&mut self, x: u32, y: u32, w: u32, h: u32, step: u32) -> Result<Vec<u8>, String> {
        // When the source lacks an overview, split the request before asking
        // OpenJPEG to expand source pixels between widely spaced samples.
        let limit = budget().min(128 << 20);
        self.tile_with_limit(x, y, w, h, step, limit)
    }
    fn tile_with_limit(
        &mut self,
        x: u32,
        y: u32,
        w: u32,
        h: u32,
        step: u32,
        limit: usize,
    ) -> Result<Vec<u8>, String> {
        let reduce = step.trailing_zeros().min(self.src.max_reduce);
        let factor = 1 << reduce;
        let stride = step / factor;
        let mut output = Vec::new();
        if limit < 1 << 20 {
            return Err("JPEG 2000 の処理に必要なメモリが足りません".into());
        }
        let span = ((limit / 40) as f64).sqrt() as u32;
        let chunk = (span / stride).clamp(1, 512);
        for j in (0..h).step_by(chunk as usize) {
            for i in (0..w).step_by(chunk as usize) {
                let (cw, ch) = ((w - i).min(chunk), (h - j).min(chunk));
                let (a, b) = (x + i * step, y + j * step);
                let (left, top) = (a / factor * factor, b / factor * factor);
                let (sw, sh) = (
                    a - left + (cw - 1) * step + 1,
                    b - top + (ch - 1) * step + 1,
                );
                let im = self.src.region(left, top, sw, sh, reduce, limit)?;
                if cw == w && ch == h && stride == 1 && im.width == w && im.height == h {
                    let mut bytes = im.rgba;
                    self.color.bytes(&mut bytes)?;
                    return Ok(bytes);
                }
                // Most tiles return the OpenJPEG buffer above without allocating a second one.
                if output.is_empty() {
                    output.resize((w * h * 4) as usize, 0);
                }
                for row in 0..ch {
                    for col in 0..cw {
                        let src = ((row * stride * im.width + col * stride) * 4) as usize;
                        let dst = (((row + j) * w + col + i) * 4) as usize;
                        output[dst..dst + 4].copy_from_slice(
                            im.rgba
                                .get(src..src + 4)
                                .ok_or("JPEG 2000 の縮小範囲が不正です")?,
                        );
                    }
                }
            }
        }
        self.color.bytes(&mut output)?;
        Ok(output)
    }
}

#[cfg(test)]
mod tests {
    use himotoku_jp2::{decode, encode};

    #[test]
    fn tiled_file_supports_sparse_regions_and_edge_tiles() {
        let tmp = tempfile::NamedTempFile::new().unwrap();
        let mut file = tmp.reopen().unwrap();
        himotoku_jp2::native::encode_tiles(&mut file, 1031, 527, None, false, |x, y, w, h| {
            let mut pixels = Vec::new();
            for j in y..y + h {
                for i in x..x + w {
                    pixels.extend_from_slice(&[i as u8, j as u8, 137, 255])
                }
            }
            Ok(pixels)
        })
        .unwrap();
        let mut view = super::View::open(tmp.path()).unwrap().unwrap();
        assert_eq!(view.dimensions(), (1031, 527));
        assert!(view.tile_with_limit(0, 0, 512, 512, 1, 0).is_err());
        assert_eq!(
            view.tile_with_limit(0, 0, 512, 512, 1, 2 << 20).unwrap(),
            view.tile_with_limit(0, 0, 512, 512, 1, 32 << 20).unwrap()
        );
        assert_eq!(view.tile(1030, 526, 1, 1, 1).unwrap(), [6, 14, 137, 255]);
        assert_eq!(
            view.tile(511, 511, 2, 1, 1).unwrap(),
            [255, 255, 137, 255, 0, 255, 137, 255]
        );
        for step in [2, 4, 8, 16, 32, 64, 256] {
            let data = view
                .tile(
                    0,
                    0,
                    1031u32.div_ceil(step).min(512),
                    527u32.div_ceil(step),
                    step,
                )
                .unwrap();
            // Lower resolution wavelet levels include rounding from the
            // reversible color transform. Full resolution above must match exactly.
            assert!(
                data.chunks_exact(4)
                    .all(|p| p[2].abs_diff(137) <= 3 && p[3] == 255)
            );
        }
        assert!(view.blocks.is_empty());
        assert_eq!(view.pixel(1029, 526).unwrap().0, [5, 14, 137, 255]);
        view.trim();
        assert!(view.blocks.is_empty());
    }

    #[test]
    fn supplied_jp2_scan() {
        let Some(path) = std::env::var_os("HIMOTOKU_JP2_FIXTURE") else {
            return;
        };
        let mut view = super::View::open(path.as_ref()).unwrap().unwrap();
        let (w, h) = view.dimensions();
        for step in [8, 4, 1, 16, 128] {
            let x = (w.saturating_sub(1) / step / 512) * step * 512;
            let now = std::time::Instant::now();
            let tile = view
                .tile(
                    x,
                    0,
                    (w - x).div_ceil(step),
                    h.div_ceil(step).min(512),
                    step,
                )
                .unwrap();
            assert!(tile.chunks_exact(4).any(|p| p[3] != 0));
            eprintln!("{w} x {h} step={step} {:?}", now.elapsed());
        }
    }

    #[test]
    fn jp2_and_codestream_round_trip_and_limits() {
        let pixels = [32, 192, 64, 255, 254, 77, 0, 128, 3, 1, 4, 0];
        for raw in [true, false] {
            let encoded = encode(&pixels, 3, 1, None, raw, 1 << 20).unwrap();
            let header = decode(&encoded, 0).unwrap();
            assert_eq!((header.width, header.height), (3, 1));
            assert!(header.rgba.is_empty());
            assert!(decode(&encoded, 1).is_err());
            assert!(decode(&encoded[..12], 1 << 20).is_err());
            assert_eq!(decode(&encoded, 1 << 20).unwrap().rgba, pixels);
            for quality in [0, 101] {
                assert!(encode(&pixels, 3, 1, Some(quality), raw, 1 << 20).is_err());
            }
        }
    }
}
