use super::{Blocks, CACHE, Read, STORAGE_ERROR, Seek, SeekFrom, WIDTH};

impl Blocks {
    fn lookup(&mut self, id: usize) -> Result<usize, String> {
        self.clock += 1;
        if let Some(&index) = self.indices.get(&id) {
            self.slots[index].2 = self.clock;
            return Ok(index);
        }
        let size = WIDTH * self.channels * self.rows;
        let start = self.offsets[id];
        self.packed
            .resize((self.offsets[id + 1] - start) as usize, 0);
        self.file
            .seek(SeekFrom::Start(start))
            .and_then(|_| self.file.read_exact(&mut self.packed))
            .map_err(|_| STORAGE_ERROR)?;
        let mut pixels = zstd::bulk::decompress(&self.packed, size).map_err(|e| e.to_string())?;
        let x = (id % self.width.div_ceil(WIDTH)) * WIDTH;
        let line = (self.width - x).min(WIDTH) * self.channels;
        for y in 1..pixels.len() / line {
            let (before, after) = pixels.split_at_mut(y * line);
            for (v, prev) in after[..line].iter_mut().zip(&before[(y - 1) * line..]) {
                *v = v.wrapping_add(*prev);
            }
        }
        let index = if self.slots.len() < CACHE / size {
            self.slots.push((id, pixels, self.clock));
            self.slots.len() - 1
        } else {
            let i = self
                .slots
                .iter()
                .enumerate()
                .min_by_key(|(_, s)| s.2)
                .map(|(i, _)| i)
                .unwrap_or(0);
            self.indices.remove(&self.slots[i].0);
            self.slots[i] = (id, pixels, self.clock);
            i
        };
        self.indices.insert(id, index);
        Ok(index)
    }

    pub fn pixel(&mut self, x: usize, y: usize) -> Result<image::Rgba<u8>, String> {
        let id = y / self.rows * self.width.div_ceil(WIDTH) + x / WIDTH;
        if !self.slots.get(self.last).is_some_and(|s| s.0 == id) {
            self.last = self.lookup(id)?;
        }
        let width = (self.width - x / WIDTH * WIDTH).min(WIDTH);
        let i = ((y % self.rows) * width + x % WIDTH) * self.channels;
        let p = self.slots[self.last]
            .1
            .get(i..i + self.channels)
            .ok_or(STORAGE_ERROR)?;
        Ok(image::Rgba([
            p[0],
            p[1],
            p[2],
            p.get(3).copied().unwrap_or(255),
        ]))
    }
}
