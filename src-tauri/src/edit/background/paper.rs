use super::{Edit, RgbaImage, edges, fit, margin, warmth};

// A grey mount and its shadow have similar chroma even when the luminance
// changes abruptly. Follow the two long edges of the warmer sheet instead
// of the strongest edge (often the ruler or colour target below the sheet).
pub(super) fn paper_lines(img: &RgbaImage, width: u32, height: u32) -> Option<Edit> {
    let (w, h) = img.dimensions();

    let (samples, count) = edges::samples(img)?;
    let (top, a) = fit::line(&samples, count, h, false)?;
    let (bottom, b) = fit::line(&samples, count, h, true)?;
    if (a - b).abs() > (h as f64 * 0.022).max(2.) || bottom - top < h as f64 * 0.45 {
        return None;
    }
    let scale = height as f64 / h as f64;
    let tilt = ((a + b) * 0.5 * scale / width as f64).atan();
    if tilt.abs() > 3_f64.to_radians() {
        return None;
    }
    let angle = (-tilt.to_degrees() * 100.).round() / 100.;
    let theta = angle.to_radians();
    // The lines estimate orientation only. Follow local bulges outwards
    // until a neutral gap separates the paper from the scale or chart.
    let mut upper = top - (a - b).abs() / 4.;
    let mut lower = bottom + (a - b).abs() / 4.;
    let slope = (a + b) * 0.5;
    let gap = (h / 240).clamp(2, 5);
    for x in 0..w {
        let dx = (x as f64 + 0.5) / w as f64 - 0.5;
        let threshold = (warmth(img, x, 0).clamp(-10, 20) + 12).max(18);
        for side in [-1, 1] {
            let mid = if side < 0 { top } else { bottom };
            let at = (mid + dx * slope).round() as i32;
            let mut blank = 0;
            let mut started = false;
            for i in -(h as i32 / 14)..h as i32 / 3 {
                let row = at + side * i;
                if !(0..h as i32).contains(&row) {
                    break;
                }
                if warmth(img, x, row as u32) <= threshold {
                    blank += 1;
                    if (started && blank >= gap) || (!started && i >= 0) {
                        break;
                    }
                    continue;
                }
                started = true;
                blank = 0;
                let y = if side < 0 { row } else { row + 1 };
                let y = y as f64 + dx * width as f64 * theta.tan() / scale;
                if side < 0 {
                    upper = upper.min(y)
                } else {
                    lower = lower.max(y)
                }
            }
        }
    }
    let rotate = |y: f64| height as f64 * 0.5 + (y - h as f64 * 0.5) * scale * theta.cos();
    let y = (rotate(upper) - scale).floor() as u32;
    let end = ((rotate(lower) + scale).ceil() as u32).min(height);
    let (left, right) = margin::insets(img, width, upper, lower, slope);
    // Rotation can push either remaining corner outside the original scan.
    let pad = (theta.sin().abs() * height as f64 * 0.5).ceil() as u32;
    if end <= y {
        return None;
    }
    Some(Edit {
        x: i64::from(left) - i64::from(pad),
        y,
        w: (width - left - right).checked_add(pad.checked_mul(2)?)?,
        h: end - y,
        angle,
    })
}
