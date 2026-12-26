use super::{Edit, RgbaImage, UNKNOWN, components, paper};

pub(crate) fn bounds(img: &RgbaImage, width: u32, height: u32) -> Result<Edit, String> {
    let (w, h) = (img.width() as usize, img.height() as usize);
    if let Some(edit) = paper::paper_lines(img, width, height) {
        return Ok(edit);
    }
    let largest = components::main_sheet(img)?;
    let mut rows = vec![(w, 0); h];
    for &i in &largest {
        let row = &mut rows[i / w];
        row.0 = row.0.min(i % w);
        row.1 = row.1.max(i % w + 1);
    }
    let (sx, sy) = (width as f64 / w as f64, height as f64 / h as f64);
    let (cx, cy) = (width as f64 / 2., height as f64 / 2.);
    // The two endpoints per row suffice for every rotated bounding rectangle.
    let fit = |angle: f64| {
        let (s, c) = angle.to_radians().sin_cos();
        let mut b = [
            f64::INFINITY,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::NEG_INFINITY,
        ];
        for (i, &(left, right)) in rows.iter().enumerate() {
            if left >= right {
                continue;
            }
            for j in [left, right] {
                for k in [i, i + 1] {
                    let (x, y) = (j as f64 * sx - cx, k as f64 * sy - cy);
                    let (u, v) = (cx + x * c - y * s, cy + x * s + y * c);
                    b[0] = b[0].min(u);
                    b[1] = b[1].min(v);
                    b[2] = b[2].max(u);
                    b[3] = b[3].max(v);
                }
            }
        }
        ((b[2] - b[0]) * (b[3] - b[1]), angle, b)
    };
    let straight = fit(0.);
    let mut best = straight;
    for (span, step) in [(45, 1.), (10, 0.1), (10, 0.01)] {
        let base = best.1;
        for i in -span..=span {
            let candidate = fit((base + i as f64 * step).clamp(-45., 45.));
            if candidate.0 < best.0 {
                best = candidate
            }
        }
    }
    // Avoid rotating a flat scan in response to a speck or an irregular edge.
    if best.1.abs() < 0.2
        || best.0 > straight.0 * 0.985
        || largest.len() as f64 * sx * sy < best.0 * 0.55
    {
        best = straight
    }
    let [left, top, right, bottom] = best.2;
    let x = left.floor() as u32;
    let y = top.floor() as u32;
    let w = (right.ceil() as u32).min(width).saturating_sub(x);
    let h = (bottom.ceil() as u32).min(height).saturating_sub(y);
    if w == 0 || h == 0 || (w == width && h == height && best.1 == 0.) {
        return Err(UNKNOWN.into());
    }
    Ok(Edit {
        x: x.into(),
        y,
        w,
        h,
        angle: (best.1 * 100.).round() / 100.,
    })
}
