// One output shared by local joins and IIIF tiles. Write random-access strips
// to RAM while possible, then stream rows to PNG without a second full image.
use super::Result;
use crate::memory::Memory;
use std::{
    fs::File,
    io::{BufWriter, Read, Seek, SeekFrom, Write},
};

enum Storage {
    Ram(Vec<u8>),
    Spill(File),
}
pub(super) struct Surface {
    width: u32,
    height: u32,
    storage: Storage,
}
impl Surface {
    pub fn new(width: u32, height: u32) -> Result<Self> {
        if width == 0 || height == 0 || width > i32::MAX as u32 || height > i32::MAX as u32 {
            return Err("出力寸法が不正です".into());
        }
        let len = usize::try_from(width as u64 * height as u64 * 4)?;
        let budget = Memory::current().budget(0);
        if width as usize * 4 > budget.max(16 << 20) / 4 {
            return Err("PNG の1行が大きすぎます".into());
        }
        let mut bytes = Vec::new();
        let storage = if len <= budget / 2 && bytes.try_reserve_exact(len).is_ok() {
            bytes.resize(len, 0);
            Storage::Ram(bytes)
        } else {
            Storage::Spill(Self::spill(len)?)
        };
        Ok(Self {
            width,
            height,
            storage,
        })
    }
    fn spill(len: usize) -> Result<File> {
        let dir = std::env::temp_dir();
        if fs2::available_space(&dir)?.saturating_sub(128 << 20) < len as u64 {
            return Err("一時保存の空き容量が不足しています".into());
        }
        let file = tempfile::tempfile_in(dir)?;
        file.set_len(len as u64)?;
        Ok(file)
    }
    pub fn put(&mut self, x: u32, y: u32, tile: &image::RgbaImage) -> Result<()> {
        if x.checked_add(tile.width())
            .is_none_or(|end| end > self.width)
            || y.checked_add(tile.height())
                .is_none_or(|end| end > self.height)
        {
            return Err("画像領域が不正です".into());
        }
        if let Storage::Ram(bytes) = &self.storage
            && bytes.len() > 64 << 20
            && Memory::current().low()
        {
            let mut file = Self::spill(bytes.len())?;
            file.write_all(bytes)?;
            self.storage = Storage::Spill(file);
        }
        for (i, line) in tile
            .as_raw()
            .chunks_exact(tile.width() as usize * 4)
            .enumerate()
        {
            let offset = ((y as usize + i) * self.width as usize + x as usize) * 4;
            match &mut self.storage {
                Storage::Ram(buf) => buf[offset..offset + line.len()].copy_from_slice(line),
                Storage::Spill(file) => {
                    file.seek(SeekFrom::Start(offset as u64))?;
                    file.write_all(line)?;
                }
            }
        }
        Ok(())
    }
    // Only the private, completed temporary file is mapped. The view cannot
    // outlive this call and no writer or path to the file escapes Surface.
    pub fn view<T>(
        self,
        f: impl FnOnce(&image::ImageBuffer<image::Rgba<u8>, &[u8]>) -> Result<T>,
    ) -> Result<T> {
        let map;
        let bytes = match &self.storage {
            Storage::Ram(data) => data.as_slice(),
            Storage::Spill(file) => {
                // SAFETY: exclusive ownership of the anonymous file until unmap.
                map = unsafe { memmap2::Mmap::map(file)? };
                &map[..]
            }
        };
        f(
            &image::ImageBuffer::from_raw(self.width, self.height, bytes)
                .ok_or("画像サイズが不正です")?,
        )
    }
    pub fn save(self, file: &mut File) -> Result<()> {
        let mut output = BufWriter::new(file);
        let mut encoder = png::Encoder::new(&mut output, self.width, self.height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(png::Compression::Fast);
        let mut writer = encoder.write_header()?;
        let mut stream = writer.stream_writer_with_size(128 << 10)?;
        match self.storage {
            Storage::Ram(buf) => stream.write_all(&buf)?,
            Storage::Spill(mut src) => {
                src.rewind()?;
                let mut buf = vec![0u8; 1024 * 1024];
                loop {
                    let n = src.read(&mut buf)?;
                    if n == 0 {
                        break;
                    }
                    stream.write_all(&buf[..n])?;
                }
            }
        }
        stream.finish()?;
        writer.finish()?;
        output.flush()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mapped_edits_preserve_spilled_pixels() -> Result<()> {
        let mut surface = Surface {
            width: 7,
            height: 3,
            storage: Storage::Spill(Surface::spill(84)?),
        };
        let color = image::Rgba([128, 70, 40, 255]);
        surface.put(4, 1, &image::RgbaImage::from_pixel(3, 2, color))?;
        surface.view(|img| {
            assert_eq!(*img.get_pixel(6, 2), color);
            assert_eq!(img.get_pixel(2, 2)[3], 0);
            Ok(())
        })
    }
    #[test]
    fn spill_preserves_offsets_and_transparent_padding() -> Result<()> {
        let mut out = Surface {
            width: 7,
            height: 3,
            storage: Storage::Spill(Surface::spill(84)?),
        };
        let color = image::Rgba([71, 88, 112, 255]);
        let tile = image::RgbaImage::from_pixel(3, 2, color);
        assert!(out.put(5, 0, &tile).is_err());
        out.put(4, 1, &tile)?;
        out.put(0, 0, &tile)?;
        let mut png = tempfile::tempfile()?;
        out.save(&mut png)?;
        png.rewind()?;
        let image =
            image::load(std::io::BufReader::new(png), image::ImageFormat::Png)?.into_rgba8();
        assert_eq!(image.dimensions(), (7, 3));
        assert_eq!(*image.get_pixel(6, 2), color);
        assert_eq!(*image.get_pixel(2, 1), color);
        assert_eq!(image.get_pixel(3, 1)[3], 0);
        Ok(())
    }
}
