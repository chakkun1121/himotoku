use super::{Bands, Blocks, STORAGE_ERROR};

impl Bands {
    pub fn invalidate_restored(&mut self) -> bool {
        let Some(path) = self.disk.as_mut().and_then(|b| b.restored.take()) else {
            return false;
        };
        let _ = std::fs::remove_file(path);
        true
    }
    pub fn resident(&self) -> usize {
        self.ram.len() * self.rows * self.width * self.channels
    }
    pub fn trim(&mut self) {
        if let Some(disk) = &mut self.disk {
            disk.slots.clear();
            disk.indices.clear();
            disk.last = 0;
        }
    }
    pub fn spill_one(&mut self) -> Result<bool, String> {
        let Some(band) = self.ram.front() else {
            return Ok(false);
        };
        if self.disk.is_none() {
            self.disk = Some(Blocks::new(self.width, self.channels, self.rows)?);
        }
        let blocks = self.disk.as_mut().ok_or(STORAGE_ERROR)?;
        let mut encoder = zstd::bulk::Compressor::new(1).map_err(|e| e.to_string())?;
        encoder.include_checksum(true).map_err(|e| e.to_string())?;
        let start = blocks.offsets.len();
        if let Err(e) = blocks.append(band, &mut encoder) {
            blocks.offsets.truncate(start);
            return Err(e);
        }
        self.prefix += 1;
        self.ram.pop_front();
        Ok(true)
    }
    pub fn pixel(&mut self, x: usize, y: usize) -> Result<image::Rgba<u8>, String> {
        let index = y / self.rows;
        if index < self.prefix {
            return self.disk.as_mut().ok_or(STORAGE_ERROR)?.pixel(x, y);
        }
        let i = ((y % self.rows) * self.width + x) * self.channels;
        let p = &self.ram[index - self.prefix][i..i + self.channels];
        Ok(image::Rgba([
            p[0],
            p[1],
            p[2],
            p.get(3).copied().unwrap_or(255),
        ]))
    }
}
