use super::RgbaImage;

pub(super) fn insets(
    img: &RgbaImage,
    width: u32,
    upper: f64,
    lower: f64,
    slope: f64,
) -> (u32, u32) {
    let (w, h) = img.dimensions();
    // A tie can extend from the cover to the edge of the scan. Look for
    // sustained vertical coverage, not the first non-grey pixel in a row.
    // Preserve dark or cool-coloured covers even without the paper's warmth.
    let margin = |right: bool| {
        let mut first = None;
        for d in 0..w / 3 {
            let x = if right { w - 1 - d } else { d };
            let shift = ((x as f64 + 0.5) / w as f64 - 0.5) * slope;
            let lo = (upper + shift).floor() as u32;
            let hi = ((lower + shift).ceil() as u32).min(h);
            let base = img.get_pixel(x, 0);
            let filled = (lo..hi)
                .filter(|&row| {
                    let p = img.get_pixel(x, row);
                    let rgb = &p.0[..3];
                    p[3] >= 128
                        && (rgb.iter().max().unwrap() - rgb.iter().min().unwrap() > 19
                            || (base[3] >= 128 && p[1].abs_diff(base[1]) > 42))
                })
                .count();
            let span = hi.saturating_sub(lo) as usize;
            if span == 0 {
                return 0;
            }
            if filled * 10 >= span {
                let edge = first.get_or_insert(d);
                if filled * 2 >= span {
                    // Include protruding corners and allow for sampling noise.
                    return edge.saturating_sub((h / 100).max(2));
                }
            }
        }
        0
    };
    let inset = |right| (u64::from(margin(right)) * u64::from(width) / u64::from(w)) as u32;
    (inset(false), inset(true))
}
