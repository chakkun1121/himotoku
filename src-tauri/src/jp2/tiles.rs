use super::{View, budget};

impl View {
    pub fn tile(&mut self, x: u32, y: u32, w: u32, h: u32, step: u32) -> Result<Vec<u8>, String> {
        // When the source lacks an overview, split the request before asking
        // OpenJPEG to expand source pixels between widely spaced samples.
        let available = budget();
        let key = [x, y, w, h, step];
        let capacity = (available / 16).min(if cfg!(target_os = "android") {
            32 << 20
        } else {
            96 << 20
        });
        if let Some(bytes) = self.recent.lookup(key, capacity) {
            return Ok(bytes);
        }
        let bytes = self.tile_with_limit(x, y, w, h, step, available.min(128 << 20))?;
        self.recent.insert(key, &bytes, capacity);
        Ok(bytes)
    }
    pub(super) fn tile_with_limit(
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
