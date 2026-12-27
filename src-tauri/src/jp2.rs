mod recent;
#[cfg(test)]
mod tests;
mod tiles;

use crate::memory::Memory;
use himotoku_jp2::native::Source;
use std::{collections::VecDeque, fs::File, path::Path};

// Reserve room for OpenJPEG planes, wavelet transforms and RGBA output.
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
    recent: recent::Recent,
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
            recent: Default::default(),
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
        self.recent = Default::default();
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
}
