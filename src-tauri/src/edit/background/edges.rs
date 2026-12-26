use super::{RgbaImage, warmth};

pub(super) fn samples(img: &RgbaImage) -> Option<(Vec<(f64, f64, f64)>, usize)> {
    let (w, h) = img.dimensions();
    if w < 128 || h < 48 {
        return None;
    }
    let mut samples = Vec::new();
    let run = (h / 100).clamp(3, 8);
    for x in (0..w).step_by((w as usize / 256).max(1)) {
        let base = warmth(img, x, 0);
        if base.abs() > 20 || img.get_pixel(x, 0)[1] < 32 {
            continue;
        }
        let threshold = (base + 16).max(21);
        let edge = |bottom: bool| {
            let mut n = 0;
            for i in 0..h / 3 {
                let y = if bottom { h - 1 - i } else { i };
                if warmth(img, x, y) > threshold {
                    n += 1
                } else {
                    n = 0
                }
                if n == run {
                    let d = i + 1 - run;
                    if d < 2 {
                        return None;
                    }
                    // A narrow brown scale may run along the entire mount.
                    // Require paper to continue behind the detected edge.
                    let depth = h / 12;
                    let support = (d..d + depth)
                        .filter(|&j| warmth(img, x, if bottom { h - 1 - j } else { j }) > threshold)
                        .count();
                    if support * 2 >= depth as usize {
                        return Some(if bottom { h - d } else { d });
                    }
                }
            }
            None
        };
        if let (Some(top), Some(bottom)) = (edge(false), edge(true)) {
            samples.push(((x as f64 + 0.5) / w as f64 - 0.5, top as f64, bottom as f64));
        }
    }
    let count = w.div_ceil((w / 256).max(1)) as usize;
    if samples.len() * 5 < count * 3 {
        return None;
    }
    Some((samples, count))
}
