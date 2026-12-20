use super::{Edit, Layer};
use image::{GenericImageView, Rgba, RgbaImage};

const UNKNOWN: &str = "背景を判別できません。手動で範囲を選択してください";

// Composite a bounded sample in the same order as the exporter. Never allocate
// the full scroll or hold more than one source view at a time.
pub(super) fn sample(
    dst: &mut RgbaImage,
    src: &impl GenericImageView<Pixel = Rgba<u8>>,
    l: &Layer,
    size: (u32, u32),
) {
    let (w, h) = dst.dimensions();
    let (width, height) = size;
    let start = (l.x as u64 * w as u64 / width as u64) as u32;
    let end = ((l.x + l.w) as u64 * w as u64).div_ceil(width as u64) as u32;
    for y in 0..h {
        let v = (y as f64 + 0.5) * height as f64 / h as f64 - l.y as f64;
        if v < 0. || v >= l.h as f64 {
            continue;
        }
        let sy = (v * src.height() as f64 / l.h as f64) as u32;
        for x in start..end {
            let u = (x as f64 + 0.5) * width as f64 / w as f64 - l.x as f64;
            if u < 0. || u >= l.w as f64 {
                continue;
            }
            let sx = (u * src.width() as f64 / l.w as f64) as u32;
            dst.put_pixel(
                x,
                y,
                src.get_pixel(sx.min(src.width() - 1), sy.min(src.height() - 1)),
            );
        }
    }
}

// Use the dominant border colour, allowing for scanner noise, shadows and
// slightly uneven lighting. A transparent border needs no colour estimate.
fn foreground(img: &RgbaImage) -> Vec<bool> {
    let (w, h) = img.dimensions();
    let edge: Vec<_> = img
        .enumerate_pixels()
        .filter(|(x, y, p)| (*x == 0 || *x + 1 == w || *y == 0 || *y + 1 == h) && p[3] > 16)
        .map(|(_, _, p)| p.0)
        .collect();
    let distance = |a: [u8; 4], b: [u8; 4]| (0..3).map(|i| a[i].abs_diff(b[i])).max().unwrap_or(0);
    let bg = edge
        .iter()
        .step_by((edge.len() / 64).max(1))
        .max_by_key(|&&p| edge.iter().filter(|&&q| distance(p, q) <= 14).count());
    let threshold = bg.map_or(0, |&p| {
        let mut diff: Vec<_> = edge.iter().map(|&q| distance(p, q)).collect();
        let k = diff.len() / 2;
        (*diff.select_nth_unstable(k).1)
            .saturating_mul(3)
            .clamp(12, 36)
    });
    img.pixels()
        .map(|p| p[3] > 16 && bg.is_none_or(|&b| distance(p.0, b) > threshold))
        .collect()
}

pub(super) fn bounds(img: &RgbaImage, width: u32, height: u32) -> Result<Edit, String> {
    let (w, h) = (img.width() as usize, img.height() as usize);
    let mut mask = foreground(img);
    let mut pieces = Vec::new();
    let mut queue = Vec::new();
    // Disconnected rulers, colour targets and dust should not set the bounds.
    for seed in 0..mask.len() {
        if !mask[seed] {
            continue;
        }
        mask[seed] = false;
        queue.clear();
        queue.push(seed);
        let mut head = 0;
        while head < queue.len() {
            let i = queue[head];
            head += 1;
            let mut add = |j: usize| {
                if mask[j] {
                    mask[j] = false;
                    queue.push(j)
                }
            };
            if i % w > 0 {
                add(i - 1)
            }
            if i % w + 1 < w {
                add(i + 1)
            }
            if i >= w {
                add(i - w)
            }
            if i + w < w * h {
                add(i + w)
            }
        }
        if queue.len() >= (w * h / 10000).max(4) {
            pieces.push(std::mem::take(&mut queue));
        }
    }
    // Joined pages can have narrow blank gutters. Include neighbouring
    // sheets spanning the same vertical band, but not a separate ruler.
    pieces.sort_unstable_by_key(|p| std::cmp::Reverse(p.len()));
    let mut parts = pieces.into_iter();
    let mut largest = parts.next().ok_or(UNKNOWN)?;
    let extent = |p: &[usize]| {
        (
            p.iter().min().copied().unwrap_or(0) / w,
            p.iter().max().copied().unwrap_or(0) / w + 1,
        )
    };
    let (top, bottom) = extent(&largest);
    let main_area = largest.len();
    for part in parts {
        if part.len() * 5 < main_area {
            break;
        }
        let (a, b) = extent(&part);
        if b.min(bottom).saturating_sub(a.max(top)) * 2 >= (bottom - top).max(b - a) {
            largest.extend(part)
        }
    }
    if largest.len() < (w * h / 50).max(4) {
        return Err(UNKNOWN.into());
    }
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
        x,
        y,
        w,
        h,
        angle: (best.1 * 100.).round() / 100.,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rotated_paper_ignores_disconnected_ruler() {
        for tilt in [-11.5_f64, 0., 4.8] {
            let (s, c) = tilt.to_radians().sin_cos();
            let img = RgbaImage::from_fn(600, 400, |x, y| {
                let (u, v) = (x as f64 - 299.5, y as f64 - 199.5);
                if (u * c + v * s).abs() < 210. && (v * c - u * s).abs() < 105. {
                    Rgba([235, 207, 150, 255])
                } else if (8..16).contains(&y) && x > 50 && x < 550 {
                    Rgba([0, 0, 0, 255])
                } else {
                    Rgba([92 + (x % 6) as u8, 108, 121, 255])
                }
            });
            let e = bounds(&img, 1200, 800).unwrap();
            assert!((e.angle + tilt).abs() < 0.1);
            assert!(e.x.abs_diff(180) <= 3 && e.y.abs_diff(190) <= 3);
            assert!(e.w.abs_diff(840) <= 6 && e.h.abs_diff(420) <= 6);
        }
    }
    #[test]
    fn keeps_adjacent_pages_across_blank_gutters() {
        let mut dst = RgbaImage::new(300, 100);
        let paper = RgbaImage::from_fn(150, 100, |x, y| {
            if (10..140).contains(&x) && (15..90).contains(&y) {
                Rgba([200, 180, 156, 255])
            } else {
                Rgba([10, 10, 10, 255])
            }
        });
        for x in [0, 150] {
            let l = Layer {
                source: crate::raster::Source { id: 1, index: 0 },
                x,
                y: 0,
                w: 150,
                h: 100,
            };
            sample(&mut dst, &paper, &l, (300, 100));
        }
        let e = bounds(&dst, 300, 100).unwrap();
        assert_eq!((e.x, e.y, e.w, e.h, e.angle), (10, 15, 280, 75, 0.));
    }
    #[test]
    fn ambiguous_background_is_not_cropped() {
        assert!(bounds(&RgbaImage::new(30, 20), 30, 20).is_err());
        assert!(bounds(&RgbaImage::from_pixel(30, 20, Rgba([240; 4])), 30, 20).is_err());
    }
}
