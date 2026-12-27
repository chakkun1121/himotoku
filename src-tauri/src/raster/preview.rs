use super::{Ordering, Progress, Response, STORAGE_ERROR};

#[derive(Default)]
pub(super) struct Preview {
    y: u32,
    strip: Vec<u8>,
}
impl Preview {
    pub(super) fn row(
        &mut self,
        p: &Progress,
        (w, h): (u32, u32),
        channels: usize,
        y: u32,
        pixels: &[u8],
    ) -> Result<(), String> {
        let preview_h = h.min(640);
        let preview_w = (w as u64 * preview_h as u64 / h as u64).clamp(1, 1600) as u32;
        if p.active.load(Ordering::Relaxed) != p.generation {
            return Err("読込を中断しました".into());
        }
        // Send only new rows of a bounded right-edge preview.
        if (y as u64) * preview_h as u64 > self.y as u64 * h as u64 {
            if self.strip.is_empty() {
                for n in [preview_w, preview_h, self.y] {
                    self.strip.extend(n.to_le_bytes());
                }
            }
            for x in 0..preview_w {
                let ix = w
                    - 1
                    - (((preview_w - 1 - x) as u64 * h as u64 / preview_h as u64) as u32)
                        .min(w - 1);
                let i = ix as usize * channels;
                self.strip.extend_from_slice(&pixels[i..i + channels]);
                if channels == 3 {
                    self.strip.push(255)
                }
            }
            self.y += 1;
            if self.y % 16 == 0 || self.y == preview_h {
                let _ = p
                    .preview
                    .send(Response::new(std::mem::take(&mut self.strip)));
            }
        }

        Ok(())
    }
}
pub(crate) fn step(w: u32, h: u32) -> Result<u32, String> {
    let mut step = 8u32;
    while w.div_ceil(step) as u64 * h.div_ceil(step) as u64
        > if cfg!(target_os = "android") {
            1 << 20
        } else {
            4 << 20
        }
    {
        step = step.checked_mul(2).ok_or(STORAGE_ERROR)?;
    }
    Ok(step)
}
pub(super) fn sample_row(
    small: &mut image::RgbaImage,
    channels: usize,
    step: u32,
    y: u32,
    pixels: &[u8],
) {
    if (y - 1) % step == 0 {
        for x in 0..small.width() {
            let i = (x * step) as usize * channels;
            let p = &pixels[i..i + channels];
            small.put_pixel(
                x,
                (y - 1) / step,
                image::Rgba([p[0], p[1], p[2], p.get(3).copied().unwrap_or(255)]),
            );
        }
    }
}
