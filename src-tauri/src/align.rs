// Single coarse-to-fine normalized correlation pass, without deep rechecks.
use crate::{
    gallery::Gallery,
    raster::{Cache, Source},
};
use image::{GenericImageView, GrayImage, Luma};
use tauri::State;

fn thumbnail(img: &impl GenericImageView<Pixel = image::Rgba<u8>>, h: u32) -> GrayImage {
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

fn score(left: &GrayImage, right: &GrayImage, overlap: u32, dy: i32, n: u32) -> f64 {
    let mut a = 0.;
    let mut b = 0.;
    let mut ab = 0.;
    let mut aa = 0.;
    let mut bb = 0.;
    let height = left.height();
    let mut count = 0.;
    for j in 1..n {
        let y = j * height / n;
        let ry = y as i32 + dy;
        if ry < 0 || ry >= height as i32 {
            continue;
        }
        for i in 0..n {
            let x = i * overlap / n;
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
    (count * ab - a * b) / norm.sqrt() - 2. / overlap as f64
}

fn estimate(left: &GrayImage, right: &GrayImage) -> (u32, i32) {
    let max = left.width().min(right.width()).saturating_sub(1);
    let mut best = (0.25, 0, 0);
    let shift = (left.height() / 100).max(1) as i32;
    for w in (6..=max).step_by(2) {
        for dy in (-shift..=shift).step_by(2) {
            let s = score(left, right, w, dy, 16);
            if s > best.0 {
                best = (s, w, dy)
            }
        }
    }
    let (_, width, y) = best;
    if width == 0 {
        return (0, 0);
    }
    best = (0.25, 0, 0);
    for w in width.saturating_sub(3).max(1)..=(width + 3).min(max) {
        for dy in y - 2..=y + 2 {
            let s = score(left, right, w, dy, 48);
            if s > best.0 {
                best = (s, w, dy)
            }
        }
    }
    (best.1, best.2)
}

#[tauri::command]
pub async fn align(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    sources: Vec<Source>,
) -> Result<Vec<(u32, i32)>, String> {
    let mut previous = None;
    let mut result = Vec::new();
    let mut scale = 1.;
    for source in sources {
        let image = cache.load(&gallery, source)?;
        if previous.is_none() {
            scale = image.dimensions().1 as f64 / 400.;
        }
        let small = image.read(|view| thumbnail(view, 400))?;
        if let Some(right) = previous {
            let (w, dy) = estimate(&small, &right);
            result.push((
                (w as f64 * scale).round() as u32,
                (dy as f64 * scale).round() as i32,
            ));
        }
        previous = Some(small);
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn detects_known_seam() {
        let src = GrayImage::from_fn(360, 200, |x, y| {
            Luma([((x * 43 + y * 17 + x * y * 29) % 251) as u8])
        });
        let l = image::imageops::crop_imm(&src, 0, 0, 200, 200).to_image();
        let r = image::imageops::crop_imm(&src, 160, 0, 200, 200).to_image();
        assert_eq!(estimate(&l, &r), (40, 0));
    }
}
