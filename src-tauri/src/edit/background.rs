use super::{Edit, Layer};
use image::{GenericImageView, Rgba, RgbaImage};

const UNKNOWN: &str = "背景を判別できません。手動で範囲を選択してください";

// Composite a bounded sample in the same order as the exporter. Never allocate
// the full scroll or hold more than one source view at a time.
pub(crate) fn sample(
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

// A grey mount and its shadow have similar chroma even when the luminance
// changes abruptly. Follow the two long edges of the warmer sheet instead
// of the strongest edge (often the ruler or colour target below the sheet).
fn paper_lines(img: &RgbaImage, width: u32, height: u32) -> Option<Edit> {
    let (w, h) = img.dimensions();
    if w < 128 || h < 48 {
        return None;
    }
    let warmth = |x, y| {
        let p = img.get_pixel(x, y);
        if p[3] < 128 {
            0
        } else {
            i32::from(p[0]) - i32::from(p[2])
        }
    };
    let mut samples = Vec::new();
    let run = (h / 100).clamp(3, 8);
    for x in (0..w).step_by((w as usize / 256).max(1)) {
        let base = warmth(x, 0);
        if base.abs() > 20 || img.get_pixel(x, 0)[1] < 32 {
            continue;
        }
        let threshold = (base + 16).max(21);
        let edge = |bottom: bool| {
            let mut n = 0;
            for i in 0..h / 3 {
                let y = if bottom { h - 1 - i } else { i };
                if warmth(x, y) > threshold {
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
                        .filter(|&j| warmth(x, if bottom { h - 1 - j } else { j }) > threshold)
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
    let median = |mut xs: Vec<f64>| {
        let k = xs.len() / 2;
        *xs.select_nth_unstable_by(k, f64::total_cmp).1
    };
    // Widely separated pairs reduce quantisation noise on sub-degree tilts.
    let line = |bottom: bool| -> Option<(f64, f64)> {
        let points: Vec<_> = samples
            .iter()
            .map(|&(x, t, b)| (x, if bottom { b } else { t }))
            .collect();
        let mut slopes = Vec::new();
        for (i, &(x, y)) in points.iter().enumerate() {
            for &(u, v) in &points[i + 1..] {
                if u - x > 0.08 {
                    slopes.push((v - y) / (u - x))
                }
            }
        }
        if slopes.is_empty() {
            return None;
        }
        let slope = median(slopes);
        let mid = median(points.iter().map(|&(x, y)| y - x * slope).collect());
        let tol = (h as f64 * 0.005).max(1.5);
        let good: Vec<_> = points
            .into_iter()
            .filter(|(x, y)| (y - mid - x * slope).abs() <= tol)
            .collect();
        if good.len() * 2 < count {
            return None;
        }
        let n = good.len() as f64;
        let mx = good.iter().map(|p| p.0).sum::<f64>() / n;
        let my = good.iter().map(|p| p.1).sum::<f64>() / n;
        let slope = good.iter().map(|(x, y)| (x - mx) * (y - my)).sum::<f64>()
            / good.iter().map(|(x, _)| (x - mx).powi(2)).sum::<f64>();
        Some((my - slope * mx, slope))
    };
    let (top, a) = line(false)?;
    let (bottom, b) = line(true)?;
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
        let threshold = (warmth(x, 0).clamp(-10, 20) + 12).max(18);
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
                if warmth(x, row as u32) <= threshold {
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
    let left = inset(false);
    let right = inset(true);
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

pub(crate) fn bounds(img: &RgbaImage, width: u32, height: u32) -> Result<Edit, String> {
    let (w, h) = (img.width() as usize, img.height() as usize);
    if let Some(edit) = paper_lines(img, width, height) {
        return Ok(edit);
    }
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
        x: x.into(),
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
    fn straightens_sub_degree_paper_before_cutting_shadow_and_ruler() {
        for tilt in [-0.64_f64, -0.12, 0., 0.09, 0.51] {
            let img = RgbaImage::from_fn(1800, 520, |x, y| {
                let v = y as f64 - (x as f64 - 900.) * tilt.to_radians().tan();
                Rgba(if (60.0..410.0).contains(&v) {
                    [194, 180, 137, 255]
                } else if (46.0..425.0).contains(&v) {
                    [145, 145, 136, 255]
                } else if (430..442).contains(&y) {
                    [18, 18, 18, 255]
                } else if (448..485).contains(&y) && x < 470 {
                    [230, 23, 15, 255]
                } else {
                    [171, 172, 164, 255]
                })
            });
            let e = bounds(&img, 1800, 520).unwrap();
            assert!((e.angle + tilt).abs() < 0.04, "{tilt} {}", e.angle);
            assert!(e.y.abs_diff(60) <= 2 && e.h.abs_diff(350) <= 6);
        }
    }

    #[test]
    fn trims_mount_past_thin_ties_but_keeps_cover_and_bowed_ends() {
        for (left, right) in [(160u32, 1200u32), (0, 1040), (110, 1090)] {
            let img = RgbaImage::from_fn(1200, 600, |x, y| {
                let bulge = 18u32.saturating_sub(y.abs_diff(215) / 4);
                let inside = (left.saturating_sub(bulge)..right + bulge).contains(&x);
                Rgba(if (70..490).contains(&y) && inside {
                    if x < left + 25 {
                        [60, 70, 80, 255]
                    } else {
                        [196, 179, 136, 255]
                    }
                } else if (278..294).contains(&y) || (538..560).contains(&y) {
                    [68, 48, 28, 255]
                } else {
                    [170, 171, 165, 255]
                })
            });
            let e = bounds(&img, 1200, 600).unwrap();
            let end = e.x + e.w as i64;
            assert!((i64::from(left) - 32..=i64::from(left.saturating_sub(18))).contains(&e.x));
            assert!((i64::from((right + 18).min(1200))..=i64::from(right) + 32).contains(&end));
            assert!(e.y <= 70 && e.y + e.h >= 490 && e.y + e.h < 538);
        }
    }

    #[test]
    fn bowed_edges_stay_inside_the_selection() {
        let img = RgbaImage::from_fn(1200, 600, |x, y| {
            let t = 70 - 24u32.saturating_sub(x.abs_diff(300));
            let b = 490 + 18u32.saturating_sub(x.abs_diff(900));
            Rgba(if (t..b).contains(&y) {
                [196, 179, 136, 255]
            } else if (535..558).contains(&y) && x < 255 {
                [240, 64, 24, 255]
            } else {
                [170, 171, 165, 255]
            })
        });
        let e = bounds(&img, 1200, 600).unwrap();
        assert!(e.y <= 46 && e.y + e.h >= 508 && e.y + e.h < 535);
        assert!(e.x <= 0 && e.w >= 1200);
    }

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
