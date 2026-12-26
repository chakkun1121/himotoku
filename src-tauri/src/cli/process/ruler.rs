use super::{GenericImageView, Pixel};

// Match the viewer's ruler vote in packages/core/ruler.ts. One tick is assumed to be 1 mm.
pub(super) fn pitch(src: &impl GenericImageView<Pixel = Pixel>) -> Option<f64> {
    let step = src.height().div_ceil(2048).next_power_of_two();
    let w = (src.width() / step).min(512);
    let h = src.height() / step / 4;
    if w < 48 {
        return None;
    }
    let x = (src.width() - w * step) / 2;
    for top in [src.height() - h * step, 0] {
        let mut votes = Vec::new();
        for y in 0..h {
            let row: Vec<_> = (0..w)
                .map(|i| src.get_pixel(x + i * step, top + y * step)[0])
                .collect();
            let (lo, hi) = (*row.iter().min()? as u16, *row.iter().max()? as u16);
            if hi - lo < 55 {
                continue;
            }
            let mid = (lo + hi).div_ceil(2) as u8;
            let (mut start, mut last, mut count, mut best, mut pitch) = (0, 0, 0, 0, 0.);
            for i in 1..row.len() {
                if row[i - 1] < mid || row[i] >= mid {
                    continue;
                }
                let gap = i - last;
                if count > 0
                    && gap >= 3
                    && (count == 1
                        || (gap as f64 - (last - start) as f64 / (count - 1) as f64).abs() <= 1.2)
                {
                    count += 1
                } else {
                    count = 1;
                    start = i
                }
                last = i;
                if count >= 16 && count > best {
                    best = count;
                    pitch = (last - start) as f64 / (count - 1) as f64
                }
            }
            if best > 0 {
                votes.push(pitch)
            }
        }
        if votes.len() < 3 {
            continue;
        }
        votes.sort_by(f64::total_cmp);
        let mid = votes[votes.len() / 2];
        let total = votes.len();
        votes.retain(|p| (*p - mid).abs() < mid * 0.04);
        if votes.len() >= 3 && votes.len() * 100 >= total * 65 {
            return Some(votes.iter().sum::<f64>() * step as f64 / votes.len() as f64);
        }
    }
    None
}
