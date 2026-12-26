use super::{Blocks, RESERVE, STORAGE_ERROR, Seek, SeekFrom, WIDTH, Write, history};

impl Blocks {
    pub(super) fn append(
        &mut self,
        band: &[u8],
        encoder: &mut zstd::bulk::Compressor<'_>,
    ) -> Result<(), String> {
        let (width, channels) = (self.width, self.channels);
        let stride = width * channels;
        let mut block = Vec::with_capacity(WIDTH * channels * self.rows);
        let mut remaining = 0;
        self.file
            .seek(SeekFrom::Start(*self.offsets.last().ok_or(STORAGE_ERROR)?))
            .map_err(|_| STORAGE_ERROR)?;
        for x in (0..width).step_by(WIDTH) {
            let line = (width - x).min(WIDTH) * channels;
            block.clear();
            for row in band.chunks_exact(stride) {
                block.extend_from_slice(&row[x * channels..x * channels + line]);
            }
            // Vertical differences make neighbouring scanlines compressible.
            for y in (1..band.len() / stride).rev() {
                let (before, after) = block.split_at_mut(y * line);
                for (v, prev) in after[..line].iter_mut().zip(&before[(y - 1) * line..]) {
                    *v = v.wrapping_sub(*prev);
                }
            }
            let packed = encoder.compress(&block).map_err(|e| e.to_string())?;
            if remaining < packed.len() as u64 {
                let mut free = fs2::available_space(&self.dir).map_err(|_| STORAGE_ERROR)?;
                if free < RESERVE + (32 << 20) {
                    history::maintain();
                    free = fs2::available_space(&self.dir).map_err(|_| STORAGE_ERROR)?;
                }
                remaining = free.saturating_sub(RESERVE).min(32 << 20);
                if remaining < packed.len() as u64 {
                    return Err(STORAGE_ERROR.into());
                }
            }
            self.file.write_all(&packed).map_err(|_| STORAGE_ERROR)?;
            remaining -= packed.len() as u64;
            self.offsets
                .push(self.offsets.last().copied().unwrap_or_default() + packed.len() as u64);
        }
        Ok(())
    }
}
