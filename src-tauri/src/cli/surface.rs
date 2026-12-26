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
        let storage = if len <= budget.saturating_sub((budget / 4).min(512 << 20))
            && bytes.try_reserve_exact(len).is_ok()
        {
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
}
mod output;
#[cfg(test)]
mod tests;
