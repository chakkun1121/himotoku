use super::*;

impl TiffView {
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
