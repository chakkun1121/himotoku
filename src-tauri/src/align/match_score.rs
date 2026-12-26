use super::{Band, GenericImageView, GrayImage, Luma};

pub(super) fn thumbnail(img: &impl GenericImageView<Pixel = image::Rgba<u8>>, h: u32) -> GrayImage {
    let w = ((img.width() as f64 * h as f64 / img.height() as f64).round() as u32).max(1);
    GrayImage::from_fn(w, h, |x, y| {
        let [r, g, b, _] = img
            .get_pixel(
                (x as u64 * img.width() as u64 / w as u64) as u32,
                (y as u64 * img.height() as u64 / h as u64) as u32,
            )
            .0;
        Luma([((r as u32 * 77 + g as u32 * 150 + b as u32 * 29) >> 8) as u8])
    })
}

pub(super) fn score(
    left: &GrayImage,
    right: &GrayImage,
    overlap: u32,
    dy: i32,
    n: u32,
    band: Band,
) -> f64 {
    let mut a = 0.;
    let mut b = 0.;
    let mut ab = 0.;
    let mut aa = 0.;
    let mut bb = 0.;
    let height = band.end - band.start;
    let mut count = 0.;
    for j in 1..n {
        let y = band.start + j * height / n;
        let ry = y as i32 + dy;
        if ry < band.start as i32 || ry >= band.end as i32 {
            continue;
        }
        for i in 0..n {
            // Stagger rows so a periodic pattern cannot land on the same sample every time.
            let x = ((i as u64 * n as u64 + ((j * 13) % n) as u64) * overlap as u64
                / (n * n) as u64) as u32;
            let p = left.get_pixel(left.width() - overlap + x, y)[0] as f64;
            let q = right.get_pixel(x, ry as u32)[0] as f64;
            a += p;
            b += q;
            aa += p * p;
            bb += q * q;
            ab += p * q;
            count += 1.;
        }
    }
    let norm: f64 = (count * aa - a * a) * (count * bb - b * b);
    if norm <= 0. {
        return -1.;
    }
    let weak = (count * aa - a * a).min(count * bb - b * b) < 25. * count * count;
    (count * ab - a * b) / norm.sqrt() - 5. / (overlap as f64 + 1.) - if weak { 0.2 } else { 0. }
}

pub(super) fn estimate(left: &GrayImage, right: &GrayImage, band: Band) -> (u32, i32) {
    let max = left.width().min(right.width()).saturating_sub(1);
    // Thin borders shared by the whole scan can dominate a narrow seam.
    // Use the centre for candidate selection, then verify several candidates
    // over the usable band on the same thumbnail (never reopen the original).
    let centre = Band {
        start: band.start.max(left.height() / 6),
        end: band.end.min(left.height() * 5 / 6),
    };
    let mut candidates = [(0.1, 0, 0); 16];
    let shift = (left.height() / 100).max(1) as i32;
    for w in 6..=max {
        for dy in -shift..=shift {
            let s = score(left, right, w, dy, 20, centre);
            if s > candidates[15].0 {
                let pos = candidates.partition_point(|v| v.0 >= s);
                candidates[pos..].rotate_right(1);
                candidates[pos] = (s, w, dy);
            }
        }
    }
    let mut best = (0.25, 0, 0);
    for (_, w, dy) in candidates {
        if w == 0 {
            break;
        }
        let s = 0.65 * score(left, right, w, dy, 100, centre)
            + 0.35 * score(left, right, w, dy, 100, band);
        if s > best.0 {
            best = (s, w, dy)
        }
    }
    (best.1, best.2)
}
