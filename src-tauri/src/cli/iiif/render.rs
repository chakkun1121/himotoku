use super::{Agent, Image, Result, Surface, Url, get};

impl Image {
    pub(super) fn render(&self, agent: &Agent, out: &mut Surface, left: u32) -> Result<()> {
        let mut done = 0u64;
        let count = self.w.div_ceil(self.tw) as u64 * self.h.div_ceil(self.th) as u64;
        for y in (0..self.h).step_by(self.th as usize) {
            for x in (0..self.w).step_by(self.tw as usize) {
                let (w, h) = (self.tw.min(self.w - x), self.th.min(self.h - y));
                let region = if self.full {
                    if self.v3 {
                        "full/max".into()
                    } else {
                        "full/full".into()
                    }
                } else {
                    format!(
                        "{x},{y},{w},{h}/{w},{}",
                        if self.v3 {
                            h.to_string()
                        } else {
                            String::new()
                        }
                    )
                };
                let address = Url::parse(&format!("{}/{region}/0/default.jpg", self.base))?;
                let data = get(agent, &address, 32 << 20)?;
                let mut reader =
                    image::ImageReader::new(std::io::Cursor::new(data)).with_guessed_format()?;
                let mut limits = image::Limits::default();
                limits.max_image_width = Some(w);
                limits.max_image_height = Some(h);
                reader.limits(limits);
                let tile = reader.decode()?.into_rgba8();
                if tile.dimensions() != (w, h) {
                    return Err("原寸タイルを取得できません".into());
                }
                out.put(left + x, y, &tile)?;
                done += 1;
                eprint!("\rタイル {done}/{count}");
            }
        }
        eprintln!();
        Ok(())
    }
}
