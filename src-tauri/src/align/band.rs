use super::{Band, GrayImage};

impl Band {
    // Look for several rows of contrasting ticks spread across a light or
    // dark strip. Only the correlation samples change, never the source bounds.
    pub(super) fn detect(img: &GrayImage) -> Self {
        let (w, h) = img.dimensions();
        let ticks = |y: u32| {
            let row = &img.as_raw()[y as usize * w as usize..][..w as usize];
            let light = row.iter().filter(|&&p| p > 180).count();
            let dark = row.iter().filter(|&&p| p < 75).count();
            // Faded or short rulers can miss the global contrast threshold.
            // Look for a run of regularly spaced strokes in a partial strip.
            let (mut last, mut period, mut run) = (0usize, 0usize, 0);
            for (x, p) in row.windows(2).enumerate() {
                if p[0].saturating_sub(p[1]) < 24 {
                    continue;
                }
                let gap = x - last;
                run = if (3..=24).contains(&gap) && period.abs_diff(gap) <= 1 {
                    run + 1
                } else {
                    0
                };
                if run >= 14 {
                    return true;
                }
                period = gap;
                last = x;
            }
            if light.max(dark) * 2 < row.len() {
                return false;
            }
            let mut edges = 0;
            let mut spans = 0u8;
            for (x, p) in row.windows(2).enumerate() {
                if p[0].abs_diff(p[1]) > 40 {
                    edges += 1;
                    spans |= 1 << (8 * x / row.len());
                }
            }
            edges >= 12 && edges * 100 >= row.len() * 15 && spans.count_ones() >= 6
        };
        let inset = |bottom: bool| {
            let mut run = 0;
            for i in (0..h / 4).rev() {
                if ticks(if bottom { h - 1 - i } else { i }) {
                    run += 1;
                    if run == 3 {
                        return (i + 3 + h / 40).min(h / 4);
                    }
                } else {
                    run = 0
                }
            }
            0
        };
        Self {
            start: inset(false),
            end: h - inset(true),
        }
    }
    pub(super) fn common(self, other: Self) -> Self {
        Self {
            start: self.start.max(other.start),
            end: self.end.min(other.end),
        }
    }
}
