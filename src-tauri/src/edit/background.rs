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

fn warmth(img: &RgbaImage, x: u32, y: u32) -> i32 {
    let p = img.get_pixel(x, y);
    if p[3] < 128 {
        0
    } else {
        i32::from(p[0]) - i32::from(p[2])
    }
}
pub(crate) use bounds::bounds;
mod bounds;
mod components;
mod edges;
mod fit;
mod margin;
mod paper;
#[cfg(test)]
mod paper_tests;
#[cfg(test)]
mod tests;
